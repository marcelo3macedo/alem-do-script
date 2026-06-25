#!/usr/bin/env node
/**
 * simulate.js — Dispara pedidos e gera relatório do Circuit Breaker
 *
 * Pré-requisito: docker compose up (aguarde todos os serviços iniciarem)
 * Uso:           node simulate.js
 *
 * Variáveis de ambiente:
 *   ORDERS       Quantidade de pedidos a enviar  (padrão: 20)
 *   RATE_MS      Intervalo entre pedidos em ms   (padrão: 1500)
 *   MAX_WAIT_S   Timeout máximo pós-envio em s   (padrão: 180)
 */

const http = require('http');
const fs   = require('fs');
const path = require('path');

const ORDERS_HOST   = process.env.ORDERS_HOST   || 'localhost';
const ORDERS_PORT   = parseInt(process.env.ORDERS_PORT   || '3000');
const STATUS_HOST   = process.env.STATUS_HOST   || 'localhost';
const STATUS_PORT   = parseInt(process.env.STATUS_PORT   || '3001');
const EXTERNAL_HOST = process.env.EXTERNAL_HOST || 'localhost';
const EXTERNAL_PORT = parseInt(process.env.EXTERNAL_PORT || '3002');

const TOTAL_ORDERS = parseInt(process.env.ORDERS     || '20');
const RATE_MS      = parseInt(process.env.RATE_MS    || '1500');
const MAX_WAIT_S   = parseInt(process.env.MAX_WAIT_S || '180');
const POLL_MS      = 3000;

// ── helpers ──────────────────────────────────────────────────────────────────

function httpReq(method, host, port, path, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const opts = {
      host, port, path, method,
      headers: data
        ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) }
        : {},
    };
    const r = http.request(opts, res => {
      let raw = '';
      res.on('data', c => (raw += c));
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(raw) }); }
        catch { resolve({ status: res.statusCode, body: raw }); }
      });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

const sleep  = ms => new Promise(r => setTimeout(r, ms));
const pad    = (v, n, right = false) => right ? String(v).padEnd(n) : String(v).padStart(n);
const hms    = date => date.toTimeString().slice(0, 8);
const clamp  = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const R      = '\x1b[0m';
const BOLD   = '\x1b[1m';
const DIM    = '\x1b[2m';
const RED    = '\x1b[31m';
const GREEN  = '\x1b[32m';
const YELLOW = '\x1b[33m';
const CYAN   = '\x1b[36m';

const cbColor = s => s === 'OPEN' ? RED : s === 'HALF_OPEN' ? YELLOW : GREEN;

// ── estado ───────────────────────────────────────────────────────────────────

const sent       = [];
const timeline   = [];
let   lastState  = null;
const events     = [];
const startTime  = Date.now();

function logEvent(msg) {
  const elapsed = Math.floor((Date.now() - startTime) / 1000);
  events.push({ elapsed, msg });
  console.log(`\n  ${DIM}[evento t+${elapsed}s]${R} ${msg}`);
}

// ── lógica ───────────────────────────────────────────────────────────────────

async function waitForServices() {
  process.stdout.write('Aguardando servicos');
  for (let i = 0; i < 30; i++) {
    try {
      await httpReq('GET', ORDERS_HOST, ORDERS_PORT, '/health');
      await httpReq('GET', STATUS_HOST, STATUS_PORT, '/status');
      console.log(` ${GREEN}prontos!${R}\n`);
      return;
    } catch {
      process.stdout.write('.');
      await sleep(2000);
    }
  }
  console.error('\nServicos nao responderam. Verifique: docker compose up');
  process.exit(1);
}

async function pollStatus() {
  try {
    const { body } = await httpReq('GET', STATUS_HOST, STATUS_PORT, '/status');
    const elapsed  = Math.floor((Date.now() - startTime) / 1000);
    const cbState  = body.circuitBreaker?.state ?? '?';

    if (lastState && lastState !== cbState) {
      logEvent(`Circuit Breaker: ${lastState} → ${cbState}`);
    }
    lastState = cbState;
    timeline.push({ elapsed, cbState, ...body });

    const color = cbColor(cbState);
    process.stdout.write(
      `\r  ${DIM}t+${pad(elapsed, 3)}s${R}  ` +
      `CB: ${color}${pad(cbState, 9)}${R}  ` +
      `${GREEN}ok: ${pad(body.approved ?? 0, 3)}${R}  ` +
      `${RED}err: ${pad(body.failed ?? 0, 3)}${R}  ` +
      `retry: ${pad(body.requeued ?? 0, 3)}    `
    );
    return body;
  } catch {
    return null;
  }
}

async function sendOrders() {
  const products = ['Notebook', 'Smartphone', 'Monitor', 'Teclado', 'Mouse', 'Headset', 'Webcam', 'SSD'];
  for (let i = 1; i <= TOTAL_ORDERS; i++) {
    const product = products[i % products.length];
    const amount  = parseFloat((Math.random() * 2900 + 100).toFixed(2));
    try {
      const { body } = await httpReq('POST', ORDERS_HOST, ORDERS_PORT, '/orders', { product, amount });
      sent.push({ id: body.order?.id, product, amount, sentAt: new Date() });
      process.stdout.write(`\n  ${DIM}[${pad(i, 2)}/${TOTAL_ORDERS}]${R} ${CYAN}${body.order?.id}${R}  R$ ${amount}`);
    } catch (err) {
      process.stdout.write(`\n  ${RED}[${i}] Erro: ${err.message}${R}`);
    }
    if (i < TOTAL_ORDERS) await sleep(RATE_MS);
  }
}

async function setExternalFailureRate(rate) {
  try {
    await httpReq('POST', EXTERNAL_HOST, EXTERNAL_PORT, '/config', { failure_rate: rate });
    logEvent(`Taxa de falha do gateway alterada para ${(rate * 100).toFixed(0)}%`);
    process.stdout.write(
      `\n  ${YELLOW}[SIMULACAO] Gateway recuperado: taxa de falha = ${(rate * 100).toFixed(0)}%${R}\n`
    );
  } catch {
    process.stdout.write(`\n  ${DIM}[aviso] Nao foi possivel alterar taxa de falha${R}\n`);
  }
}

// Espera até que todos os pedidos sejam aprovados ou o timeout seja atingido
async function waitUntilAllApproved(totalSent, maxWaitMs) {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    await sleep(POLL_MS);
    const body = await pollStatus();
    if (body && (body.approved ?? 0) >= totalSent) {
      logEvent(`Todos os ${totalSent} pedidos aprovados!`);
      return body;
    }
  }
  logEvent(`Timeout atingido (${maxWaitMs / 1000}s). Encerrando simulacao.`);
  const { body } = await httpReq('GET', STATUS_HOST, STATUS_PORT, '/status');
  return body;
}

// ── relatório no terminal ─────────────────────────────────────────────────────

function progressBar(n, total, width = 26) {
  if (total <= 0) return DIM + '░'.repeat(width) + R;
  const filled = Math.round(clamp(n / total, 0, 1) * width);
  return `${GREEN}${'█'.repeat(filled)}${R}${DIM}${'░'.repeat(width - filled)}${R}`;
}

function printReport(final) {
  const durationS     = Math.floor((Date.now() - startTime) / 1000);
  const totalSent     = sent.length;
  const { approved = 0, failed = 0, requeued = 0 } = final;
  const totalAttempts = final.received ?? 0;
  const allTransitions = final.circuitTransitions ?? [];

  console.log('\n\n');
  console.log(`${BOLD}╔══════════════════════════════════════════════════════════════╗${R}`);
  console.log(`${BOLD}║        RELATÓRIO DE SIMULAÇÃO — Circuit Breaker              ║${R}`);
  console.log(`${BOLD}╚══════════════════════════════════════════════════════════════╝${R}`);
  console.log();
  console.log(`  Inicio:   ${DIM}${new Date(startTime).toISOString()}${R}`);
  console.log(`  Fim:      ${DIM}${new Date().toISOString()}${R}`);
  console.log(`  Duracao:  ${BOLD}${durationS}s${R}`);
  console.log();

  console.log(`  ${BOLD}PEDIDOS UNICOS ENVIADOS: ${totalSent}${R}`);
  console.log(`  ${DIM}(tentativas totais incluem retries da DLQ)${R}`);
  console.log(`  ${'─'.repeat(52)}`);
  console.log(`  Tentativas totais:  ${BOLD}${pad(totalAttempts, 4)}${R}`);
  console.log(`  Aprovados:          ${GREEN}${BOLD}${pad(approved, 4)}${R}  ${DIM}(${Math.round((approved / totalSent) * 100)}% dos pedidos)${R}`);
  console.log(`  Falhas totais:      ${RED}${BOLD}${pad(failed, 4)}${R}  ${DIM}(inclui retries)${R}`);
  console.log(`  Reenfileirados:     ${YELLOW}${BOLD}${pad(requeued, 4)}${R}`);
  console.log();
  console.log(`  Aprovados   ${progressBar(approved, totalSent)}  ${pad(approved, 3)}/${totalSent}`);
  console.log(`  Pendentes   ${progressBar(totalSent - approved, totalSent, 26).replace(/\x1b\[32m/g, RED)}  ${pad(clamp(totalSent - approved, 0, totalSent), 3)}/${totalSent}`);
  console.log();

  console.log(`  ${BOLD}CIRCUIT BREAKER — Historico${R}`);
  console.log(`  ${'─'.repeat(52)}`);
  if (allTransitions.length === 0) {
    console.log(`  ${DIM}Nenhuma transicao registrada.${R}`);
  } else {
    for (const t of allTransitions) {
      const color = cbColor(t.to);
      const icon  = t.to === 'OPEN' ? '🔴' : t.to === 'HALF_OPEN' ? '🟡' : '🟢';
      console.log(`  ${DIM}${hms(new Date(t.at))}${R}  ${DIM}${pad(t.from, 9)}${R} → ${color}${BOLD}${t.to}${R}  ${icon}`);
    }
  }
  console.log();

  console.log(`  ${BOLD}EVENTOS${R}`);
  console.log(`  ${'─'.repeat(52)}`);
  for (const e of events) {
    console.log(`  ${DIM}t+${pad(e.elapsed, 3)}s${R}  ${e.msg}`);
  }
  console.log();

  console.log(`  ${BOLD}TIMELINE  ${DIM}(amostra a cada ~${POLL_MS / 1000}s)${R}`);
  console.log(`  ${'─'.repeat(66)}`);
  console.log(`  ${DIM}${'Tempo'.padEnd(6)} ${'CB State'.padEnd(11)} ${'Tentativas'.padStart(11)} ${'Aprovados'.padStart(10)} ${'Falhos'.padStart(8)} ${'Retries'.padStart(9)}${R}`);
  console.log(`  ${'─'.repeat(6)} ${'─'.repeat(11)} ${'─'.repeat(11)} ${'─'.repeat(10)} ${'─'.repeat(8)} ${'─'.repeat(9)}`);
  for (const snap of timeline) {
    const color = cbColor(snap.cbState);
    console.log(
      `  ${pad(snap.elapsed + 's', 6)} ` +
      `${color}${pad(snap.cbState, 11)}${R} ` +
      `${DIM}${pad(snap.received ?? 0, 11)}${R} ` +
      `${GREEN}${pad(snap.approved ?? 0, 10)}${R} ` +
      `${RED}${pad(snap.failed ?? 0, 8)}${R} ` +
      `${YELLOW}${pad(snap.requeued ?? 0, 9)}${R}`
    );
  }

  const finalState = final.circuitBreaker?.state ?? '?';
  console.log();
  console.log(`  Estado final do Circuit Breaker: ${cbColor(finalState)}${BOLD}${finalState}${R}`);
  console.log();
  console.log(`${BOLD}╔══════════════════════════════════════════════════════════════╗${R}`);
  console.log(`${BOLD}║                    FIM DA SIMULACAO                          ║${R}`);
  console.log(`${BOLD}╚══════════════════════════════════════════════════════════════╝${R}`);
  console.log();
}

// ── append README.md ─────────────────────────────────────────────────────────

function appendToReadme(final) {
  const durationS      = Math.floor((Date.now() - startTime) / 1000);
  const totalSent      = sent.length;
  const { approved = 0, failed = 0, requeued = 0 } = final;
  const totalAttempts  = final.received ?? 0;
  const allTransitions = final.circuitTransitions ?? [];
  const runAt          = new Date(startTime).toISOString();
  const readmePath     = path.join(__dirname, 'README.md');

  const lines = [
    '',
    '---',
    '',
    '## Resultados da Simulação',
    '',
    `> Executado em ${runAt} — duração total: **${durationS}s**`,
    '',
    '### Pedidos',
    '',
    '| Métrica | Valor |',
    '|---------|-------|',
    `| Pedidos únicos enviados | ${totalSent} |`,
    `| Tentativas totais (inclui retries) | ${totalAttempts} |`,
    `| Aprovados | ${approved} (${Math.round((approved / totalSent) * 100)}%) |`,
    `| Falhas totais | ${failed} |`,
    `| Reenfileirados (DLQ) | ${requeued} |`,
    '',
    '### Circuit Breaker — Transições',
    '',
  ];

  if (allTransitions.length === 0) {
    lines.push('_Nenhuma transição registrada._');
  } else {
    lines.push('| Horário | De | Para |');
    lines.push('|---------|-----|------|');
    for (const t of allTransitions) {
      const icon = t.to === 'OPEN' ? '🔴' : t.to === 'HALF_OPEN' ? '🟡' : '🟢';
      lines.push(`| \`${hms(new Date(t.at))}\` | \`${t.from}\` | ${icon} \`${t.to}\` |`);
    }
  }

  lines.push('', '### Eventos da Simulação', '');
  for (const e of events) {
    lines.push(`- \`t+${String(e.elapsed).padStart(3, '0')}s\` ${e.msg}`);
  }

  lines.push('', '### Timeline', '');
  lines.push('| Tempo | CB State | Tentativas | Aprovados | Falhos | Retries |');
  lines.push('|-------|----------|-----------|-----------|--------|---------|');
  for (const snap of timeline) {
    const icon = snap.cbState === 'OPEN' ? '🔴' : snap.cbState === 'HALF_OPEN' ? '🟡' : '🟢';
    lines.push(
      `| ${snap.elapsed}s | ${icon} \`${snap.cbState}\` | ${snap.received ?? 0} | ${snap.approved ?? 0} | ${snap.failed ?? 0} | ${snap.requeued ?? 0} |`
    );
  }

  const finalState = final.circuitBreaker?.state ?? '?';
  const finalIcon  = finalState === 'OPEN' ? '🔴' : finalState === 'HALF_OPEN' ? '🟡' : '🟢';
  lines.push('', `**Estado final do Circuit Breaker:** ${finalIcon} \`${finalState}\``, '');

  fs.appendFileSync(readmePath, lines.join('\n'));
  console.log(`  Resultados gravados em ${GREEN}README.md${R}`);
}

// ── main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log();
  console.log(`${BOLD}════════════════════════════════════════════════════════════════${R}`);
  console.log(`${BOLD} SIMULACAO — Circuit Breaker em Microsservicos${R}`);
  console.log(`${BOLD}════════════════════════════════════════════════════════════════${R}`);
  console.log(`  Pedidos a enviar: ${BOLD}${TOTAL_ORDERS}${R}`);
  console.log(`  Intervalo:        ${BOLD}${RATE_MS}ms${R}`);
  console.log(`  Timeout maximo:   ${BOLD}${MAX_WAIT_S}s${R}  ${DIM}apos reducao de falhas${R}`);
  console.log();

  await waitForServices();

  const pollHandle = setInterval(pollStatus, POLL_MS);
  await pollStatus();

  // FASE 1 — Gateway instável
  logEvent('Fase 1 iniciada — gateway com 70% de falha');
  console.log(`\n  ${BOLD}[FASE 1]${R} Disparando pedidos (gateway: 70% de falha)...\n`);
  await sendOrders();
  logEvent(`Envio concluido: ${sent.length} pedidos na fila`);

  // Aguarda primeira onda de retries chegar para mostrar CB em acao
  console.log(`\n\n  Aguardando 30s para primeira onda de retries da DLQ...\n`);
  await sleep(30000);

  // FASE 2 — Recuperação do gateway
  console.log();
  logEvent('Fase 2 iniciada — recuperando o gateway externo');
  await setExternalFailureRate(0.05);

  // Aguarda dinamicamente até todos os pedidos serem aprovados
  console.log(`\n  Aguardando todos os ${sent.length} pedidos serem aprovados (max ${MAX_WAIT_S}s)...\n`);
  clearInterval(pollHandle);

  const finalStatus = await waitUntilAllApproved(sent.length, MAX_WAIT_S * 1000);

  printReport(finalStatus);
  appendToReadme(finalStatus);
}

main().catch(err => {
  console.error(`\n${RED}Erro fatal:${R}`, err.message);
  process.exit(1);
});

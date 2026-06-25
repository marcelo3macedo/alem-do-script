import { fork } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const csvPath = path.join(__dirname, 'large-dataset.csv');

function formatMB(bytes) {
  return (bytes / 1024 / 1024).toFixed(2) + ' MB';
}

function runScript(scriptPath) {
  return new Promise((resolve, reject) => {
    const child = fork(scriptPath, [], { silent: true });
    let stdoutData = '';
    let stderrData = '';

    child.stdout.on('data', (data) => {
      stdoutData += data.toString();
      // Repassa a saída do console para o terminal pai para acompanhamento em tempo real
      process.stdout.write(data);
    });

    child.stderr.on('data', (data) => {
      stderrData += data.toString();
      process.stderr.write(data);
    });

    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`Script ${scriptPath} finalizou com código ${code}. Erro: ${stderrData}`));
        return;
      }

      // Extrai o JSON de resultado
      const startTag = '---RESULT_START---';
      const endTag = '---RESULT_END---';
      
      const startIndex = stdoutData.indexOf(startTag);
      const endIndex = stdoutData.indexOf(endTag);

      if (startIndex === -1 || endIndex === -1) {
        reject(new Error(`Não foi possível encontrar a tag de resultados na saída de ${scriptPath}`));
        return;
      }

      const jsonStr = stdoutData.substring(startIndex + startTag.length, endIndex).trim();
      try {
        const result = JSON.parse(jsonStr);
        resolve(result);
      } catch (err) {
        reject(new Error(`Erro ao parsear JSON de resultado de ${scriptPath}: ${err.message}`));
      }
    });
  });
}

async function main() {
  // 1. Garante que os dados existem
  if (!fs.existsSync(csvPath)) {
    console.log('Dados do CSV de teste não encontrados. Gerando agora...');
    await new Promise((resolve, reject) => {
      const child = fork(path.join(__dirname, 'generate-csv.js'));
      child.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`Falha ao gerar CSV de testes. Código de saída: ${code}`));
      });
    });
    console.log('');
  }

  console.log('==================================================');
  console.log('INICIANDO O BENCHMARK DE USO DE MEMÓRIA NODE.JS');
  console.log('==================================================\n');

  // 2. Executa caso CSV Before
  console.log('Executando Caso 1 (CSV) - Antes...');
  const csvBefore = await runScript(path.join(__dirname, 'csv-before.js'));
  console.log('\n--------------------------------------------------\n');

  // Executa caso CSV After
  console.log('Executando Caso 1 (CSV) - Depois...');
  const csvAfter = await runScript(path.join(__dirname, 'csv-after.js'));
  console.log('\n--------------------------------------------------\n');

  // Executa caso DB Before
  console.log('Executando Caso 2 (Banco de Dados) - Antes...');
  const dbBefore = await runScript(path.join(__dirname, 'db-before.js'));
  console.log('\n--------------------------------------------------\n');

  // Executa caso DB After
  console.log('Executando Caso 2 (Banco de Dados) - Depois...');
  const dbAfter = await runScript(path.join(__dirname, 'db-after.js'));
  console.log('\n==================================================\n');

  // 3. Calcula economia
  const csvHeapSavingBytes = csvBefore.peakHeap - csvAfter.peakHeap;
  const csvHeapSavingPct = ((csvHeapSavingBytes / csvBefore.peakHeap) * 100).toFixed(1);
  const csvRssSavingBytes = csvBefore.peakRss - csvAfter.peakRss;
  const csvRssSavingPct = ((csvRssSavingBytes / csvBefore.peakRss) * 100).toFixed(1);

  const dbHeapSavingBytes = dbBefore.peakHeap - dbAfter.peakHeap;
  const dbHeapSavingPct = ((dbHeapSavingBytes / dbBefore.peakHeap) * 100).toFixed(1);
  const dbRssSavingBytes = dbBefore.peakRss - dbAfter.peakRss;
  const dbRssSavingPct = ((dbRssSavingBytes / dbBefore.peakRss) * 100).toFixed(1);

  // 4. Imprime tabela consolidada no console
  console.log('RESULTADOS CONSOLIDADOS (Memória de Pico):');
  console.log('--------------------------------------------------------------------------------------');
  console.log('| Caso de Teste | Métrica | Antes (Before) | Depois (After) | Economia (%) | Economia (MB) |');
  console.log('--------------------------------------------------------------------------------------');
  console.log(`| Carregamento  | Heap    | ${formatMB(csvBefore.peakHeap).padEnd(14)} | ${formatMB(csvAfter.peakHeap).padEnd(14)} | ${csvHeapSavingPct}%`.padEnd(52) + ` | ${formatMB(csvHeapSavingBytes).padEnd(13)} |`);
  console.log(`| de CSV        | RSS     | ${formatMB(csvBefore.peakRss).padEnd(14)} | ${formatMB(csvAfter.peakRss).padEnd(14)} | ${csvRssSavingPct}%`.padEnd(52) + ` | ${formatMB(csvRssSavingBytes).padEnd(13)} |`);
  console.log('--------------------------------------------------------------------------------------');
  console.log(`| Simulação DB  | Heap    | ${formatMB(dbBefore.peakHeap).padEnd(14)} | ${formatMB(dbAfter.peakHeap).padEnd(14)} | ${dbHeapSavingPct}%`.padEnd(52) + ` | ${formatMB(dbHeapSavingBytes).padEnd(13)} |`);
  console.log(`| (Registros)   | RSS     | ${formatMB(dbBefore.peakRss).padEnd(14)} | ${formatMB(dbAfter.peakRss).padEnd(14)} | ${dbRssSavingPct}%`.padEnd(52) + ` | ${formatMB(dbRssSavingBytes).padEnd(13)} |`);
  console.log('--------------------------------------------------------------------------------------\n');

  // 5. Gera o README.md
  console.log('Gerando README.md com os resultados...');
  
  const readmeContent = `# Análise de Uso de Memória no Node.js 🧠

Este projeto simula situações comuns de alto consumo de memória no Node.js e demonstra como resolvê-las através de otimizações de arquitetura (uso de Streams e processamento em lotes/cursores).

## 🚀 Como Executar o Projeto

1. Instale as dependências (este projeto usa apenas APIs nativas do Node.js):
   \`\`\`bash
   npm install
   \`\`\`

2. Gere a base de testes (CSV com 100 mil registros):
   \`\`\`bash
   npm run generate-data
   \`\`\`

3. Execute o benchmark completo:
   \`\`\`bash
   npm run benchmark
   \`\`\`

---

## 📊 Resultados do Benchmark Recente

Os resultados abaixo foram gerados automaticamente após a execução do script de benchmark:

### 1. Caso de Uso: Carregamento de Arquivos CSV Grandes (100k linhas)
* **Antes (Ruim)**: Lê o arquivo inteiro em buffer usando \`fs.readFileSync()\`, quebra-o em linhas usando \`.split('\\n')\` e armazena um array de 100.000 objetos em memória.
* **Depois (Otimizado)**: Abre um fluxo de leitura usando \`fs.createReadStream()\` combinado com a interface \`readline\`, processando o arquivo linha por linha e descartando as referências imediatamente sem manter a lista na heap.

| Métrica | Antes (Before) | Depois (After) | Economia Absoluta | Economia Relativa |
| :--- | :--- | :--- | :--- | :--- |
| **Pico de Heap** | ${formatMB(csvBefore.peakHeap)} | ${formatMB(csvAfter.peakHeap)} | ${formatMB(csvHeapSavingBytes)} | **${csvHeapSavingPct}%** |
| **Pico de RSS** | ${formatMB(csvBefore.peakRss)} | ${formatMB(csvAfter.peakRss)} | ${formatMB(csvRssSavingBytes)} | **${csvRssSavingPct}%** |

### 2. Caso de Uso: Consulta a Banco de Dados com Muitos Registros (100k registros)
* **Antes (Ruim)**: O mock do banco de dados gera e retorna todos os 100.000 registros de uma única vez em uma grande lista em memória, sobrecarregando a heap do V8.
* **Depois (Otimizado)**: Utiliza um **AsyncGenerator** para simular um cursor de banco de dados, entregando e processando registros em pequenos lotes (\`batchSize = 1000\`). O Garbage Collector pode coletar os lotes antigos conforme novos lotes são requisitados.

| Métrica | Antes (Before) | Depois (After) | Economia Absoluta | Economia Relativa |
| :--- | :--- | :--- | :--- | :--- |
| **Pico de Heap** | ${formatMB(dbBefore.peakHeap)} | ${formatMB(dbAfter.peakHeap)} | ${formatMB(dbHeapSavingBytes)} | **${dbHeapSavingPct}%** |
| **Pico de RSS** | ${formatMB(dbBefore.peakRss)} | ${formatMB(dbAfter.peakRss)} | ${formatMB(dbRssSavingBytes)} | **${dbRssSavingPct}%** |

---

## 💡 Principais Aprendizados

### 1. Streams são seus melhores amigos para I/O de arquivos
Ao usar \`fs.readFileSync\`, o arquivo de mais de 70MB precisa ser alocado em buffer e depois quebrado em arrays gigantes. Isso força o Node.js a alocar centenas de MB de memória Heap e RSS apenas para conter as strings intermediárias e objetos estruturados.
Usando **Streams** e processando linha por linha, a memória necessária é independente do tamanho do arquivo original. O script rodaria com o mesmo consumo de memória se o arquivo tivesse 10GB ou 100GB!

### 2. Evite carregar tudo do banco de dados de uma vez
Muitas ORMs e drivers de banco de dados têm métodos como \`findAll()\` que parecem inofensivos, mas quando a tabela cresce, eles tentam converter milhões de linhas em objetos JS de uma só vez.
Usar **Cursores**, **Streams do Banco (ex: pg-query-stream)** ou **Paginação** permite limitar a quantidade de instâncias ativas na Heap a qualquer momento, evitando travamentos, gargalos no Garbage Collector e falhas de \`out of memory\`.
`;

  fs.writeFileSync(path.join(__dirname, 'README.md'), readmeContent);
  console.log('README.md atualizado com sucesso!');
}

main().catch(console.error);

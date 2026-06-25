import fs from 'node:fs';
import readline from 'node:readline';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startTracking, formatMB } from './utils/memory.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const filePath = path.join(__dirname, 'large-dataset.csv');

async function run() {
  if (!fs.existsSync(filePath)) {
    console.error('Arquivo CSV não encontrado. Por favor, rode "npm run generate-data" primeiro.');
    process.exit(1);
  }

  const tracker = startTracking();

  console.log('--- CSV AFTER: Processando arquivo como Stream (linha por linha) ---');
  console.log(`Memória Inicial - Heap: ${formatMB(process.memoryUsage().heapUsed)} | RSS: ${formatMB(process.memoryUsage().rss)}`);

  const fileStream = fs.createReadStream(filePath);
  const rl = readline.createInterface({
    input: fileStream,
    crlfDelay: Infinity
  });

  let recordsProcessed = 0;
  let totalSalary = 0;
  let devCount = 0;
  let isHeader = true;
  let headers = [];

  for await (const line of rl) {
    if (isHeader) {
      headers = line.split(',');
      isHeader = false;
      continue;
    }

    const trimmedLine = line.trim();
    if (!trimmedLine) continue;

    const match = trimmedLine.match(/^(\d+),"([^"]+)","([^"]+)","([^"]+)",([\d.]+),([\d-]+),"([^"]+)"/);

    if (match) {
      recordsProcessed++;
      const salary = parseFloat(match[5]);
      const role = match[4];
      
      totalSalary += salary;
      if (role === 'Developer') {
        devCount++;
      }
    }
  }

  const averageSalary = recordsProcessed ? (totalSalary / recordsProcessed) : 0;

  console.log(`Processados ${recordsProcessed} registros.`);
  console.log(`Média salarial: ${averageSalary.toFixed(2)}`);
  console.log(`Total de Developers: ${devCount}`);

  await new Promise(resolve => setTimeout(resolve, 100));

  const stats = tracker.stop();

  console.log(`Memória Pico - Heap: ${formatMB(stats.peakHeapUsed)} | RSS: ${formatMB(stats.peakRss)}`);
  console.log(`Memória Final - Heap: ${formatMB(stats.finalHeapUsed)} | RSS: ${formatMB(stats.finalRss)}`);
  console.log(`Diferença de Pico - Heap: ${formatMB(stats.diffHeapUsed)} | RSS: ${formatMB(stats.diffRss)}`);
  
  console.log('---RESULT_START---');
  console.log(JSON.stringify({
    success: true,
    recordsProcessed,
    initialHeap: stats.initialHeapUsed,
    initialRss: stats.initialRss,
    peakHeap: stats.peakHeapUsed,
    peakRss: stats.peakRss,
    finalHeap: stats.finalHeapUsed,
    finalRss: stats.finalRss,
    diffHeap: stats.diffHeapUsed,
    diffRss: stats.diffRss
  }));
  console.log('---RESULT_END---');
}

run().catch(console.error);

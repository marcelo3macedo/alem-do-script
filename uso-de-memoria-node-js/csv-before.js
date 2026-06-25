import fs from 'node:fs';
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

  console.log('--- CSV BEFORE: Carregando arquivo inteiro em memória ---');
  console.log(`Memória Inicial - Heap: ${formatMB(process.memoryUsage().heapUsed)} | RSS: ${formatMB(process.memoryUsage().rss)}`);

  const fileContent = fs.readFileSync(filePath, 'utf-8');

  const lines = fileContent.split('\n');
  const headers = lines[0].split(',');

  const records = [];
  
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    
    const match = line.match(/^(\d+),"([^"]+)","([^"]+)","([^"]+)",([\d.]+),([\d-]+),"([^"]+)"/);
    
    if (match) {
      records.push({
        id: parseInt(match[1], 10),
        name: match[2],
        email: match[3],
        role: match[4],
        salary: parseFloat(match[5]),
        joinDate: match[6],
        bio: match[7]
      });
    }
  }

  let totalSalary = 0;
  let devCount = 0;
  
  for (const record of records) {
    totalSalary += record.salary;
    if (record.role === 'Developer') {
      devCount++;
    }
  }
  
  const averageSalary = records.length ? (totalSalary / records.length) : 0;

  console.log(`Processados ${records.length} registros.`);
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
    recordsProcessed: records.length,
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

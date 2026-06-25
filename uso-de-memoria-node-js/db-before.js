import { generateUser } from './utils/mock-db.js';
import { startTracking, formatMB } from './utils/memory.js';

async function run() {
  const tracker = startTracking();

  console.log('--- DB BEFORE: Buscando todos os registros do banco de uma vez ---');
  console.log(`Memória Inicial - Heap: ${formatMB(process.memoryUsage().heapUsed)} | RSS: ${formatMB(process.memoryUsage().rss)}`);

  const totalUsers = 100000;
  
  console.log(`Buscando ${totalUsers} registros do banco de dados fictício...`);
  
  const users = [];
  for (let i = 0; i < totalUsers; i++) {
    users.push(generateUser(i));
  }

  console.log('Processando usuários carregados em memória...');
  let adminCount = 0;
  let premiumCount = 0;

  for (const user of users) {
    if (user.role === 'Admin') {
      adminCount++;
    }
    if (user.metadata.tags.includes('premium')) {
      premiumCount++;
    }
  }

  console.log(`Processados ${users.length} usuários.`);
  console.log(`Total de Admins: ${adminCount}`);
  console.log(`Total de usuários Premium: ${premiumCount}`);

  await new Promise(resolve => setTimeout(resolve, 100));

  const stats = tracker.stop();

  console.log(`Memória Pico - Heap: ${formatMB(stats.peakHeapUsed)} | RSS: ${formatMB(stats.peakRss)}`);
  console.log(`Memória Final - Heap: ${formatMB(stats.finalHeapUsed)} | RSS: ${formatMB(stats.finalRss)}`);
  console.log(`Diferença de Pico - Heap: ${formatMB(stats.diffHeapUsed)} | RSS: ${formatMB(stats.diffRss)}`);

  console.log('---RESULT_START---');
  console.log(JSON.stringify({
    success: true,
    recordsProcessed: users.length,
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

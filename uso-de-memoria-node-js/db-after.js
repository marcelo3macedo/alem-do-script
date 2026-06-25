import { generateUser } from './utils/mock-db.js';
import { startTracking, formatMB } from './utils/memory.js';

async function* getUsersCursor(totalUsers, batchSize = 1000) {
  for (let i = 0; i < totalUsers; i += batchSize) {
    await new Promise(resolve => setImmediate(resolve));
    
    const batch = [];
    const end = Math.min(i + batchSize, totalUsers);
    
    for (let j = i; j < end; j++) {
      batch.push(generateUser(j));
    }
    
    yield batch;
  }
}

async function run() {
  const tracker = startTracking();

  console.log('--- DB AFTER: Buscando registros em lotes (Streaming/Cursor) ---');
  console.log(`Memória Inicial - Heap: ${formatMB(process.memoryUsage().heapUsed)} | RSS: ${formatMB(process.memoryUsage().rss)}`);

  const totalUsers = 100000;
  const batchSize = 1000;
  
  console.log(`Buscando ${totalUsers} registros do banco em lotes de ${batchSize}...`);
  
  let recordsProcessed = 0;
  let adminCount = 0;
  let premiumCount = 0;

  for await (const batch of getUsersCursor(totalUsers, batchSize)) {
    for (const user of batch) {
      recordsProcessed++;
      if (user.role === 'Admin') {
        adminCount++;
      }
      if (user.metadata.tags.includes('premium')) {
        premiumCount++;
      }
    }
  }

  console.log(`Processados ${recordsProcessed} usuários.`);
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

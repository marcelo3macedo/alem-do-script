export function formatMB(bytes) {
  return (bytes / 1024 / 1024).toFixed(2) + ' MB';
}

export function startTracking() {
  const initialMemory = process.memoryUsage();
  let peakHeapUsed = initialMemory.heapUsed;
  let peakRss = initialMemory.rss;

  const interval = setInterval(() => {
    const mem = process.memoryUsage();
    if (mem.heapUsed > peakHeapUsed) {
      peakHeapUsed = mem.heapUsed;
    }
    if (mem.rss > peakRss) {
      peakRss = mem.rss;
    }
  }, 5);

  interval.unref();

  return {
    initial: initialMemory,
    stop: () => {
      clearInterval(interval);
      const finalMemory = process.memoryUsage();
      return {
        initialHeapUsed: initialMemory.heapUsed,
        initialRss: initialMemory.rss,
        peakHeapUsed,
        peakRss,
        finalHeapUsed: finalMemory.heapUsed,
        finalRss: finalMemory.rss,
        diffHeapUsed: peakHeapUsed - initialMemory.heapUsed,
        diffRss: peakRss - initialMemory.rss
      };
    }
  };
}

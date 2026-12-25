import { createHistogram, monitorEventLoopDelay, performance, type RecordableHistogram } from "node:perf_hooks";

function summary(histogram: RecordableHistogram | ReturnType<typeof monitorEventLoopDelay>, unitsPerMs: number) {
  const ms = (value: number) => Math.round(value / unitsPerMs * 100) / 100;
  return { count: histogram.count, p50Ms: ms(histogram.percentile(50)), p95Ms: ms(histogram.percentile(95)),
    p99Ms: ms(histogram.percentile(99)), maxMs: ms(histogram.max) };
}

export function createGameMetrics() {
  if (process.env.LUOYANG_PERF_LOG !== "1") return;
  const loopDelay = monitorEventLoopDelay({ resolution: 10 });
  const timings = new Map<string, RecordableHistogram>();
  const frames = new Map<string, { count: number; jsonBytes: number }>();
  const counts = new Map<string, number>();
  let loopUtilization = performance.eventLoopUtilization();
  let maxSocketBufferBytes = 0;
  loopDelay.enable();

  return {
    duration(name: string, ms: number) {
      let histogram = timings.get(name);
      if (!histogram) {
        histogram = createHistogram({ figures: 3 });
        timings.set(name, histogram);
      }
      histogram.record(Math.max(1, Math.round(ms * 1_000)));
    },
    send(type: string, payload: string) {
      const frame = frames.get(type) ?? { count: 0, jsonBytes: 0 };
      frame.count++;
      frame.jsonBytes += Buffer.byteLength(payload);
      frames.set(type, frame);
    },
    count(name: string, amount = 1) { counts.set(name, (counts.get(name) ?? 0) + amount); },
    socketBuffer(bytes: number) { maxSocketBufferBytes = Math.max(maxSocketBufferBytes, bytes); },
    log(channels: number) {
      const currentUtilization = performance.eventLoopUtilization();
      const { utilization } = performance.eventLoopUtilization(currentUtilization, loopUtilization);
      console.info(JSON.stringify({ type: "luoyang-performance", channels, eventLoopUtilization: utilization,
        eventLoopDelay: summary(loopDelay, 1_000_000), maxSocketBufferBytes, frames: Object.fromEntries(frames),
        counts: Object.fromEntries(counts), timings: Object.fromEntries([...timings].map(([name, histogram]) =>
          [name, summary(histogram, 1_000)])) }));
      loopUtilization = currentUtilization;
      loopDelay.reset();
      maxSocketBufferBytes = 0;
      timings.clear();
      counts.clear();
      frames.clear();
    },
    stop() { loopDelay.disable(); },
  };
}

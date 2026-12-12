// Normalized autocorrelation. A 40–55 ms window contains several cycles of
// most voices but is short enough to follow a changing note in real time.
export function detectPitch(samples, sampleRate, {
  minConfidence = 0.74, minRms = 0.002, peakRatio = 0.91,
} = {}) {
  // Average before decimating. This keeps the cost similar at 44.1 and 96 kHz.
  const stride = Math.max(1, Math.round(sampleRate / 9000));
  const rate = sampleRate / stride;
  const n = Math.min(Math.floor(samples.length / stride), Math.ceil(rate * 0.055));
  if (!Number.isFinite(n) || n < 32) return null;

  const x = new Float32Array(n);
  let index = samples.length - n * stride;
  let mean = 0;
  for (let i = 0; i < n; i++) {
    let total = 0;
    for (let s = 0; s < stride; s++) total += samples[index++];
    x[i] = total / stride;
    mean += x[i];
  }
  mean /= n;
  let energy = 0;
  let prior = x[0];
  for (let i = 0; i < n; i++) {
    // Soften sharp harmonics to keep short periods measurable between bins.
    const value = x[i];
    x[i] = (prior + 2 * value + (x[i + 1] ?? value)) / 4 - mean;
    prior = value;
    energy += x[i] * x[i];
  }
  const rms = Math.sqrt(energy / n);
  if (!(rms >= minRms)) return null;

  // Normalize for the changing energy and length of the overlapping windows.
  const last = Math.min(Math.ceil(rate / 63), Math.floor(n / 2));
  const correlation = new Float32Array(last + 2);
  let norm = 2 * energy;
  for (let lag = 1; lag <= last + 1; lag++) {
    norm -= x[lag - 1] ** 2 + x[n - lag] ** 2;
    let dot = 0;
    for (let i = 0; i < n - lag; i++) dot += x[i] * x[i + lag];
    correlation[lag] = norm > 0 ? 2 * dot / norm : 0;
  }

  // Ignore the lobe at zero. Prefer the first peak close to the strongest
  // peak so that multiples of the real period don't win by tiny margins.
  let first = 1;
  while (first <= last && correlation[first] > 0) first++;
  first = Math.max(first, Math.floor(rate / 1200));
  let best = 0;
  for (let i = first; i <= last; i++) best = Math.max(best, correlation[i]);
  const threshold = Math.max(minConfidence, peakRatio * best);
  for (let i = first; i <= last; i++) {
    const a = correlation[i - 1], b = correlation[i], c = correlation[i + 1];
    if (b < a || b <= c) continue;
    // A parabola through three samples estimates the period between bins.
    const shift = 0.5 * (a - c) / (a - 2 * b + c);
    const confidence = Math.min(1, b + 0.25 * (c - a) * shift);
    if (confidence < threshold) continue;
    const lag = i + shift;
    const hz = rate / lag;
    if (hz >= 63 && hz <= 1200) {
      return { hz, midi: 69 + 12 * Math.log2(hz / 440), confidence, rms };
    }
  }
  return null;
}

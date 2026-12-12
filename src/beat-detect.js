// Analyze short, overlapping windows only after an attack. The FFT buffers,
// window and lookup tables are reused across hits in the audio callback.
class Spectrum {
  constructor(size, rate) {
    this.real = new Float32Array(size);
    this.imag = new Float32Array(size);
    this.window = new Float32Array(size);
    this.sin = new Float32Array(size);
    this.cos = new Float32Array(size);
    this.reverse = new Uint16Array(size);
    for (let i = 0; i < size; i++) {
      const angle = 2 * Math.PI * i / size;
      this.sin[i] = Math.sin(angle);
      this.cos[i] = Math.cos(angle);
      this.window[i] = 0.5 - 0.5 * this.cos[i];
      this.reverse[i] = (this.reverse[i >> 1] >> 1) | ((i & 1) * (size >> 1));
    }
    const hz = rate / size;
    this.limit = Math.floor(Math.min(12000, rate / 2) / hz);
    this.low = Math.ceil(420 / hz);
    this.high = Math.ceil(Math.min(3600 / hz, this.limit * 0.62));
  }

  add(frame, hit) {
    const { real, imag, reverse, window, cos, sin } = this;
    const n = frame.length;
    for (let i = 0; i < n; i++) real[reverse[i]] = window[i] * frame[i];
    imag.fill(0);
    for (let half = 1; half < n; half *= 2) {
      const step = n / (2 * half);
      for (let start = 0; start < n; start += 2 * half) {
        for (let i = start, j = 0; i < start + half; i++, j += step) {
          const k = i + half;
          const r = real[k] * cos[j] + imag[k] * sin[j];
          const s = imag[k] * cos[j] - real[k] * sin[j];
          real[k] = real[i] - r;
          imag[k] = imag[i] - s;
          real[i] += r;
          imag[i] += s;
        }
      }
    }

    // A nearly pure tone fits into three adjacent Hann-windowed bins.
    let a = 0, b = 0, strongest = 0;
    for (let i = 0; i < this.limit; i++) {
      const power = real[i] ** 2 + imag[i] ** 2;
      if (i < this.low) hit.low += power;
      else if (i < this.high) hit.mid += power;
      else hit.high += power;
      strongest = Math.max(strongest, a + b + power);
      a = b;
      b = power;
    }
    hit.narrow += strongest;
  }
}

function classify(hit, spectrum, rate) {
  const { time, levels, energy, peak } = hit;
  // Reject a single click, isolated sample spike or very quiet tap.
  if (levels.length < 2 || energy < peak * peak * rate * 0.00065 || Math.max(...levels) < 0.009) return;
  const width = Math.max(1, Math.floor(levels.length / 4));
  let attack = 0, tail = 0;
  for (let i = 0; i < width; i++) {
    attack += levels[i];
    tail += levels[levels.length - 1 - i];
  }
  // Ignore singing, room hum and steady hiss. A beat starts with a burst.
  if (tail > 0.78 * attack) return;

  const total = hit.low + hit.mid + hit.high;
  if (!total) return;
  const low = hit.low / total, mid = hit.mid / total, high = hit.high / total;
  // Compare power per bin so broadband noise doesn't look like a hat
  // just because more bins fall in the treble band.
  const air = high / (spectrum.limit - spectrum.high);
  const body = mid / (spectrum.high - spectrum.low);
  const brightness = air / (air + body || 1);
  const narrow = hit.narrow / total;
  const event = (sound, margin) => ({
    time, sound, confidence: 0.55 + 0.44 * Math.max(0, Math.min(1, margin)),
  });
  // Even a low lip buzz should oscillate. A mic bias step can otherwise
  // produce a decaying bass transient when the device first opens.
  if (low >= 0.68) return hit.crossings >= 3 ? event('kick', (low - 0.68) / 0.3) : undefined;
  if (narrow > 0.74) return; // Pitched guide beep or whistle.
  if (high >= 0.57 && brightness >= 0.62 && low < 0.12) {
    return event('hat', (brightness - 0.62) / 0.23);
  }
  if (mid >= 0.19 && brightness < 0.61) {
    return event('snare', (mid - 0.19) + (0.61 - brightness));
  }
  return { time, sound: 'unknown', confidence: 0.4 };
}

/** Feed consecutive blocks of mono PCM. Hits are reported about 90 ms after
 * onset, timestamped from the first input sample, independent of block size.
 * Confidence is a heuristic margin between classes, not a probability.
 */
export class BeatDetector {
  constructor(sampleRate) {
    if (!(sampleRate >= 8000 && sampleRate <= 384000)) throw new RangeError('Invalid audio sample rate');
    this.rate = sampleRate;
    const size = 2 ** Math.round(Math.log2(sampleRate * 0.012));
    this.spectrum = new Spectrum(size, sampleRate);
    this.frame = new Float32Array(size);
    this.hop = this.index = size / 2;
    this.windows = Math.round(0.09 * sampleRate / this.hop);
    this.cutoff = 1 - Math.exp(-2 * Math.PI * 35 / sampleRate);
    this.dc = this.count = this.envelope = 0;
    this.pending = null;
  }

  push(samples) {
    const events = [];
    for (let i = 0; i < samples.length; i++) {
      const sample = samples[i];
      this.dc += this.cutoff * (sample - this.dc);
      this.frame[this.index++] = sample - this.dc;
      this.count++;
      if (this.index === this.frame.length) this.#step(events);
    }
    return events;
  }

  #step(events) {
    const { frame, hop, index, rate } = this;
    let energy = 0, peak = 0;
    for (let i = hop; i < index; i++) {
      energy += frame[i] ** 2;
      peak = Math.max(peak, Math.abs(frame[i]));
    }
    const rms = Math.sqrt(energy / (index - hop));
    // A decaying envelope raises the onset threshold in a noisy room and
    // prevents a single long release from triggering a second hit.
    if (!this.pending && rms >= 0.007 && peak >= 0.013 && rms > this.envelope * 1.7) {
      let onset = hop;
      const threshold = Math.max(0.006, this.envelope * 1.5);
      while (onset < index && Math.abs(frame[onset]) < threshold) onset++;
      this.pending = {
        time: (this.count - index + onset) / rate,
        levels: [], energy: 0, peak: 0, low: 0, mid: 0, high: 0, narrow: 0,
        sign: 0, crossings: 0,
      };
    }
    this.envelope = Math.max(rms, this.envelope * 0.84);
    const hit = this.pending;
    if (hit) {
      hit.levels.push(rms);
      hit.energy += energy;
      hit.peak = Math.max(hit.peak, peak);
      for (let i = hop; i < index; i++) {
        if (Math.abs(frame[i]) < 0.05 * hit.peak) continue;
        const sign = Math.sign(frame[i]);
        if (sign * hit.sign < 0) hit.crossings++;
        hit.sign = sign;
      }
      this.spectrum.add(frame, hit);
      if (hit.levels.length === this.windows) this.#finish(events);
    }
    this.index = hop;
    frame.copyWithin(0, hop);
  }

  #finish(events) {
    const result = classify(this.pending, this.spectrum, this.rate);
    if (result) events.push(result);
    this.pending = null;
  }

  flush() {
    const events = [];
    if (this.index > this.hop) {
      this.frame.fill(0, this.index);
      this.#step(events);
    }
    if (this.pending) this.#finish(events);
    return events;
  }
}

/*
 * Ambient sounds, computed sample by sample so that no audio files are needed. Each one is a stereo loop
 * without a seam: single events wrap around the end, continuous noise is cross-faded.
 */
const SECONDS = { noise: 8, rain: 14, sea: 24 };
const LOUDNESS = 0.11; // RMS, the same for all

/** Fast generator for numbers from 0 to 1, repeatable by its seed. */
function randomizer(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Continuous sound from step(), whose end fades into its beginning. */
function seamless(length, rate, step) {
  const fade = Math.floor(rate / 2);
  for (let i = 0; i < rate / 4; i++) step(); // filters settle first
  const raw = Float32Array.from({ length: length + fade }, step);
  const out = raw.slice(0, length);
  for (let i = 0; i < fade; i++) {
    const x = (i / fade) * (Math.PI / 2);
    out[i] = raw[i] * Math.sin(x) + raw[length + i] * Math.cos(x);
  }
  return out;
}

/** Low-pass filter of first order as a function of the sample. */
function lowpass(frequency, rate) {
  const k = 1 - Math.exp((-2 * Math.PI * frequency) / rate);
  let y = 0;
  return (x) => (y += k * (x - y));
}

/** Resonance at a frequency, gives each drop its tone. */
function resonator(frequency, width, rate) {
  const r = Math.exp((-Math.PI * width) / rate);
  const w = (2 * Math.PI * frequency) / rate;
  const a = 2 * r * Math.cos(w);
  const gain = (1 - r) * 2 * Math.sin(w); // as loud at every frequency
  let y1 = 0;
  let y2 = 0;
  return (x) => {
    const y = gain * x + a * y1 - r * r * y2;
    y2 = y1;
    y1 = y;
    return y;
  };
}

function noise(length, rate, random) {
  // White noise with the harsh top taken off.
  return [0, 1].map(() => {
    const soft = lowpass(7000, rate);
    return seamless(length, rate, () => soft(random() * 2 - 1));
  });
}

function rain(length, rate, random) {
  const channels = [0, 1].map(() => {
    const top = lowpass(6500, rate);
    const cut = lowpass(500, rate);
    const rumble = lowpass(160, rate);
    return seamless(length, rate, () => {
      const x = random() * 2 - 1;
      const hiss = top(x);
      return (hiss - cut(hiss)) * 0.5 + rumble(random() * 2 - 1) * 1.1;
    });
  });
  // Single drops, near and far
  const drops = Math.floor((length / rate) * 55);
  for (let d = 0; d < drops; d++) {
    const start = Math.floor(random() * length);
    const level = 0.06 + 0.34 * random() ** 5;
    const pan = random();
    const ring = resonator(1200 + 4200 * random() ** 2, 500 + 900 * random(), rate);
    const size = Math.floor(rate * (0.006 + 0.02 * random()));
    for (let i = 0; i < size; i++) {
      const v = ring(random() * 2 - 1) * Math.exp((-5 * i) / size) * level * 9;
      const at = (start + i) % length;
      channels[0][at] += v * Math.cos((pan * Math.PI) / 2);
      channels[1][at] += v * Math.sin((pan * Math.PI) / 2);
    }
  }
  return channels;
}

function sea(length, rate, random) {
  // Three waves of different size per loop: start and width as shares of the loop, height
  const waves = [[0.02, 0.36, 1], [0.35, 0.3, 0.7], [0.66, 0.33, 0.88]];
  const swell = Float32Array.from({ length }, (_, i) => waves.reduce((sum, [start, width, height]) => {
    const x = ((i / length - start + 1) % 1) / width;
    if (x >= 1) return sum;
    // Rolls in quickly and runs back slowly
    const shape = x < 0.32 ? Math.sin((x / 0.32) * (Math.PI / 2)) ** 2 : Math.cos(((x - 0.32) / 0.68) * (Math.PI / 2)) ** 1.6;
    return sum + height * shape;
  }, 0));
  return [0, 1].map((side) => {
    const low = lowpass(170, rate);
    const deep = seamless(length, rate, () => low(random() * 2 - 1) * 1.6);
    const white = seamless(length, rate, () => random() * 2 - 1);
    const delay = side * Math.floor(rate * 0.18); // a wave reaches one ear first
    const out = new Float32Array(length);
    let y = 0;
    let z = 0;
    // The first second runs twice, so that the filters go on where the loop ends.
    for (let n = 0; n < length + rate; n++) {
      const i = n % length;
      const s = swell[(i + delay) % length];
      const k = 1 - Math.exp((-2 * Math.PI * (260 + 4200 * s ** 1.7)) / rate); // the higher, the brighter
      y += k * (white[i] - y);
      z += k * (y - z);
      out[i] = deep[i] * (0.5 + 0.5 * s) + z * (0.12 + 0.8 * s);
    }
    return out;
  });
}

/** Computes a sound as [left, right] at a sample rate. */
export function makeSound(name, rate, seed = 7) {
  const length = Math.floor(rate * SECONDS[name]);
  const channels = { noise, rain, sea }[name](length, rate, randomizer(seed));
  const power = channels.reduce((sum, c) => sum + c.reduce((s, x) => s + x * x, 0), 0) / (2 * length);
  const gain = LOUDNESS / Math.sqrt(power);
  // tanh rounds off rare peaks instead of cutting them
  return channels.map((c) => c.map((x) => Math.tanh(x * gain)));
}

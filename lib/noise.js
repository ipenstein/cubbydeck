/*
 * White noise, computed sample by sample as a stereo loop without a seam. The other ambient sounds are recordings,
 * see sounds/README.md.
 */
const SECONDS = 8;
const LOUDNESS = 0.11; // RMS, the same as in the recordings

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

function noise(length, rate, random) {
  // White noise with the harsh top taken off.
  return [0, 1].map(() => {
    const soft = lowpass(7000, rate);
    return seamless(length, rate, () => soft(random() * 2 - 1));
  });
}

/** White noise as [left, right] at a sample rate, as loud as the recordings in sounds/. */
export function makeNoise(rate, seed = 7) {
  const length = Math.floor(rate * SECONDS);
  const channels = noise(length, rate, randomizer(seed));
  const power = channels.reduce((sum, c) => sum + c.reduce((s, x) => s + x * x, 0), 0) / (2 * length);
  const gain = LOUDNESS / Math.sqrt(power);
  // tanh rounds off rare peaks instead of cutting them
  return channels.map((c) => c.map((x) => Math.tanh(x * gain)));
}

import { makeSound } from './lib/sounds.js';

/*
 * Plays sound for background.js: in Chrome as an invisible page, as a service worker can't do it, in Firefox as part
 * of background.js. That way it goes on when the
 * tab with the widget is left or closed. Chrome closes this page after half a minute of silence.
 */
const FADE = 0.9; // s
const context = new AudioContext();
const buffers = {};
let current = null; // { name, source, gain }

function bufferOf(name) {
  if (!buffers[name]) {
    const channels = makeSound(name, context.sampleRate);
    buffers[name] = context.createBuffer(2, channels[0].length, context.sampleRate);
    channels.forEach((data, i) => buffers[name].copyToChannel(data, i));
  }
  return buffers[name];
}

function fade(gain, value) {
  if (gain.gain.cancelAndHoldAtTime) {
    gain.gain.cancelAndHoldAtTime(context.currentTime);
  } else {
    const { value: now } = gain.gain; // Firefox
    gain.gain.cancelScheduledValues(context.currentTime);
    gain.gain.setValueAtTime(now, context.currentTime);
  }
  gain.gain.linearRampToValueAtTime(value, context.currentTime + FADE);
}

function play(name, volume) {
  // Hearing isn't linear, the square makes the slider feel even.
  const level = volume ** 2 * 2;
  if (current?.name === name) {
    if (current) fade(current.gain, level);
    return;
  }
  if (current) {
    fade(current.gain, 0);
    current.source.stop(context.currentTime + FADE);
    current = null;
  }
  if (!name) return;
  const gain = new GainNode(context, { gain: 0 });
  const source = new AudioBufferSourceNode(context, { buffer: bufferOf(name), loop: true });
  source.connect(gain).connect(context.destination);
  source.start();
  fade(gain, level);
  current = { name, source, gain };
}

/** Soft bell: rising when a break begins, falling when it is over. */
function ring(rising) {
  const notes = rising ? [523.25, 659.25, 783.99] : [783.99, 659.25, 523.25];
  notes.forEach((frequency, i) => {
    const start = context.currentTime + 0.05 + i * 0.28;
    for (const [partial, level] of [[1, 0.2], [2, 0.06], [3.01, 0.025]]) {
      const gain = new GainNode(context, { gain: 0 });
      const tone = new OscillatorNode(context, { frequency: frequency * partial });
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(level, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.6 / partial);
      tone.connect(gain).connect(context.destination);
      tone.start(start);
      tone.stop(start + 1.7);
    }
  });
}

export function handle(message) {
  if (message.ring) ring(message.ring === 'focus');
  if ('sound' in message) play(message.sound, message.volume); // without it, only the answer is wanted
  return { state: context.state, playing: current?.name ?? null };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message.target === 'audio') respond(handle(message));
});

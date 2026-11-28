// Every sound in Flipblocks is synthesised the moment it plays: no audio files, no network. A break is
// a filtered noise thump, a place is a short wooden knock, a crystal is a rising two-note chime, and
// the gravity flip is a long sweep that falls when you fall up.
let context = null;

/** Create or wake the WebAudio context. Call from a user gesture (click) or it stays asleep. */
export function initAudio() {
  if (typeof AudioContext === 'undefined' && typeof window.webkitAudioContext === 'undefined') return null;
  if (!context) {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    context = new Ctor();
  }
  if (context.state === 'suspended') context.resume();
  return context;
}

function now() {
  return context.currentTime;
}

function tone({ freq, to = freq, dur = 0.15, type = 'sine', gain = 0.12, delay = 0 }) {
  if (!context) return;
  const t = now() + delay;
  const osc = context.createOscillator();
  const amp = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (to !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(amp).connect(context.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noise({ dur = 0.12, gain = 0.14, cutoff = 900, delay = 0 }) {
  if (!context) return;
  const t = now() + delay;
  const frames = Math.floor(context.sampleRate * dur);
  const buffer = context.createBuffer(1, frames, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i += 1) {
    const fade = 1 - i / frames;
    data[i] = (Math.random() * 2 - 1) * fade * fade;
  }
  const src = context.createBufferSource();
  src.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(cutoff, t);
  const amp = context.createGain();
  amp.gain.setValueAtTime(gain, t);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter).connect(amp).connect(context.destination);
  src.start(t);
}

export const sfx = {
  dig() {
    noise({ dur: 0.12, gain: 0.11, cutoff: 1400 });
    tone({ freq: 190, to: 90, dur: 0.09, type: 'triangle', gain: 0.05 });
  },
  place() {
    noise({ dur: 0.06, gain: 0.08, cutoff: 2400 });
    tone({ freq: 160, to: 120, dur: 0.08, type: 'square', gain: 0.045 });
  },
  jump() {
    tone({ freq: 300, to: 460, dur: 0.1, type: 'triangle', gain: 0.045 });
  },
  step() {
    noise({ dur: 0.045, gain: 0.035, cutoff: 700 });
  },
  pickup() {
    tone({ freq: 720, dur: 0.11, type: 'sine', gain: 0.1 });
    tone({ freq: 1080, dur: 0.16, type: 'sine', gain: 0.09, delay: 0.08 });
    tone({ freq: 1440, dur: 0.22, type: 'triangle', gain: 0.06, delay: 0.16 });
  },
  flip() {
    tone({ freq: 520, to: 110, dur: 0.42, type: 'sawtooth', gain: 0.05 });
    tone({ freq: 130, to: 620, dur: 0.5, type: 'sine', gain: 0.08, delay: 0.04 });
  },
  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => tone({ freq: f, dur: 0.4, type: 'triangle', gain: 0.08, delay: i * 0.11 }));
    tone({ freq: 261.63, dur: 1.2, type: 'sine', gain: 0.06, delay: 0.1 });
  },
  hurt() {
    tone({ freq: 330, to: 70, dur: 0.45, type: 'sawtooth', gain: 0.09 });
    noise({ dur: 0.3, gain: 0.1, cutoff: 500 });
  },
  ui() {
    tone({ freq: 640, dur: 0.06, type: 'square', gain: 0.03 });
  },
};

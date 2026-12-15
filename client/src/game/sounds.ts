// Game sounds, made in the browser with the Web Audio API: no sound files to download.
// Approved on the sound board: food "nom-nom + yum", water gulps, treasure coins into a bag, shelter shield,
// a soft wrong-answer "bwomp", a tower bell (the Westminster Quarters) at checkpoints, and the ceremony.
// Each player hears only their own sounds. Mute is remembered on the laptop.
import type { ResourceType } from "../../../shared/mapTypes";

const MUTE_KEY = "zeroland-muted";
const VOLUME = 0.7;

let ctx: AudioContext | null = null;
let out: GainNode;
let verb: ConvolverNode;
let noiseBuf: AudioBuffer;
let muted = (() => {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
})();
const listeners = new Set<(m: boolean) => void>();
const R = Math.random;

function setup(): AudioContext | null {
  if (ctx) {
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    return ctx;
  }
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  const comp = ctx.createDynamicsCompressor();
  comp.connect(ctx.destination);
  out = ctx.createGain();
  out.gain.value = muted ? 0 : VOLUME;
  out.connect(comp);
  // A small room, so bells and fanfares ring a little.
  verb = ctx.createConvolver();
  const len = Math.round(ctx.sampleRate * 1.4);
  const b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (R() * 2 - 1) * (1 - i / len) ** 3;
  }
  verb.buffer = b;
  const wet = ctx.createGain();
  wet.gain.value = 0.25;
  verb.connect(wet);
  wet.connect(out);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
  return ctx;
}

/** Browsers only allow sound after the player clicks or presses a key; call this from the first one. */
export function unlockSounds() {
  setup();
}

function envOut(c: AudioContext, g: GainNode, t: number, vol: number, a: number, dur: number, send: number) {
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.connect(out);
  if (send) {
    const s = c.createGain();
    s.gain.value = send;
    g.connect(s);
    s.connect(verb);
  }
}

interface Tone { t: number; f: number; f2?: number; dur: number; type?: OscillatorType; vol?: number; a?: number; lp?: number; send?: number; detune?: number }
function tone(c: AudioContext, { t, f, f2, dur, type = "sine", vol = 0.3, a = 0.005, lp, send = 0, detune = 0 }: Tone) {
  const o = c.createOscillator();
  o.type = type;
  o.detune.value = detune;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = c.createGain();
  let node: AudioNode = o;
  if (lp) {
    const fl = c.createBiquadFilter();
    fl.type = "lowpass";
    fl.frequency.value = lp;
    o.connect(fl);
    node = fl;
  }
  node.connect(g);
  envOut(c, g, t, vol, a, dur, send);
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** wob: [rate Hz, depth Hz] sways the filter, like a breeze */
interface Hiss { t: number; dur: number; vol?: number; type?: BiquadFilterType; f?: number; f2?: number; q?: number; a?: number; send?: number; wob?: [number, number] }
function hiss(c: AudioContext, { t, dur, vol = 0.3, type = "bandpass", f = 1000, f2, q = 1, a = 0.002, send = 0, wob }: Hiss) {
  const s = c.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = true;
  const fl = c.createBiquadFilter();
  fl.type = type;
  fl.Q.value = q;
  fl.frequency.setValueAtTime(f, t);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  if (wob) {
    const lfo = c.createOscillator();
    const depth = c.createGain();
    lfo.frequency.value = wob[0];
    depth.gain.value = wob[1];
    lfo.connect(depth);
    depth.connect(fl.frequency);
    lfo.start(t);
    lfo.stop(t + dur + 0.05);
  }
  const g = c.createGain();
  s.connect(fl);
  fl.connect(g);
  envOut(c, g, t, vol, a, dur, send);
  s.start(t, R() * 1.5);
  s.stop(t + dur + 0.05);
}

const marimba = (c: AudioContext, t: number, f: number, vol = 0.2) => {
  tone(c, { t, f, dur: 0.45, vol, a: 0.002, send: 0.2 });
  tone(c, { t, f: f * 4, dur: 0.08, vol: vol * 0.25, a: 0.001 });
};
const brass = (c: AudioContext, t: number, f: number, dur: number, vol = 0.07) =>
  [-7, 7].forEach((detune) => tone(c, { t, f, dur, type: "sawtooth", vol, lp: 2400, a: 0.02, detune, send: 0.3 }));

const SOUNDS = {
  /** Food: "nom-nom", then a happy "yum" on a marimba. */
  food(c: AudioContext, t: number) {
    [0, 0.16].forEach((x) => {
      tone(c, { t: t + x, f: 560, f2: 240, dur: 0.1, type: "triangle", vol: 0.35, lp: 1800 });
      hiss(c, { t: t + x, dur: 0.03, f: 1400, q: 1, vol: 0.12 });
    });
    [523, 659, 784].forEach((f, i) => marimba(c, t + 0.4 + i * 0.07, f));
  },
  /** Water: gulp, gulp, gulp, with a few bubbles. */
  water(c: AudioContext, t: number) {
    for (let k = 0; k < 3; k++) {
      const t0 = t + k * 0.36;
      tone(c, { t: t0, f: 330, f2: 120, dur: 0.13, vol: 0.45, lp: 900, a: 0.01 });
      hiss(c, { t: t0, dur: 0.1, type: "lowpass", f: 600, vol: 0.12 });
      for (let j = 0; j < 2; j++) {
        const f = 500 + R() * 350;
        tone(c, { t: t0 + 0.13 + j * 0.06, f, f2: f * 1.9, dur: 0.05, vol: 0.1 });
      }
    }
  },
  /** Treasure: coins clinking, then landing in a bag. */
  treasure(c: AudioContext, t: number) {
    for (let k = 0; k < 6; k++) {
      const f0 = 1900 + R() * 900;
      for (const [m, v, d] of [[1, 0.16, 0.5], [2.4, 0.1, 0.35], [3.9, 0.07, 0.25], [5.6, 0.04, 0.18]]) tone(c, { t, f: f0 * m, dur: d, vol: v, send: 0.3 });
      hiss(c, { t, dur: 0.02, type: "highpass", f: 6000, vol: 0.18 });
      t += 0.06 + R() * 0.05;
    }
    tone(c, { t: t + 0.06, f: 120, f2: 60, dur: 0.18, vol: 0.4 });
    hiss(c, { t: t + 0.06, dur: 0.16, type: "lowpass", f: 450, vol: 0.3 });
  },
  /** Shelter: a shield powers up around you. */
  shelter(c: AudioContext, t: number) {
    hiss(c, { t, dur: 0.5, f: 300, f2: 3000, q: 2, vol: 0.4, a: 0.05 });
    tone(c, { t, f: 220, f2: 880, dur: 0.45, vol: 0.25, a: 0.05 });
    [2093, 2637, 3136].forEach((f, i) => tone(c, { t: t + 0.42 + i * 0.07, f, dur: 0.4, vol: 0.14, send: 0.5 }));
  },
  /** Wrong answer: a soft "bwomp-bwomp". */
  wrong(c: AudioContext, t: number) {
    tone(c, { t, f: 311, dur: 0.2, type: "triangle", vol: 0.3, lp: 1200 });
    tone(c, { t: t + 0.18, f: 233, f2: 207, dur: 0.38, type: "triangle", vol: 0.3, lp: 1200 });
  },
  /** Checkpoint: a tower bell plays the Westminster Quarters (the Big Ben chime), about 5 seconds. */
  checkpoint(c: AudioContext, t: number) {
    const bell = (x: number, f: number, v = 1) => {
      for (const [m, vol, d] of [[0.5, 0.08, 3], [1, 0.16, 2.4], [1.2, 0.08, 1.6], [1.5, 0.05, 1.2], [2, 0.1, 1.4], [2.5, 0.04, 0.7], [3, 0.03, 0.6], [4.2, 0.02, 0.4]])
        tone(c, { t: t + x, f: f * m, dur: d, vol: vol * v, a: 0.003, send: 0.5 });
      hiss(c, { t: t + x, dur: 0.02, f: 2500, q: 1, vol: 0.05 });
    };
    const Gs = 415, Fs = 370, E = 330, B = 247;
    ([[Gs, 0], [Fs, 1], [E, 2], [B, 3], [E, 5], [Gs, 6], [Fs, 7], [B, 8]] as const).forEach(([f, n]) => bell(n * 0.5, f, n === 3 || n === 8 ? 1.15 : 1));
  },
  /** Ceremony, while the scores are counted: a drum roll that grows, ending on a soft hit. */
  drumroll(c: AudioContext, t: number) {
    for (let x = 0; x < 2.6; x += 0.045) hiss(c, { t: t + x, dur: 0.06, f: 1800, q: 0.8, vol: 0.04 + 0.2 * (x / 2.6) });
    tone(c, { t: t + 2.65, f: 80, f2: 50, dur: 0.35, vol: 0.4 });
  },
  /** Ceremony, third and second place: a short "ta-da". */
  reveal(c: AudioContext, t: number) {
    brass(c, t, 392, 0.14);
    [523, 659].forEach((f) => brass(c, t + 0.15, f, 0.7));
  },
  /** Ceremony, the winner: cymbal and fanfare, then applause. */
  winner(c: AudioContext, t: number) {
    hiss(c, { t, dur: 1.6, type: "highpass", f: 3000, vol: 0.3, send: 0.4 });
    tone(c, { t, f: 80, f2: 50, dur: 0.4, vol: 0.5 });
    brass(c, t, 392, 0.14);
    brass(c, t + 0.15, 392, 0.14);
    brass(c, t + 0.3, 392, 0.14);
    [523, 659, 784].forEach((f) => brass(c, t + 0.45, f, 1.2));
    for (let k = 0; k < 220; k++) {
      const x = 0.7 + R() * 2.6;
      hiss(c, { t: t + x, dur: 0.03, f: 900 + R() * 1800, q: 1, vol: (0.04 + R() * 0.1) * (1 - (x - 0.7) / 3) });
    }
  },
};
export type SoundName = keyof typeof SOUNDS;

/** Treasure Rush, second wave ("Breeze and marimba", approved on the preview board): a soft breeze while the
 *  parachutes sway down, then each landing on this player's screen plays the next note of a rising marimba
 *  tune, with a little flourish after the last. Times are seconds from now. */
const WAVE_NOTES = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568];
export function playWave(firstLanding: number, landings: number[]) {
  if (muted) return;
  const c = setup();
  if (!c || c.state !== "running") return;
  try {
    (window as unknown as { zeroSounds?: string[] }).zeroSounds?.push("wave"); // test hook
    const t0 = c.currentTime + 0.03;
    const sway = 1.3; // the parachutes sway about 1.3 times a second
    hiss(c, { t: t0, dur: firstLanding + 0.15, vol: 0.16, type: "bandpass", f: 900, q: 1.2, a: 0.5, wob: [sway, 350] });
    hiss(c, { t: t0, dur: firstLanding + 0.15, vol: 0.08, type: "lowpass", f: 400, a: 0.6 });
    const times = [...landings].sort((a, b) => a - b).slice(0, WAVE_NOTES.length);
    times.forEach((x, i) => {
      const f = WAVE_NOTES[i];
      marimba(c, t0 + x, f, 0.26);
      tone(c, { t: t0 + x, f: f / 2, dur: 0.2, vol: 0.06 });
    });
    // The flourish: after the last landing (or after the breeze, if none landed on screen)
    const end = t0 + (times.length ? times[times.length - 1] : firstLanding);
    [1047, 1319, 2093].forEach((f, k) => tone(c, { t: end + 0.18 + k * 0.1, f, dur: 0.5, vol: 0.18, send: 0.3 }));
  } catch {
    /* a sound must never break the game */
  }
}

export function playSound(name: SoundName) {
  if (muted) return;
  const c = setup();
  if (!c || c.state !== "running") return; // no sound yet (the player hasn't clicked or pressed a key)
  try {
    (window as unknown as { zeroSounds?: string[] }).zeroSounds?.push(name); // test hook
    SOUNDS[name](c, c.currentTime + 0.03);
  } catch {
    /* a sound must never break the game */
  }
}

/** The sound for a correct answer at a location of this type. */
export const correctSound = (type: ResourceType): SoundName => type;

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem(MUTE_KEY, m ? "1" : "0");
  } catch {
    /* private mode */
  }
  if (ctx) out.gain.setTargetAtTime(m ? 0 : VOLUME, ctx.currentTime, 0.02);
  listeners.forEach((l) => l(m));
}
export function onMuteChange(l: (m: boolean) => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

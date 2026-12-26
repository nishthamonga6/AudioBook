// Makes the loops in public/ambient from scratch, so there are no licences to worry about.
// Run with: npm run ambient
import { writeFileSync } from "node:fs";

const RATE = 22050;
let seed = 7;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
const lowpass = (cut) => {
  const a = 1 - Math.exp((-2 * Math.PI * cut) / RATE);
  let y = 0;
  return (x) => (y += a * (x - y));
};

/** Renders a little extra and folds the tail over the start, so the loop has no seam. */
function loop(seconds, fold, render) {
  const n = seconds * RATE;
  const f = Math.floor(fold * RATE);
  const raw = render(n + f);
  const out = raw.slice(0, n);
  for (let i = 0; i < f; i++) {
    const t = i / f;
    out[i] = raw[i] * Math.sqrt(t) + raw[n + i] * Math.sqrt(1 - t);
  }
  return out;
}

function save(name, data, peak) {
  const max = data.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  const buf = Buffer.alloc(44 + data.length * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + data.length * 2, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(RATE, 24);
  buf.writeUInt32LE(RATE * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(data.length * 2, 40);
  data.forEach((x, i) => buf.writeInt16LE(Math.round((x / max) * peak * 32767), 44 + i * 2));
  writeFileSync(new URL(`../public/ambient/${name}.wav`, import.meta.url), buf);
}

const rain = loop(14, 1.5, (n) => {
  const out = new Float64Array(n);
  const soft = lowpass(1400);
  const deep = lowpass(260);
  for (let i = 0; i < n; i++) {
    const w = rnd();
    out[i] = soft(w) * 0.5 + deep(w) * 0.9 + w * 0.035;
  }
  for (let d = 0; d < 900; d++) {
    const at = Math.floor(((rnd() + 1) / 2) * (n - 800));
    const freq = 1500 + (rnd() + 1) * 1600;
    const amp = 0.02 + 0.05 * ((rnd() + 1) / 2) ** 3;
    for (let i = 0; i < 500; i++) out[at + i] += amp * Math.exp(-i / 70) * Math.sin((2 * Math.PI * freq * i) / RATE);
  }
  return out;
});
save("rain", rain, 0.6);

const fire = loop(14, 1.5, (n) => {
  const out = new Float64Array(n);
  const rumble = lowpass(110);
  const air = lowpass(700);
  for (let i = 0; i < n; i++) {
    const sway = 0.75 + 0.25 * Math.sin(i / RATE) * Math.sin((i / RATE) * 2.7);
    out[i] = (rumble(rnd()) * 1.7 + air(rnd()) * 0.09) * sway;
  }
  for (let d = 0; d < 150; d++) {
    const at = Math.floor(((rnd() + 1) / 2) * (n - 1200));
    const amp = 0.06 + 0.5 * ((rnd() + 1) / 2) ** 4;
    const len = 25 + (rnd() + 1) * 70;
    const snap = lowpass(2600 + rnd() * 900);
    for (let i = 0; i < 900; i++) out[at + i] += amp * Math.exp(-i / len) * snap(rnd());
  }
  return out;
});
save("fireplace", fire, 0.7);

// Lo-fi: four soft electric-piano chords at 72 bpm. Notes wrap round the end, so it loops exactly.
const beat = 60 / 72;
const lofi = new Float64Array(Math.round(beat * 16 * RATE));
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const add = (at, len, fn) => {
  for (let i = 0; i < len * RATE; i++) lofi[(Math.round(at * RATE) + i) % lofi.length] += fn(i / RATE);
};
[[50, 57, 60, 64, 65], [43, 59, 62, 65, 69], [48, 55, 59, 62, 64], [45, 55, 60, 61, 64]].forEach((chord, bar) => {
  for (const hit of [0, 2.5]) {
    chord.forEach((m, k) => {
      const f = hz(m);
      const amp = (k ? 0.12 : 0.2) * (hit ? 0.65 : 1);
      add((bar * 4 + hit) * beat + k * 0.018, 3.2, (t) => {
        const wow = 1 + 0.0012 * Math.sin(2 * Math.PI * 0.6 * t);
        const env = Math.min(1, t / 0.012) * Math.exp(-t / 1.1) * Math.min(1, (3.2 - t) / 0.2);
        return amp * env * (Math.sin(2 * Math.PI * f * wow * t) + 0.18 * Math.exp(-t * 5) * Math.sin(4 * Math.PI * f * t));
      });
    });
  }
  for (const b of [0, 2]) {
    add((bar * 4 + b) * beat, 0.3, (t) => 0.38 * Math.exp(-t / 0.09) * Math.sin(2 * Math.PI * (48 * t + 3 * (1 - Math.exp(-t * 30)))));
  }
  for (const b of [1, 3]) {
    const s = lowpass(1500);
    add((bar * 4 + b) * beat, 0.16, (t) => 0.22 * Math.exp(-t / 0.045) * s(rnd()));
  }
});
const tape = lowpass(900);
for (let i = 0; i < lofi.length; i++) lofi[i] += tape(rnd()) * 0.012;
save("lofi", lofi, 0.6);

// ---- Mood music for "Match the scene". Every note wraps round the end, so each loop is seamless.
function piece(seconds) {
  const buf = new Float64Array(Math.round(seconds * RATE));
  const note = (at, len, fn) => {
    const from = Math.round(at * RATE);
    for (let i = 0; i < len * RATE; i++) buf[(from + i) % buf.length] += fn(i / RATE, len);
  };
  /** A slow swelling chord tone, like quiet strings. */
  const pad = (at, len, midi, amp, bright = 0.25) => {
    const f = hz(midi);
    const p = rnd() * 6;
    note(at, len, (t) => {
      const env = Math.sin((Math.PI * t) / len) ** 1.4;
      const w = 2 * Math.PI * f * t + 0.6 * Math.sin(2 * Math.PI * 0.23 * t + p);
      return amp * env * (Math.sin(w) + 0.6 * Math.sin(w * 1.003 + p) + bright * Math.sin(2 * w) + bright * 0.4 * Math.sin(3 * w));
    });
  };
  /** A soft struck note, like a felt piano, with one quiet echo. */
  const felt = (at, midi, amp, tail = 1.6) => {
    const f = hz(midi);
    const tone = (t, len) =>
      Math.min(1, t / 0.02) * Math.min(1, (len - t) / 0.3) * Math.exp(-t / tail) * (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.exp(-t * 3) * Math.sin(4 * Math.PI * f * t));
    note(at, 4.5, (t, len) => amp * tone(t, len));
    note(at + 0.42, 4.5, (t, len) => amp * 0.28 * tone(t, len));
  };
  const beat = (at, amp, f = 46) => note(at, 0.5, (t) => amp * Math.min(1, t / 0.008) * Math.exp(-t / 0.13) * Math.sin(2 * Math.PI * f * t));
  return { buf, pad, felt, beat };
}

{ // romantic: warm major chords under a slow piano line
  const { buf, pad, felt } = piece(24);
  [[53, 57, 60, 64], [48, 55, 59, 64], [50, 57, 60, 65], [46, 53, 57, 62]].forEach((c, i) => c.forEach((m) => pad(i * 6 - 1, 8, m, 0.09, 0.15)));
  [[0, 76], [1.5, 72], [3, 69], [4.5, 72], [6, 71], [7.5, 67], [9.4, 64], [12, 74], [13.5, 77], [15, 72], [16.5, 69], [18, 70], [19.5, 74], [21.2, 69]].forEach(([t, m]) => felt(t, m, 0.13));
  save("mood-romantic", buf, 0.55);
}
{ // sensual: low, slow minor chords with a resting heartbeat
  const { buf, pad, felt, beat } = piece(24);
  [[45, 52, 55, 59, 60], [41, 48, 52, 57, 59], [38, 45, 53, 57, 60], [40, 47, 50, 55, 59]].forEach((c, i) => c.forEach((m) => pad(i * 6 - 1.2, 8.4, m, 0.1, 0.1)));
  for (let t = 0; t < 24; t += 1.5) beat(t, 0.26), beat(t + 0.3, 0.13);
  [[2.2, 71], [5, 67], [8.3, 69], [11, 64], [14.2, 72], [17, 65], [20.3, 67], [22.4, 62]].forEach(([t, m]) => felt(t, m, 0.07, 2.2));
  save("mood-sensual", buf, 0.55);
}
{ // suspense: a dark drone, a note that rubs against it, and far-off taps
  const { buf, pad, felt } = piece(24);
  for (let t = 0; t < 24; t += 6) pad(t - 2, 10, 33, 0.2, 0.3), pad(t, 9, 40, 0.09, 0.2);
  pad(3, 9, 64, 0.03), pad(4, 9, 65, 0.03), pad(14, 9, 63, 0.03), pad(15, 9, 64, 0.03);
  [[1, 81], [7.6, 80], [13.2, 81], [19.4, 75]].forEach(([t, m]) => felt(t, m, 0.045, 2.4));
  save("mood-suspense", buf, 0.5);
}
{ // dramatic: rising low strings over a slow drum
  const { buf, pad, beat } = piece(24);
  [[38, 45, 50, 53], [34, 46, 50, 53], [41, 48, 53, 57], [36, 43, 52, 55]].forEach((c, i) => c.forEach((m, k) => {
    pad(i * 6 - 0.8, 7.6, m, 0.12, 0.45);
    if (k) pad(i * 6 + 2, 5, m + 12, 0.04, 0.4);
  }));
  for (let t = 0; t < 24; t += 3) beat(t, 0.5, 52), beat(t + 2.25, 0.26, 48);
  save("mood-dramatic", buf, 0.6);
}
{ // neutral: almost nothing, a few soft notes over a thin warm chord
  const { buf, pad, felt } = piece(24);
  [[48, 55, 64], [45, 52, 60], [41, 48, 57], [43, 50, 59]].forEach((c, i) => c.forEach((m) => pad(i * 6 - 1, 8, m, 0.05, 0.08)));
  [[1, 72], [7, 76], [10, 71], [13.4, 69], [19, 74]].forEach(([t, m]) => felt(t, m, 0.07, 2));
  save("mood-neutral", buf, 0.4);
}
{ // sad: a lone slow piano over low minor strings
  const { buf, pad, felt } = piece(28);
  [[45, 52, 57, 60], [41, 48, 53, 57], [38, 45, 53, 57], [40, 47, 52, 56]].forEach((c, i) => c.forEach((m) => pad(i * 7 - 1.4, 9.8, m, 0.085, 0.2)));
  [[0, 69], [1.75, 72], [3.5, 71], [5.25, 69], [7, 65], [10.5, 69], [12.2, 67], [14, 65], [17.5, 62], [21, 64], [22.75, 68], [25.4, 64]].forEach(([t, m]) => felt(t, m, 0.16, 2.2));
  save("mood-sad", buf, 0.55);
}
{ // action: a fast, driving low pulse with hard drums and a rising edge
  const step = 60 / 132 / 2;
  const { buf, pad, beat } = piece(step * 128);
  const bite = (at, midi, amp) => {
    const f = hz(midi);
    const lp = lowpass(900);
    note2(buf, at, 0.2, (t) => amp * Math.min(1, t / 0.004) * Math.exp(-t / 0.07) * lp(2 * ((f * t) % 1) - 1 + 2 * ((f * 1.007 * t) % 1) - 1));
  };
  [38, 38, 34, 36].forEach((root, bar) => {
    for (let i = 0; i < 32; i++) {
      const at = (bar * 32 + i) * step;
      bite(at, root + (i % 8 === 6 ? 3 : i % 8 === 3 ? 12 : 0), i % 4 === 0 ? 0.5 : 0.3);
      if (i % 8 === 0) beat(at, 0.75, 50);
      if (i % 8 === 5) beat(at, 0.4, 58);
      if (i % 8 === 4) {
        const s = lowpass(3200);
        note2(buf, at, 0.14, (t) => 0.3 * Math.exp(-t / 0.035) * s(rnd()));
      }
    }
    pad(bar * 32 * step, 34 * step, root + 24, 0.06, 0.5);
    pad(bar * 32 * step, 34 * step, root + 27, 0.05, 0.5);
  });
  save("mood-action", buf, 0.6);
}
function note2(buf, at, len, fn) {
  const from = Math.round(at * RATE);
  for (let i = 0; i < len * RATE; i++) buf[(from + i) % buf.length] += fn(i / RATE);
}

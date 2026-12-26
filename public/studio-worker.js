// Runs the Kokoro voice model on the graphics chip, away from the page so nothing stutters.
import { KokoroTTS, env } from "./vendor/kokoro.web.js";

const MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";
const RATE = 24000;
let engine;
let direction = null; // how the line being made should be delivered

// Serve the small files from this site, and the big model too when public/models has a copy.
// Otherwise the model comes from Hugging Face once and stays in the browser's cache.
env.wasmPaths = new URL("./vendor/", import.meta.url).href;
const remoteFetch = self.fetch.bind(self);
self.fetch = async (input, init) => {
  const url = String(input?.url ?? input);
  const file = url.startsWith(`https://huggingface.co/${MODEL}/`) ? url.split("/").pop() : null;
  if (!file) return remoteFetch(input, init);
  const local = file.endsWith(".bin") ? `/vendor/voices/${file}` : file.endsWith(".onnx") ? "/models/kokoro.onnx" : `/vendor/kokoro/${file}`;
  const res = await remoteFetch(local, init).catch(() => null);
  return res?.ok ? res : remoteFetch(input, init);
};

const styles = new Map();
function style(voice) {
  if (!styles.has(voice)) {
    const load = remoteFetch(`/vendor/voices/${voice}.bin`).then(async (res) => {
      if (!res.ok) throw new Error("A voice could not be loaded.");
      return new Float32Array(await res.arrayBuffer());
    });
    styles.set(voice, load.catch((e) => (styles.delete(voice), Promise.reject(e))));
  }
  return styles.get(voice);
}

async function load() {
  const files = new Map();
  let shown = -1;
  const tts = await KokoroTTS.from_pretrained(MODEL, {
    dtype: "fp32",
    device: "webgpu",
    progress_callback: (p) => {
      if (p.status !== "progress" || !p.total) return;
      files.set(p.file, [p.loaded, p.total]);
      let loaded = 0;
      let total = 0;
      for (const [l, t] of files.values()) (loaded += l), (total += t);
      const percent = total > 1e7 ? Math.floor((loaded / total) * 100) : 0;
      if (percent !== shown) postMessage({ type: "progress", percent: (shown = percent) });
    },
  });
  // A voice is 256 numbers per length: the first half is the sound of the person, the second half
  // is how they deliver the line. Mixing mostly the second half changes the feeling, not the person.
  const model = tts.model;
  const session = model.sessions?.model;
  tts.model = async (inputs) => {
    if (direction) {
      const row = 256 * Math.min(Math.max(inputs.input_ids.dims.at(-1) - 2, 0), 509);
      // Expression and breath can come from two different voices.
      const lead = (await style(direction.toward)).subarray(row, row + 256);
      const breath = (await style(direction.breath ?? direction.toward)).subarray(row, row + 256);
      const own = inputs.style.data;
      for (let i = 0; i < 256; i++) own[i] += i < 128 ? (breath[i] - own[i]) * direction.timbre : (lead[i] - own[i]) * direction.delivery;
    }
    if (!session?.inputNames.includes("tokens")) return model(inputs);
    // Some copies of the model use other names for the same inputs.
    const out = await session.run({ tokens: inputs.input_ids.ort_tensor, style: inputs.style.ort_tensor, speed: inputs.speed.ort_tensor });
    return { waveform: { data: await out.audio.getData() } };
  };
  // The graphics chip prepares itself on the first line, so spend that on a line nobody waits for.
  await tts.generate("The night was quiet, and she waited by the window for him to come home.", { voice: "af_heart" });
  return tts;
}

/** One second-order filter: a shelf or a bell at `freq`, `db` louder or quieter. */
function eq(x, kind, freq, db) {
  const A = 10 ** (db / 40);
  const w = (2 * Math.PI * freq) / RATE;
  const c = Math.cos(w);
  const al = Math.sin(w) / 1.4;
  const s = 2 * Math.sqrt(A) * al;
  const [b0, b1, b2, a0, a1, a2] =
    kind === "low"
      ? [A * (A + 1 - (A - 1) * c + s), 2 * A * (A - 1 - (A + 1) * c), A * (A + 1 - (A - 1) * c - s), A + 1 + (A - 1) * c + s, -2 * (A - 1 + (A + 1) * c), A + 1 + (A - 1) * c - s]
      : [1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A];
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const y = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    (x2 = x1), (x1 = x[i]), (y2 = y1), (y1 = y);
    x[i] = y;
  }
}

/**
 * Gives a voice more character. `pitch` below 1 stretches the sound, which lowers the voice and makes
 * the speaker seem bigger (the model speaks faster to make up for it).
 * `bass` is extra chest tone in dB. Never add growl, noise or distortion: listeners hear that as scratching.
 */
function shape(input, { pitch = 1, bass = 0 }) {
  const out = new Float32Array(Math.floor((input.length - 3) / pitch));
  for (let i = 0; i < out.length; i++) {
    const at = i * pitch + 1;
    const k = Math.floor(at);
    const f = at - k;
    const [a, b, c, d] = [input[k - 1], input[k], input[k + 1], input[k + 2] ?? 0];
    out[i] = b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  }
  if (bass) eq(out, "low", 170, bass);
  return out;
}

/** Cuts the silence before and after a line. Done first, because shaping makes silence louder. */
function trim(samples) {
  let from = 0;
  let to = samples.length;
  while (from < to && Math.abs(samples[from]) < 0.006) from++;
  while (to > from && Math.abs(samples[to - 1]) < 0.006) to--;
  return samples.slice(Math.max(0, from - RATE * 0.03), Math.min(samples.length, to + RATE * 0.08));
}

/** Evens out loudness, applies the wanted level and packs the line as a WAV file. */
function finish(cut, gain) {
  let sum = 0;
  let peak = 1e-4;
  for (const x of cut) (sum += x * x), (peak = Math.max(peak, Math.abs(x)));
  const level = Math.min((0.09 / Math.max(1e-4, Math.sqrt(sum / cut.length))) * gain, 0.95 / peak);
  const fade = Math.min(cut.length / 2, RATE * 0.012);
  const out = new DataView(new ArrayBuffer(44 + cut.length * 2));
  const text = (at, s) => [...s].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  out.setUint32(4, 36 + cut.length * 2, true);
  text(8, "WAVEfmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 1, true);
  out.setUint32(24, RATE, true);
  out.setUint32(28, RATE * 2, true);
  out.setUint16(32, 2, true);
  out.setUint16(34, 16, true);
  text(36, "data");
  out.setUint32(40, cut.length * 2, true);
  for (let i = 0; i < cut.length; i++) {
    const edge = Math.min(1, i / fade, (cut.length - 1 - i) / fade);
    out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, cut[i] * level * edge)) * 32767, true);
  }
  return out.buffer;
}

onmessage = async ({ data }) => {
  try {
    engine ??= load().catch((e) => ((engine = undefined), Promise.reject(e)));
    const tts = await engine;
    if (data.type === "load") return postMessage({ type: "ready", id: data.id });
    const { voice, speed, gain, toward, breath, timbre, delivery, sound } = data.direction;
    direction = toward ? { toward, breath, timbre, delivery } : null;
    const audio = await tts.generate(data.text, { voice, speed: speed / (sound?.pitch ?? 1) });
    const wav = finish(sound ? shape(trim(audio.audio), sound) : trim(audio.audio), gain);
    postMessage({ type: "clip", id: data.id, wav }, [wav]);
  } catch (e) {
    postMessage({ type: "error", id: data.id, message: String(e?.message ?? e) });
  }
};

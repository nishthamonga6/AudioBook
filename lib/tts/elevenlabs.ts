import "server-only";
import type { Mood, Pov, Segment } from "../types";

const API = "https://api.elevenlabs.io";
export const hasElevenLabs = () => Boolean(process.env.ELEVENLABS_API_KEY);

let checked: { key: string; works: boolean; until: number } | null = null;
/**
 * Whether the key may really make speech. A key can be wrong, or made without that permission. Asked with an empty
 * text: a good key gets an answer about the text, a bad one about the key, and neither costs credits.
 */
export async function elevenLabsWorks(): Promise<boolean> {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return false;
  if (checked?.key === key && checked.until > Date.now()) return checked.works;
  const res = await fetch(`${API}/v1/text-to-speech/${DEFAULT_VOICES.narrator}`, {
    method: "POST",
    headers: { "xi-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({ text: "", model_id: process.env.ELEVENLABS_MODEL || "eleven_v4" }),
    signal: AbortSignal.timeout(2500),
  }).catch(() => null);
  const body = res ? await res.text().catch(() => "") : "";
  const works = Boolean(res && res.status < 500 && res.status !== 401 && res.status !== 403 && !/authentication_error|api_key/.test(body));
  checked = { key, works, until: Date.now() + (works ? 60 : res ? 10 : 1) * 60_000 };
  return works;
}

// ElevenLabs' own replacements for George, Brian and Sarah, which expire on 31 December 2026.
const DEFAULT_VOICES: Record<Pov, string> = {
  narrator: "6WwXjDDEMyNmFG95zycZ", // Eldrin
  male: "8dEUmyPMdDdK91vboYih", // Sawyer
  female: "OZ0L6eISlOejga3XjDFt", // Talia
};

// Lower stability = more emotion in the voice; style pushes the delivery further.
const DELIVERY: Record<Mood, { stability: number; similarity_boost: number; style: number }> = {
  neutral: { stability: 0.55, similarity_boost: 0.75, style: 0.05 },
  romantic: { stability: 0.4, similarity_boost: 0.8, style: 0.35 },
  dramatic: { stability: 0.3, similarity_boost: 0.75, style: 0.55 },
  sensual: { stability: 0.36, similarity_boost: 0.85, style: 0.45 },
  suspense: { stability: 0.42, similarity_boost: 0.8, style: 0.4 },
};

export class TtsError extends Error {
  constructor(
    public status: number,
    public reason: string,
    message: string,
  ) {
    super(message);
  }
}

const headers = () => ({ "xi-api-key": process.env.ELEVENLABS_API_KEY! });
const chosen: Partial<Record<Pov, string>> = {};
const voiceFor = (pov: Pov) =>
  chosen[pov] || process.env[`ELEVENLABS_VOICE_${pov.toUpperCase()}`] || DEFAULT_VOICES[pov];

/** When a voice is not usable on this account, pick ones that are, by their gender label. */
async function pickFromAccount() {
  const res = await fetch(`${API}/v2/voices?page_size=100`, { headers: headers(), signal: AbortSignal.timeout(15_000) });
  if (!res.ok) return false;
  const { voices = [] } = (await res.json()) as { voices?: { voice_id: string; labels?: Record<string, string> }[] };
  if (!voices.length) return false;
  const of = (g: string) => voices.filter((v) => v.labels?.gender === g).map((v) => v.voice_id);
  const [men, women] = [of("male"), of("female")];
  chosen.male = men[0] ?? voices[0].voice_id;
  chosen.female = women[0] ?? voices.at(-1)!.voice_id;
  chosen.narrator =
    men[1] ?? women[1] ?? voices.find((v) => v.voice_id !== chosen.male && v.voice_id !== chosen.female)?.voice_id ?? chosen.male;
  return true;
}

async function request(segment: Segment, context: { previous?: string; next?: string }) {
  return fetch(`${API}/v1/text-to-speech/${encodeURIComponent(voiceFor(segment.pov))}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { ...headers(), "Content-Type": "application/json" },
    body: JSON.stringify({
      text: segment.text,
      model_id: process.env.ELEVENLABS_MODEL || "eleven_v4",
      voice_settings: { ...DELIVERY[segment.mood], use_speaker_boost: true, speed: segment.rate },
      previous_text: context.previous,
      next_text: context.next,
    }),
    signal: AbortSignal.timeout(50_000),
  });
}

async function toError(res: Response) {
  const body = await res.text();
  let reason = "";
  try {
    const { detail } = JSON.parse(body);
    reason = detail?.status ?? detail?.code ?? "";
  } catch {}
  return new TtsError(res.status, String(reason), `ElevenLabs ${res.status} ${reason}: ${body.slice(0, 300)}`);
}

export async function synthesize(segment: Segment, context: { previous?: string; next?: string }) {
  let res = await request(segment, context);
  if (res.status === 429) {
    await new Promise((r) => setTimeout(r, 900));
    res = await request(segment, context);
  }
  if (res.ok) return res.arrayBuffer();
  const error = await toError(res);
  if (/voice/.test(error.reason) && (await pickFromAccount())) {
    const retry = await request(segment, context);
    if (retry.ok) return retry.arrayBuffer();
    throw await toError(retry);
  }
  throw error;
}

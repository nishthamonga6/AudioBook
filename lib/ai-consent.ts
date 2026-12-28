import "server-only";
import { llmProvider } from "./analysis/llm";
import { elevenLabsWorks } from "./tts/elevenlabs";

/** Outside companies that would get book text, by name. Empty when no key works. */
export async function aiCompanies(): Promise<string[]> {
  const provider = llmProvider();
  return [...(provider ? [provider === "gemini" ? "Google Gemini" : "OpenAI"] : []), ...((await elevenLabsWorks()) ? ["ElevenLabs"] : [])];
}
/** Book text leaves VoxBook only after the reader said yes. Never answered means no. */
export const mayUseAi = (user: { aiConsent?: boolean | null } | null | undefined) => user?.aiConsent === true;

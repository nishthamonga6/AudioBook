import "server-only";
import { llmProvider } from "./analysis/llm";
import { hasElevenLabs } from "./tts/elevenlabs";

/** Outside companies that would get book text, by name. Empty when no key is set. */
export function aiCompanies(): string[] {
  const provider = llmProvider();
  return [...(provider ? [provider === "gemini" ? "Google Gemini" : "OpenAI"] : []), ...(hasElevenLabs() ? ["ElevenLabs"] : [])];
}
/** Book text leaves VoxBook only after the reader said yes. Never answered means no. */
export const mayUseAi = (user: { aiConsent?: boolean | null } | null | undefined) => user?.aiConsent === true;

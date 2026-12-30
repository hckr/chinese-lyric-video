import { z } from "zod";

// One AI setting for the whole workbench: translation, transcription and AI
// suggestions all read these values instead of keeping their own selects.
// The setting lives in the browser, separate from any project, so it applies
// to the next song too. What a run actually used is still recorded per
// project (translation draft provenance, timing settings), so opening a saved
// project shows what produced it.
export const translationProviderSchema = z.enum(["Gemini", "Groq"]);
export type TranslationProvider = z.infer<typeof translationProviderSchema>;

// Display name for the translation provider. The stored value and the
// backend contract stay "Gemini" (that is the model family Google serves);
// what the user sees as the provider is Google. Apply this everywhere the
// provider is shown; never render the stored value directly.
export const translationProviderLabels: Record<TranslationProvider, string> = {
  Gemini: "Google",
  Groq: "Groq",
};
export function translationProviderLabel(
  provider: TranslationProvider,
): string {
  return translationProviderLabels[provider];
}

// Short display form of a translation model name for the header chip, where
// only a few characters fit. Drops a leading vendor prefix ("openai/" in
// "openai/gpt-oss-120b"), a trailing "-it" instruction-tuning suffix, and a
// trailing "-aNb" size variant (gemma-4-26b-a4b-it → gemma-4-26b): family
// and size stay recognizable. Display only — the stored model, the menu,
// and run provenance keep the full name.
export function shortTranslationModel(model: string): string {
  return model
    .replace(/^[^/]+\//, "")
    .replace(/-it$/, "")
    .replace(/-a\d+b$/, "");
}
export const transcriptionProviderSchema = z.enum(["local", "groq"]);
export type TranscriptionProvider = z.infer<typeof transcriptionProviderSchema>;
export const localWhisperModelSchema = z.enum([
  "base",
  "small",
  "medium",
  "large-v3-turbo",
]);
export type LocalWhisperModel = z.infer<typeof localWhisperModelSchema>;
export const groqWhisperModelSchema = z.enum([
  "whisper-large-v3-turbo",
  "whisper-large-v3",
]);
export type GroqWhisperModel = z.infer<typeof groqWhisperModelSchema>;

export type TranslationCatalog = Partial<Record<TranslationProvider, string[]>>;

export const aiSettingsSchema = z
  .object({
    translationProvider: translationProviderSchema.default("Gemini"),
    translationModel: z
      .string()
      .trim()
      .min(1)
      .max(150)
      .default("gemma-4-26b-a4b-it"),
    transcriptionProvider: transcriptionProviderSchema.default("local"),
    transcriptionModel: localWhisperModelSchema.default("medium"),
    groqWhisperModel: groqWhisperModelSchema.default("whisper-large-v3-turbo"),
  })
  .strict();
export type AiSettings = z.infer<typeof aiSettingsSchema>;
export const defaultAiSettings = aiSettingsSchema.parse({});

const STORE = "lyric-workbench-ai-settings-v1";

export function loadAiSettings(): { settings: AiSettings; stored: boolean } {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return { settings: defaultAiSettings, stored: false };
    const parsed = aiSettingsSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return { settings: defaultAiSettings, stored: false };
    return { settings: parsed.data, stored: true };
  } catch {
    return { settings: defaultAiSettings, stored: false };
  }
}

export function saveAiSettings(settings: AiSettings) {
  try {
    localStorage.setItem(STORE, JSON.stringify(settings));
  } catch {
    // Browser storage unavailable; the setting still applies for this session.
  }
}

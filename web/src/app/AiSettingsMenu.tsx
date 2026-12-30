import {
  shortTranslationModel,
  translationProviderLabel,
  type AiSettings,
  type GroqWhisperModel,
  type LocalWhisperModel,
  type TranscriptionProvider,
  type TranslationCatalog,
  type TranslationProvider,
} from "./ai-settings";

// The one place AI providers and models are chosen. Every AI feature
// (translation, transcription, suggestions) reads this setting; per-screen
// selects were removed so a choice made here is the choice used everywhere.
export function AiSettingsMenu({
  settings,
  update,
  catalog,
  timingModels,
}: {
  settings: AiSettings;
  update: (patch: Partial<AiSettings>) => void;
  catalog: TranslationCatalog;
  timingModels: string[];
}) {
  const translationProvider = settings.translationProvider;
  const translationModels = catalog[translationProvider] ?? [];
  const groqAvailable = (catalog.Groq?.length ?? 0) > 0;
  const transcriptionProvider = settings.transcriptionProvider;
  // The summary is the compact header chip: it shows the current choice
  // and opens the menu on click. The visible label uses the short model
  // form so provider and model both fit; the title keeps the full choice.
  const chipLabel = `${translationProviderLabel(translationProvider)} · ${settings.translationModel}`;
  const chipText = `${translationProviderLabel(translationProvider)} · ${shortTranslationModel(settings.translationModel)}`;
  return (
    <details className="ai-settings-menu">
      <summary title={`${chipLabel} — AI settings`}>
        <span className="ai-settings-chip">{chipText}</span>
      </summary>
      <div className="provider-menu ai-settings-panel">
        <h2>AI settings</h2>
        <p>
          One choice for every AI feature: translation, transcription and
          suggestions. Runs still record which provider and model they used.
        </p>
        <label>
          Translation provider
          <select
            value={translationProvider}
            onChange={(e) => {
              const provider = e.target.value as TranslationProvider;
              update({
                translationProvider: provider,
                translationModel:
                  catalog[provider]?.[0] ?? settings.translationModel,
              });
            }}
          >
            {(["Gemini", "Groq"] as const).map((name) => (
              <option key={name} value={name} disabled={!catalog[name]?.length}>
                {translationProviderLabel(name)}
                {catalog[name]?.length ? "" : " (not configured)"}
              </option>
            ))}
          </select>
        </label>
        <label>
          Translation model
          <select
            value={settings.translationModel}
            onChange={(e) => update({ translationModel: e.target.value })}
          >
            {[
              ...new Set([settings.translationModel, ...translationModels]),
            ].map((model) => (
              // Explicit value: the option text gains a "(not configured)"
              // suffix when no provider is configured, and that suffix
              // must never become the stored model.
              <option key={model} value={model}>
                {model}
                {translationModels.length ? "" : " (not configured)"}
              </option>
            ))}
          </select>
        </label>
        <label>
          Transcription provider
          <select
            value={transcriptionProvider}
            onChange={(e) =>
              update({
                transcriptionProvider: e.target.value as TranscriptionProvider,
              })
            }
          >
            <option value="local">Local Whisper</option>
            <option value="groq" disabled={!groqAvailable}>
              Groq{groqAvailable ? "" : " (requires GROQ_API_KEY)"}
            </option>
          </select>
        </label>
        {transcriptionProvider === "groq" ? (
          <label>
            Groq Whisper model
            <select
              value={settings.groqWhisperModel}
              onChange={(e) =>
                update({
                  groqWhisperModel: e.target.value as GroqWhisperModel,
                })
              }
            >
              <option value="whisper-large-v3-turbo">Large V3 Turbo</option>
              <option value="whisper-large-v3">Large V3</option>
            </select>
          </label>
        ) : (
          <label>
            Local Whisper model
            <select
              value={settings.transcriptionModel}
              disabled={!timingModels.length}
              onChange={(e) =>
                update({
                  transcriptionModel: e.target.value as LocalWhisperModel,
                })
              }
            >
              {!timingModels.includes(settings.transcriptionModel) && (
                <option value={settings.transcriptionModel}>
                  {settings.transcriptionModel} (not cached)
                </option>
              )}
              {timingModels.map((model) => (
                <option key={model}>{model}</option>
              ))}
            </select>
          </label>
        )}
        {transcriptionProvider === "local" && !timingModels.length && (
          <small>
            No cached local model available. Install its weights before running
            local transcription.
          </small>
        )}
      </div>
    </details>
  );
}

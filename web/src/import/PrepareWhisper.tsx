import { startTranscription, useTranscriptionJob } from "./transcription-job";
import type { AiSettings } from "../app/ai-settings";

// Transcription preparation, explained in plain language. Starting it
// transcribes the attached audio now, with word timestamps, and saves the
// result for this audio — Timing then reuses those timestamps instead of
// transcribing again. The job runs in the background: starting it never
// blocks importing or moving to Translations, and leaving this screen never
// stops it. Its progress also shows in the header.
export function PrepareWhisper({
  file,
  duration,
  jobKey,
  aiSettings,
}: {
  file: File;
  duration: number;
  jobKey: string;
  aiSettings: AiSettings;
}) {
  const job = useTranscriptionJob();
  const provider = aiSettings.transcriptionProvider;
  const model =
    provider === "groq"
      ? aiSettings.groqWhisperModel
      : aiSettings.transcriptionModel;
  const mine = job.key === jobKey;
  const preparing = mine && job.state === "preparing";
  const ready =
    mine &&
    job.state === "ready" &&
    job.provider === provider &&
    job.model === model;
  const status = !mine
    ? ""
    : job.state === "preparing"
      ? "Transcribing audio… This can take a few minutes; you can keep working."
      : job.state === "error"
        ? job.status
        : job.provider === provider && job.model === model
          ? "Word timestamps ready for Timing."
          : `Prepared with ${job.provider === "groq" ? "Groq" : "Local Whisper"} · ${job.model}.`;
  return (
    <div className="prepare-whisper">
      <p>
        <strong>Transcribe now, so Timing doesn’t have to later.</strong> Word
        timestamps are prepared in the background and saved for this audio.
      </p>
      <button
        disabled={preparing || ready}
        onClick={() =>
          startTranscription({
            file,
            key: jobKey,
            durationMs: duration,
            provider,
            model,
          })
        }
      >
        {preparing
          ? "Transcribing…"
          : ready
            ? "Transcription ready"
            : "Prepare transcription"}
      </button>
      <span role="status">{status}</span>
      <small>
        {provider === "groq" ? "Groq · " + model : "Local Whisper · " + model} —
        change in AI settings.
      </small>
    </div>
  );
}

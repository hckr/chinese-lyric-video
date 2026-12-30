import { useSyncExternalStore } from "react";
import { timingWav } from "../timing/timing-audio";

// Transcription preparation as a background job, not a screen's task. The
// fetch lives in module scope, so leaving Import — or creating the project
// while it runs — never aborts it. Any screen can subscribe to the same job
// and show its progress; the header does. A job belongs to one audio file
// (its key) and one provider/model pair: the transcript cache on the server
// is keyed by audio hash, provider, model and language, so only that exact
// combination can reuse the prepared timestamps.
export type TranscriptionProvider = "local" | "groq";
export type TranscriptionJobState = "idle" | "preparing" | "ready" | "error";
export type TranscriptionJob = {
  state: TranscriptionJobState;
  key: string;
  fileName: string;
  fileIdentity: string;
  provider: TranscriptionProvider;
  model: string;
  status: string;
};

const idleJob: TranscriptionJob = {
  state: "idle",
  key: "",
  fileName: "",
  fileIdentity: "",
  provider: "local",
  model: "medium",
  status: "",
};

let job: TranscriptionJob = idleJob;
let controller: AbortController | null = null;
const listeners = new Set<() => void>();

// The last start input, so a failed job can be retried from anywhere —
// including the header, which never held the audio file. Cleared when the
// audio is gone, so a retry can never resurrect a removed file.
let lastInput: {
  file: File;
  key: string;
  durationMs: number;
  provider: TranscriptionProvider;
  model: string;
} | null = null;

// Short plain-language form of a failed job for the header, where only a
// few words fit and the full backend message would truncate mid-word. The
// raw message stays as the job status — shown in full in Import, and as the
// header's title — for anyone who needs the detail.
export function transcriptionErrorSummary(raw: string): string {
  if (/not cached/i.test(raw)) return "Transcription failed — model not cached";
  if (/timed? ?out/i.test(raw)) return "Transcription failed — timed out";
  if (/decode|unreadable|invalid (audio|media)|unsupported/i.test(raw))
    return "Transcription failed — audio could not be read";
  if (/network|fetch|connection|unreachable|econnrefused|enotfound/i.test(raw))
    return "Transcription failed — server unreachable";
  return "Transcription failed — try again";
}

function emit() {
  for (const listener of listeners) listener();
}

export function subscribeTranscriptionJob(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function getTranscriptionJob() {
  return job;
}

export function useTranscriptionJob() {
  return useSyncExternalStore(subscribeTranscriptionJob, getTranscriptionJob);
}

export function fileIdentity(file: File) {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

export function startTranscription(input: {
  file: File;
  key: string;
  durationMs: number;
  provider: TranscriptionProvider;
  model: string;
}) {
  if (
    job.key === input.key &&
    job.provider === input.provider &&
    job.model === input.model &&
    (job.state === "preparing" || job.state === "ready")
  )
    return;
  lastInput = input;
  controller?.abort();
  const next = new AbortController();
  controller = next;
  job = {
    state: "preparing",
    key: input.key,
    fileName: input.file.name,
    fileIdentity: fileIdentity(input.file),
    provider: input.provider,
    model: input.model,
    status: "Transcribing audio…",
  };
  emit();
  void (async () => {
    try {
      const send = async (media: Blob) => {
        const response = await fetch("/api/automatic-timing", {
          method: "POST",
          signal: next.signal,
          body: new Blob([
            JSON.stringify({
              prepareOnly: true,
              durationMs: input.durationMs,
              model: input.model,
              provider: input.provider,
              language: "zh",
            }) + "\n",
            media,
          ]),
        });
        const packets = (await response.text())
          .trim()
          .split("\n")
          .map((s) => JSON.parse(s));
        // The server appends a generic failure packet after the worker's
        // own error; the first error carries the specific reason, like the
        // Timing run's streaming reader already prefers.
        return packets.find((p) => p?.error) ?? packets.at(-1);
      };
      let last = await send(input.file);
      if (last?.code === "media-decode")
        last = await send(await timingWav(input.file, next.signal));
      if (!last?.prepared) throw Error(last?.error ?? "Preparation failed.");
      if (controller !== next) return;
      job = { ...job, state: "ready", status: "Word timestamps ready." };
      emit();
    } catch (e) {
      if (next.signal.aborted || controller !== next) return;
      job = {
        ...job,
        state: "error",
        status: e instanceof Error ? e.message : "Preparation failed.",
      };
      emit();
    }
  })();
}

// Re-run the last failed preparation with the same audio and settings.
// A no-op unless the job is in its error state; the start guard above
// already refuses a second run while one is preparing or ready.
export function retryTranscription() {
  if (job.state !== "error" || !lastInput) return;
  startTranscription(lastInput);
}

// The audio is gone (removed or replaced), so its preparation has no
// consumer any more. This is the only place a job is cancelled: changing
// views never cancels one.
export function cancelTranscriptionJob(key: string) {
  if (!key || job.key !== key) return;
  controller?.abort();
  controller = null;
  lastInput = null;
  job = idleJob;
  emit();
}

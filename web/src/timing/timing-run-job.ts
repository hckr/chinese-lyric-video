import { useSyncExternalStore } from "react";
import { timingWav } from "./timing-audio.ts";
import {
  audioIdentitySchema,
  timingSettingsSchema,
  type Project,
} from "../domain.ts";
import type { z } from "zod";
import type { GenerationPolicy } from "./automatic-timing.ts";
import {
  fileIdentity,
  type TranscriptionProvider,
} from "../import/transcription-job";
import type { parseWhisperTranscript } from "./automatic-timing.ts";

// A timing run as a background job, not a screen's task — the same pattern
// as the transcription job. The fetch lives in module scope, so leaving
// Import, or creating the project while a comparison run is in flight,
// never aborts it. Any mounted AutomaticTiming can subscribe to the same
// job and show its progress; when it finishes, the result is applied to
// the project that matches the run (same occurrences, same audio file) —
// which is the created project when the run started in the comparison
// dialog. A job belongs to its start input: provider, model, policy and
// transcript are fixed when it starts, and starting a new run aborts the
// previous one. Only removing the audio, cancelling, or consuming a
// result clears it; changing views never does.
export type TimingRunJobState = "idle" | "running" | "done" | "error";

export type TimingRunInput = {
  /** Project snapshot the run was computed from; used to match a later
   * mount to this run and to apply the result. */
  project: Project;
  /** Project as sent to the server (edition hints stripped unless they
   * apply to this audio). */
  requestProject: Project;
  file: File;
  durationMs: number;
  model: string;
  provider: TranscriptionProvider;
  language: string;
  transcript?: ReturnType<typeof parseWhisperTranscript>;
  identityOnly: boolean;
  englishRetry: boolean;
  refine: boolean;
  policy: GenerationPolicy;
  timingSettings: z.infer<typeof timingSettingsSchema>;
  expectedAudioSha256?: string;
};

export type TimingRunJob = {
  id: string;
  state: TimingRunJobState;
  input: TimingRunInput | null;
  status: string;
  percent?: number;
  etaSeconds?: number;
  /** Raw server result (generation output) for the consumer to apply. */
  result?: unknown;
  audioIdentity?: z.infer<typeof audioIdentitySchema>;
  error?: string;
};

const idleJob: TimingRunJob = {
  id: "",
  state: "idle",
  input: null,
  status: "",
};

let job: TimingRunJob = idleJob;
let controller: AbortController | null = null;
const listeners = new Set<() => void>();
let convertedAudio: { file: File; wav: Blob } | undefined;

function emit() {
  for (const listener of listeners) listener();
}

export function subscribeTimingRun(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function getTimingRun() {
  return job;
}

export function useTimingRun() {
  return useSyncExternalStore(subscribeTimingRun, getTimingRun);
}

/** A run belongs to the project it was computed from: same occurrences
 * and the same audio file. The created project keeps the comparison
 * draft's occurrence ids, so a comparison run matches it. */
export function timingRunMatches(
  run: TimingRunJob,
  project: Project,
  file: File | null,
) {
  if (!run.input || !file) return false;
  if (fileIdentity(run.input.file) !== fileIdentity(file)) return false;
  const wanted = new Set(run.input.project.occurrences.map((o) => o.id));
  return (
    project.occurrences.length === wanted.size &&
    project.occurrences.every((o) => wanted.has(o.id))
  );
}

export function startTimingRun(input: TimingRunInput) {
  controller?.abort();
  const next = new AbortController();
  controller = next;
  const id = crypto.randomUUID();
  job = {
    id,
    state: "running",
    input,
    status: input.identityOnly
      ? "Checking normalized audio…"
      : "Uploading audio…",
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
              project: input.requestProject,
              durationMs: input.durationMs,
              model: input.model,
              provider: input.provider,
              language: input.language,
              englishRetry: input.englishRetry,
              expectedAudioSha256: input.englishRetry
                ? input.expectedAudioSha256
                : undefined,
              transcript:
                input.identityOnly || input.englishRetry
                  ? undefined
                  : input.transcript,
              identityOnly: input.identityOnly,
              ids: input.project.occurrences.map((o) => o.id),
              startMs: 0,
              endMs: input.durationMs,
            }) + "\n",
            media,
          ]),
        });
        if (!response.body) throw Error("Timing service unavailable.");
        const reader = response.body.getReader(),
          decoder = new TextDecoder();
        let buffer = "",
          result: unknown,
          hash: TimingRunJob["audioIdentity"],
          failure: Error | undefined;
        const consume = (line: string) => {
          if (!line.trim()) return;
          const message = JSON.parse(line);
          if (message.error)
            failure ??= Object.assign(Error(message.error), {
              code: message.code,
            });
          if (message.progress && controller === next)
            job = { ...job, status: message.progress };
          if (
            Number.isFinite(message.transcriptionPercent) &&
            controller === next
          )
            job = { ...job, percent: message.transcriptionPercent };
          if (Number.isFinite(message.etaSeconds) && controller === next)
            job = { ...job, etaSeconds: message.etaSeconds };
          if (controller === next) emit();
          if (message.audioIdentity)
            hash = audioIdentitySchema.parse(message.audioIdentity);
          if (message.result) result = message.result;
        };
        try {
          while (true) {
            const chunk = await reader.read();
            next.signal.throwIfAborted();
            if (chunk.done) break;
            buffer += decoder.decode(chunk.value, { stream: true });
            let newline: number;
            while ((newline = buffer.indexOf("\n")) >= 0) {
              consume(buffer.slice(0, newline));
              buffer = buffer.slice(newline + 1);
            }
          }
          consume(buffer);
          if (failure) throw failure;
          return { result, hash };
        } finally {
          await reader.cancel().catch(() => {});
        }
      };
      const audio = input.file;
      const cached =
        convertedAudio?.file === audio ? convertedAudio.wav : undefined;
      let packet: Awaited<ReturnType<typeof send>>;
      try {
        packet = await send(cached ?? audio);
      } catch (error) {
        if (
          cached ||
          !(error instanceof Error) ||
          !("code" in error) ||
          error.code !== "media-decode"
        )
          throw error;
        next.signal.throwIfAborted();
        if (controller === next)
          job = { ...job, status: "Decoding audio in the browser…" };
        emit();
        let wav: Blob;
        try {
          wav = await timingWav(audio, next.signal);
        } catch {
          next.signal.throwIfAborted();
          throw Error(
            "Neither the timing worker nor this browser could decode the linked audio.",
          );
        }
        convertedAudio = { file: audio, wav };
        packet = await send(wav);
      }
      if (controller !== next) return;
      job = {
        ...job,
        state: "done",
        status: "",
        result: packet.result,
        audioIdentity: packet.hash,
      };
      emit();
    } catch (e) {
      if (next.signal.aborted || controller !== next) return;
      job = {
        ...job,
        state: "error",
        status: "",
        error: e instanceof Error ? e.message : "Timing failed.",
      };
      emit();
    }
  })();
}

/** Cancel the in-flight run from anywhere; the project is retained. */
export function cancelTimingRun() {
  controller?.abort();
  controller = null;
  job = idleJob;
  emit();
}

/** A result has been consumed (applied to its project); drop it so a
 * later mount does not apply it twice. */
export function clearTimingRun() {
  if (job.state === "done" || job.state === "error") {
    job = idleJob;
    emit();
  }
}

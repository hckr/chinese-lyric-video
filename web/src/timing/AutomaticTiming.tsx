import { refineImported } from "./import-refinement";
import { recordingFingerprint } from "../import/song-source";
import {
  cancelTimingRun,
  clearTimingRun,
  startTimingRun,
  timingRunMatches,
  useTimingRun,
  type TimingRunJob,
} from "./timing-run-job";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
  type ReactNode,
} from "react";
import { defaultTimingSettings, type Project } from "../domain.ts";
import {
  addDetectedCandidate,
  needsImportSplit,
  applyGeneration,
  applyEnglishRetry,
  englishRetryIds,
  formatTimingEta,
  parseWhisperTranscript,
  type GenerationPolicy,
} from "./automatic-timing.ts";
import { draftDetectedWords } from "../import/raw-import";
import { TimingConfirmDialog } from "./TimingConfirmDialog";
import { formatTime, timingStatus } from "./timing.ts";
import type { AiSettings } from "../app/ai-settings";

export type VerifiedSplitAudio = {
  file: File;
  runId: string;
  duration: number;
};

export function AutomaticTiming({
  project,
  aiSettings,
  file,
  duration,
  selectedId,
  onViewLyric,
  expanded,
  onCollapse,
  revealTiming,
  onChange,
  onListen,
  onIdentityReady,
  onSplitAudioReady,
  report,
  comparison = false,
  comparisonResults,
  selectedCandidate,
  onComparisonStart,
}: {
  comparison?: boolean;
  comparisonResults?: ReactNode;
  selectedCandidate?: string;
  onComparisonStart?: () => void;
  report?: (s: string) => void;
  project: Project;
  aiSettings: AiSettings;
  file: File | null;
  duration?: number;
  selectedId?: string;
  expanded: boolean;
  onCollapse: () => void;
  revealTiming: RefObject<HTMLButtonElement | null>;
  onViewLyric: (id: string) => void;
  onChange: (p: Project, id: string, preserveOrder?: boolean) => void;
  onListen: (bounds: { startMs: number; endMs: number }) => void;
  onSplitAudioReady?: (audio: VerifiedSplitAudio | undefined) => void;
  onIdentityReady: (ready: boolean) => void;
}) {
  const settings = project.timingSettings ?? defaultTimingSettings;
  // Provider and model come from the one global AI setting. The project
  // still records what a run used (see usedTimingSettings, applied with the
  // run's results), so a saved project shows what produced its timings.
  const groq = aiSettings.transcriptionProvider === "groq";
  const model = groq
    ? aiSettings.groqWhisperModel
    : aiSettings.transcriptionModel;
  const usedTimingSettings = {
    ...settings,
    provider: aiSettings.transcriptionProvider,
    ...(groq
      ? { groqModel: aiSettings.groqWhisperModel }
      : { model: aiSettings.transcriptionModel }),
  };
  const [models, setModels] = useState<string[]>([]);
  const [policy, setPolicy] = useState<GenerationPolicy>("preserve-reviewed");
  const [localTranscript, setTranscript] =
    useState<ReturnType<typeof parseWhisperTranscript>>();
  const transcript = groq ? undefined : localTranscript;
  const [transcriptName, setTranscriptName] = useState("");
  const [readingTranscript, setReadingTranscript] = useState(false);
  const [confirm, setConfirm] = useState<{
    kind: "replace" | "reuse" | "regenerate";
    trigger: HTMLButtonElement;
  }>();
  const [added, setAdded] = useState<{ id: string; text: string }>();
  const candidateList = useRef<HTMLUListElement>(null);
  const viewAdded = useRef<HTMLButtonElement>(null);
  const nextCandidateFocus = useRef<string | null | undefined>(undefined);

  const focusRerun = useRef(false);
  const [transcriptError, setTranscriptError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [percent, setPercent] = useState<number>();
  useEffect(() => {
    report?.(
      busy
        ? percent === undefined
          ? "Working…"
          : percent + "%"
        : failed
          ? "!"
          : "",
    );
    return () => report?.("");
  }, [busy, percent, report, failed]);
  const [deadline, setDeadline] = useState<number>();
  const [now, setNow] = useState(0);
  const [identity, setIdentity] = useState<{
    sha256: string;
    encoding: "mono-f32le-16000";
  }>();
  const [reuse, setReuse] = useState(false);
  // The timing run is a module-level job (see timing-run-job.ts): the
  // fetch survives this component unmounting, so creating the project
  // mid-run never aborts it. This subscription mirrors its progress and
  // applies its result to the matching project below.
  const timingJob = useTimingRun();
  const handledJob = useRef("");
  const live = useRef({ project, file, selectedId, onChange });
  live.current = { project, file, selectedId, onChange };
  const pendingCandidates = useRef(new Set<string>());
  const [preparingCandidate, setPreparingCandidate] = useState<string>();
  const preparing = useRef(false);
  useEffect(() => {
    pendingCandidates.current.clear();
  }, [project]);
  useLayoutEffect(() => {
    const id = nextCandidateFocus.current;
    if (id === undefined) return;
    nextCandidateFocus.current = undefined;
    const target = [
      ...(candidateList.current?.querySelectorAll<HTMLButtonElement>(
        "button[data-add-candidate]",
      ) ?? []),
    ].find((button) => button.dataset.addCandidate === id && !button.disabled);
    const focus =
      target ??
      viewAdded.current ??
      candidateList.current?.closest("details")?.querySelector("summary") ??
      revealTiming.current;
    focus?.focus({ preventScroll: true });
    const list = candidateList.current;
    if (target && list) {
      const button = target.getBoundingClientRect(),
        bounds = list.getBoundingClientRect();
      if (button.top < bounds.top) list.scrollTop += button.top - bounds.top;
      else if (button.bottom > bounds.bottom)
        list.scrollTop += button.bottom - bounds.bottom;
    }
  }, [project, revealTiming]);
  useLayoutEffect(() => {
    if (!focusRerun.current || !project.timingRun || expanded) return;
    focusRerun.current = false;
    revealTiming.current?.focus({ preventScroll: true });
  }, [project.timingRun, expanded, revealTiming]);
  const [groqAvailable, setGroqAvailable] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/translation/providers", { signal: controller.signal })
      .then((r) => r.json())
      .then((data) => setGroqAvailable(Array.isArray(data.Groq)))
      .catch(() => {});
    return () => controller.abort();
  }, []);
  const previous = useRef(file);
  const input = useRef<HTMLInputElement>(null);
  const transcriptVersion = useRef(0);
  const runIdentity = project.timingRun?.audioIdentity;
  const match =
    !!identity && !!runIdentity && identity.sha256 === runIdentity.sha256;
  const ready = !!file && previous.current === file && (match || reuse);
  useEffect(() => {
    onIdentityReady(ready);
  }, [ready, onIdentityReady]);
  const splitRunId = project.timingRun?.id;
  useEffect(() => {
    onSplitAudioReady?.(
      ready && file && duration && splitRunId
        ? { file, runId: splitRunId, duration }
        : undefined,
    );
  }, [ready, file, duration, splitRunId, onSplitAudioReady]);
  useEffect(() => {
    void fetch("/api/timing-models")
      .then((r) => r.json())
      .then((v) => setModels(Array.isArray(v.models) ? v.models : []))
      .catch(() => setModels([]));
  }, []);
  useEffect(() => {
    setIdentity(undefined);
    setReuse(false);
    if (previous.current) {
      transcriptVersion.current++;
      setTranscript(undefined);
      setTranscriptName("");
      setReadingTranscript(false);
      setTranscriptError("");
      if (input.current) input.current.value = "";
    }
    previous.current = file;
  }, [file]);
  useEffect(() => {
    if (!busy || deadline === undefined) return;
    const timer = window.setInterval(() => setNow(performance.now()), 1000);
    return () => clearInterval(timer);
  }, [busy, deadline]);
  const run = async (
    identityOnly = false,
    englishRetry = false,
    refine = false,
  ) => {
    if (!file || !duration || busy) return;
    if (!identityOnly && !englishRetry) onComparisonStart?.();
    setFailed(false);
    setStatus(identityOnly ? "Checking normalized audio…" : "Uploading audio…");
    setPercent(undefined);
    setDeadline(undefined);
    try {
      const edition = project.editionTiming;
      const useEditionHints =
        edition &&
        project.lyricsSource?.id === edition.editionId &&
        project.recordingSource?.fingerprint === edition.fingerprint &&
        (await recordingFingerprint(file)) === edition.fingerprint;
      if (refine && (!useEditionHints || transcript))
        throw Error(
          "Refinement requires the imported recording and its own Whisper transcript. Clear any external transcript.",
        );
      startTimingRun({
        project,
        requestProject: useEditionHints
          ? project
          : { ...project, editionTiming: undefined },
        file,
        durationMs: duration,
        model,
        provider: aiSettings.transcriptionProvider,
        language: settings.language ?? "zh",
        transcript,
        identityOnly,
        englishRetry,
        refine,
        policy,
        timingSettings: usedTimingSettings,
        expectedAudioSha256: project.timingRun?.audioIdentity?.sha256,
      });
    } catch (e) {
      setFailed(true);
      setStatus(e instanceof Error ? e.message : String(e));
    }
  };
  // Apply a finished run to the project it was computed from. The run
  // may have started in the comparison dialog and finished after the
  // project was created: the match is by occurrences and audio file, so
  // the result lands on the created project, where the user is.
  function applyTimingRunResult(run: TimingRunJob) {
    const input = run.input!;
    if (run.audioIdentity) setIdentity(run.audioIdentity);
    const effectiveDuration = duration ?? input.durationMs;
    if (input.identityOnly) {
      if (!run.audioIdentity) {
        setFailed(true);
        setStatus("Audio identity could not be checked.");
      } else setStatus("");
      clearTimingRun();
      return;
    }
    const current = live.current.project;
    try {
      if (input.refine) {
        const improved = refineImported(current, run.result, effectiveDuration);
        if (improved.count)
          live.current.onChange(
            { ...improved.project, timingSettings: input.timingSettings },
            selectedId ?? current.occurrences[0]?.id ?? "",
            true,
          );
        setStatus(
          improved.count
            ? improved.count +
                " stronger imported boundaries applied. Review them in Timing."
            : "No stronger matches found.",
        );
      } else if (input.englishRetry) {
        if (!run.result) throw Error("English retry ended without results.");
        const previousIdentity = current.timingRun?.audioIdentity;
        if (
          previousIdentity &&
          previousIdentity.sha256 !== run.audioIdentity?.sha256
        )
          throw Error("The linked audio differs from the original timing run.");
        const before = englishRetryIds(current);
        const next = applyEnglishRetry(
          current,
          run.result,
          effectiveDuration,
          input.provider,
          input.model,
        );
        const remaining = englishRetryIds(next);
        const first = before.find((id) => !remaining.includes(id));
        if (next !== current)
          live.current.onChange(next, first ?? selectedId ?? before[0], true);
        const estimates = next.occurrences.filter(
          (o) => remaining.includes(o.id) && o.weakTiming,
        ).length;
        setStatus(
          `English retry timed ${before.length - remaining.length} lyrics. ${remaining.length} remain untimed${estimates ? `, including ${estimates} with estimates` : ""}.`,
        );
      } else {
        if (!run.result)
          throw Error("Timing ended without results; project retained.");
        const next = applyGeneration(
          current,
          run.result,
          effectiveDuration,
          input.policy,
          {
            id: crypto.randomUUID(),
            model: input.transcript ? "imported transcript" : input.model,
            provider: input.transcript ? undefined : input.provider,
            transcriptProvenance: input.transcript
              ? "external-unverified"
              : "generated",
            audioIdentity: run.audioIdentity,
          },
        );
        focusRerun.current = true;
        setPolicy("preserve-reviewed");
        onCollapse();
        setAdded(undefined);
        const generated = next.occurrences.find(
          (o) =>
            o.automaticTiming?.runId === next.timingRun?.id &&
            o.timingReview !== "reviewed",
        );
        live.current.onChange(
          { ...next, timingSettings: input.timingSettings },
          generated?.id ?? selectedId ?? next.occurrences[0]?.id ?? "",
          true,
        );
        setStatus("Timings generated.");
      }
    } catch (e) {
      setFailed(true);
      setStatus(e instanceof Error ? e.message : String(e));
    } finally {
      clearTimingRun();
    }
  }
  useEffect(() => {
    const matches = timingRunMatches(timingJob, project, file);
    setBusy(timingJob.state === "running" && matches);
    if (!matches) return;
    if (timingJob.state === "running") {
      setStatus(timingJob.status);
      setPercent(timingJob.percent);
      setDeadline(
        timingJob.etaSeconds === undefined
          ? undefined
          : performance.now() + timingJob.etaSeconds * 1000,
      );
      return;
    }
    const key = timingJob.id + ":" + timingJob.state;
    if (handledJob.current === key) return;
    handledJob.current = key;
    if (timingJob.state === "done") applyTimingRunResult(timingJob);
    else if (timingJob.state === "error") {
      setFailed(true);
      setStatus(timingJob.error ?? "Timing failed.");
      clearTimingRun();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timingJob, project, file]);
  const clearTranscript = () => {
    transcriptVersion.current++;
    setTranscript(undefined);
    setTranscriptName("");
    setReadingTranscript(false);
    setTranscriptError("");
    if (input.current) input.current.value = "";
  };
  const counts = { Reviewed: 0, "Needs review": 0, Untimed: 0 };
  project.occurrences.forEach((o) => counts[timingStatus(o, duration)]++);
  const candidates =
    project.timingRun?.candidates.filter((c) => !needsImportSplit(c)) ?? [];
  const lastAdded =
    added && project.occurrences.some((o) => o.id === added.id)
      ? added
      : undefined;
  const unavailable = busy || !file || !duration || !project.occurrences.length;
  const modelUnavailable = groq
    ? !groqAvailable
    : !models.includes(aiSettings.transcriptionModel);
  const disabled =
    unavailable ||
    (!groq && (readingTranscript || !!transcriptError)) ||
    (!transcript && modelUnavailable);
  const dismissCandidates = (id?: string) => {
    const run = project.timingRun;
    if (!run) return;
    nextCandidateFocus.current = id
      ? (candidates.find((candidate, index) => candidates[index - 1]?.id === id)
          ?.id ?? null)
      : null;
    setAdded(undefined);
    onChange(
      {
        ...project,
        timingRun: {
          ...run,
          candidates: id
            ? run.candidates.filter((candidate) => candidate.id !== id)
            : run.candidates.filter(needsImportSplit),
        },
      },
      selectedId ?? project.occurrences[0]?.id ?? "",
      true,
    );
  };
  return (
    <section
      className="automatic-timing"
      aria-label="Automatic timing"
      hidden={
        !comparison &&
        !!project.timingRun &&
        !expanded &&
        !candidates.length &&
        !lastAdded
      }
    >
      <div
        id="automatic-timing-content"
        hidden={!!project.timingRun && !expanded}
      >
        <div className="automatic-timing-header">
          <div>
            <h2>
              {comparison ? "Transcription settings" : "Automatic timing"}
            </h2>
            <p className="muted">
              {counts.Reviewed} reviewed · {counts["Needs review"]} need review
              · {counts.Untimed} untimed
            </p>
          </div>
        </div>
        <div id="automatic-timing-setup">
          <div className="timing-controls automatic-timing-setup">
            <span className="timing-provider-note">
              {groq ? "Groq · " + model : "Local Whisper · " + model}{" "}
              <small>(change in AI settings)</small>
            </span>
            {!transcript && (
              <label>
                Transcription language
                <select
                  value={settings.language ?? "zh"}
                  disabled={busy}
                  onChange={(e) =>
                    onChange(
                      {
                        ...project,
                        timingSettings: {
                          ...settings,
                          language: e.target.value === "auto" ? "auto" : "zh",
                        },
                      },
                      selectedId ?? project.occurrences[0]?.id ?? "",
                      true,
                    )
                  }
                >
                  <option value="zh">Mandarin</option>
                  <option value="auto">Auto-detect</option>
                </select>
              </label>
            )}
            {(!project.editionTiming || comparison) &&
              (project.timingRun ||
                project.occurrences.some(
                  (o) => o.startMs !== null || o.endMs !== null,
                )) && (
                <label>
                  Regeneration
                  <select
                    value={policy}
                    disabled={busy}
                    onChange={(e) =>
                      setPolicy(e.target.value as GenerationPolicy)
                    }
                  >
                    <option value="preserve-reviewed">
                      Preserve reviewed timings
                    </option>
                    <option value="replace-all">
                      Replace all regular timings…
                    </option>
                  </select>
                </label>
              )}
            <button
              className="primary"
              disabled={disabled}
              onClick={(e) => {
                if (project.editionTiming && !comparison) {
                  void run(false, false, true);
                  return;
                }
                if (policy === "replace-all")
                  setConfirm({ kind: "replace", trigger: e.currentTarget });
                else if (project.timingRun?.candidates.length)
                  setConfirm({ kind: "regenerate", trigger: e.currentTarget });
                else void run();
              }}
            >
              {comparison ? "Transcribe and compare" : "Generate timings"}
            </button>
            {project.editionTiming && !comparison && (
              <p className="muted">
                Keeps existing boundaries and only adds missing ones.
              </p>
            )}
          </div>
          {groq && (
            <p className="muted">
              Generating timings sends the linked audio to Groq.
            </p>
          )}
          {!groq && (
            <details className="timing-advanced">
              <summary>
                Advanced
                {transcriptError
                  ? " · Transcript needs attention"
                  : transcriptName
                    ? " · Transcript selected"
                    : ""}
              </summary>
              <div className="timing-controls">
                <label>
                  Optional Whisper transcript
                  <input
                    ref={input}
                    type="file"
                    accept=".json"
                    disabled={busy}
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) {
                        clearTranscript();
                        return;
                      }
                      const version = ++transcriptVersion.current;
                      setTranscriptName(f.name);
                      setReadingTranscript(true);
                      setTranscript(undefined);
                      setTranscriptError("");
                      try {
                        if (f.size > 4_000_000)
                          throw Error(
                            "Choose a transcript under 4 MB, or clear the transcript.",
                          );
                        const value = parseWhisperTranscript(await f.text());
                        if (version === transcriptVersion.current)
                          setTranscript(value);
                      } catch (error) {
                        if (version === transcriptVersion.current)
                          setTranscriptError(
                            error instanceof Error
                              ? error.message
                              : String(error),
                          );
                      } finally {
                        if (version === transcriptVersion.current)
                          setReadingTranscript(false);
                      }
                    }}
                  />
                </label>
                {transcriptName && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      input.current?.focus();
                      clearTranscript();
                    }}
                  >
                    Clear transcript
                  </button>
                )}
              </div>
              <p className="muted">
                Use a Whisper JSON with word timestamps from this recording.
              </p>
            </details>
          )}
        </div>
      </div>
      <div className="automatic-timing-feedback">
        {!comparison &&
          project.timingRun &&
          englishRetryIds(project).length > 0 && (
            <button
              disabled={unavailable || modelUnavailable}
              onClick={() => void run(false, true)}
            >
              Retry untimed lyrics in English
            </button>
          )}
        {busy && (
          <button
            onClick={() => {
              cancelTimingRun();
              setBusy(false);
              setStatus("Cancelled; project retained.");
            }}
          >
            Cancel timing
          </button>
        )}
        {busy && (
          <progress
            aria-label="Transcription progress"
            max={100}
            value={percent}
          />
        )}
        {busy && deadline !== undefined && (
          <span aria-label="Estimated time remaining">
            {formatTimingEta(deadline, now)}
          </span>
        )}
        <p
          role="status"
          className={!groq && transcriptError ? "timing-notice" : "muted"}
        >
          {(!groq && transcriptError) || status}{" "}
          {failed && (
            <button onClick={() => setFailed(false)}>
              Dismiss notification
            </button>
          )}
        </p>
      </div>
      {file &&
        duration &&
        project.timingRun &&
        ((!match && !reuse) ||
          project.timingRun.transcriptProvenance === "external-unverified") && (
          <div className="timing-audio-identity">
            <p className="muted">
              {!match &&
                !reuse &&
                (identity
                  ? "Linked audio differs from the generation recording. "
                  : "Linked audio unchecked. ")}
              {project.timingRun.transcriptProvenance ===
                "external-unverified" &&
                "Imported transcript provenance is unverified."}
            </p>
            {!match && !reuse && (
              <div className="timing-controls">
                <button
                  disabled={busy || !file || !duration}
                  onClick={() => void run(true)}
                >
                  Check linked audio
                </button>
                <button
                  disabled={!file || busy}
                  onClick={(e) =>
                    setConfirm({ kind: "reuse", trigger: e.currentTarget })
                  }
                >
                  Reuse with this audio…
                </button>
              </div>
            )}
          </div>
        )}
      {lastAdded && (
        <div className="timing-candidate-added">
          <p role="status">
            Added <strong>{lastAdded.text}</strong> to lyrics.
          </p>
          <button
            ref={viewAdded}
            onClick={() => {
              const disclosure = candidateList.current?.closest("details");
              if (disclosure) disclosure.open = false;
              onViewLyric(lastAdded.id);
              setAdded(undefined);
            }}
          >
            View lyric
          </button>
        </div>
      )}
      {candidates.length > 0 && (
        <details className="timing-candidates" open={comparison || undefined}>
          <summary>
            Detected from audio · {candidates.length}{" "}
            {candidates.length === 1 ? "passage" : "passages"} available
          </summary>
          <button
            disabled={busy || !!preparingCandidate}
            onClick={() => dismissCandidates()}
          >
            Clear detected passages
          </button>
          <ul
            ref={candidateList}
            className="timing-candidate-list"
            tabIndex={0}
            aria-label="Detected passages, scroll for more"
          >
            {candidates.map((c, index) => (
              <li
                key={c.id}
                data-candidate={c.id}
                data-selected={selectedCandidate === c.id}
              >
                <strong>
                  {c.text}
                  {comparison && (
                    <small>
                      {" "}
                      ·{" "}
                      {(() => {
                        const after = project.occurrences.find(
                          (o) => o.startMs !== null && o.startMs > c.startMs,
                        );
                        return after
                          ? "Before " +
                              project.phrases.find(
                                (p) => p.id === after.phraseId,
                              )?.lyricKey
                          : "At end of song";
                      })()}
                    </small>
                  )}
                </strong>
                <span className="timing-candidate-range">
                  {formatTime(c.startMs)}–{formatTime(c.endMs)}
                </span>
                <div className="timing-candidate-actions">
                  <button disabled={!ready || busy} onClick={() => onListen(c)}>
                    Listen
                  </button>
                  <button
                    data-add-candidate={c.id}
                    disabled={
                      !ready || busy || preparingCandidate !== undefined
                    }
                    onClick={async () => {
                      if (
                        preparing.current ||
                        pendingCandidates.current.has(c.id)
                      )
                        return;
                      try {
                        const current = live.current.project;
                        const audio = live.current.file;
                        let words;
                        if (
                          !c.words &&
                          !current.phrases.some(
                            (phrase) => phrase.lyricKey === c.text,
                          )
                        ) {
                          preparing.current = true;
                          setPreparingCandidate(c.id);
                          words = await draftDetectedWords(c.text);
                          if (
                            live.current.project !== current ||
                            live.current.file !== audio
                          )
                            throw Error(
                              "The project or audio changed. Add the passage again when ready.",
                            );
                        }
                        const next = addDetectedCandidate(
                          current,
                          c.id,
                          duration,
                          words,
                        );
                        if (next === current) return;
                        if (!comparison) pendingCandidates.current.add(c.id);
                        nextCandidateFocus.current =
                          candidates[index + 1]?.id ?? null;
                        if (!comparison) setAdded({ id: c.id, text: c.text });
                        onChange(
                          next,
                          live.current.selectedId ??
                            current.occurrences[0]?.id ??
                            c.id,
                          true,
                        );
                      } catch (error) {
                        setStatus(
                          error instanceof Error
                            ? error.message
                            : String(error),
                        );
                      } finally {
                        preparing.current = false;
                        setPreparingCandidate(undefined);
                      }
                    }}
                  >
                    {preparingCandidate === c.id
                      ? "Preparing…"
                      : comparison
                        ? "Review insertion"
                        : "Add lyric"}
                  </button>
                  <button
                    aria-label={`Dismiss passage: ${c.text}`}
                    disabled={busy || !!preparingCandidate}
                    onClick={() => dismissCandidates(c.id)}
                  >
                    Dismiss
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
      {comparisonResults}
      {confirm && (
        <TimingConfirmDialog
          title={
            confirm.kind === "replace"
              ? "Replace current timings?"
              : confirm.kind === "regenerate"
                ? "Replace pending detected passages?"
                : "Reuse with this audio?"
          }
          action={
            confirm.kind === "replace"
              ? "Replace and regenerate"
              : confirm.kind === "regenerate"
                ? "Regenerate and replace passages"
                : "Reuse timings"
          }
          trigger={confirm.trigger}
          onCancel={() => setConfirm(undefined)}
          onConfirm={() => {
            setConfirm(undefined);
            if (confirm.kind !== "reuse" && !disabled) void run();
            if (confirm.kind === "reuse" && file && !busy) {
              setReuse(true);
              setStatus(
                "Reuse approved. Listen to estimates and passages against this recording.",
              );
            }
          }}
        >
          {confirm.kind === "replace"
            ? `Regular suggestions can replace timings across ${project.occurrences.length} lyrics, including ${counts.Reviewed} reviewed. Changed timings will need review. Your last-reviewed timings remain available for reset.`
            : confirm.kind === "reuse"
              ? "Stored passages and estimates may refer to a different recording. Listen to each one before using it."
              : "Add the passages you want to keep or download a project backup before regenerating."}
          {confirm.kind !== "reuse" &&
            !!project.timingRun?.candidates.length &&
            ` A successful run replaces the ${project.timingRun.candidates.length} pending detected passages. Any passages already added to lyrics stay in the song.`}
        </TimingConfirmDialog>
      )}
    </section>
  );
}

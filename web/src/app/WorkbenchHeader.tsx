import { useEffect, useRef } from "react";
import { version } from "../../../package.json";
import { needsImportSplit } from "../timing/automatic-timing";
import { History, Project, redo, serializeProject, undo } from "../domain";
import { timingStatus } from "../timing/timing.ts";
import type { EditorHistory } from "../useEditorHistory";
import { AiSettingsMenu } from "./AiSettingsMenu";
import type { AiSettings, TranslationCatalog } from "./ai-settings";
import {
  transcriptionErrorSummary,
  type TranscriptionJob,
} from "../import/transcription-job";

// What the header shows for the background transcription job. The ready
// note hides where the job already reports itself: the Import screen before
// a project exists, and Timing, where the run announces it reuses the
// prepared timestamps. An error is always shown, in short plain language,
// with a retry — the header never truncates it mid-word.
function headerTranscription(
  job: TranscriptionJob,
  project: Project | undefined,
  screen: string,
): { text: string; error: boolean; detail: string } | null {
  if (job.state === "preparing")
    return { text: "Transcribing audio…", error: false, detail: "" };
  if (job.state === "error")
    return {
      text: transcriptionErrorSummary(job.status),
      error: true,
      detail: job.status,
    };
  if (
    job.state === "ready" &&
    (project || screen !== "Import lyrics") &&
    screen !== "Timing"
  )
    return { text: "Transcription ready", error: false, detail: "" };
  return null;
}

export function WorkbenchHeader({
  screen,
  project,
  importProgress,
  suggestionProgress,
  translationProgress,
  timingProgress,
  exportProgress,
  transcriptionJob,
  onRetryTranscription,
  aiSettings,
  onAiSettings,
  translationCatalog,
  timingModels,
  saved,
  openWorkspace,
  importing,
  editingStructure,
  editorHistory,
  history,
  setHistory,
  setDialog,
  download,
}: {
  screen: string;
  project: Project | undefined;
  importProgress: string;
  suggestionProgress: string;
  translationProgress: string;
  timingProgress: string;
  exportProgress: string;
  transcriptionJob: TranscriptionJob;
  onRetryTranscription: () => void;
  aiSettings: AiSettings;
  onAiSettings: (patch: Partial<AiSettings>) => void;
  translationCatalog: TranslationCatalog;
  timingModels: string[];
  saved: string;
  openWorkspace: (name: string) => void;
  importing: boolean;
  editingStructure: boolean;
  editorHistory: EditorHistory | null;
  history: History | null;
  setHistory: React.Dispatch<React.SetStateAction<History | null>>;
  setDialog: (kind: null) => void;
  download: (filename: string, text: string) => void;
}) {
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const measure = () =>
      header.parentElement?.style.setProperty(
        "--workbench-header-height",
        `${header.getBoundingClientRect().height}px`,
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);
  const workspaces = [
    ["Import lyrics", "Import"],
    ["Translations", "Translations"],
    ["Timing", "Timing"],
    ["Video", "Video"],
    ["Export", "Export"],
  ];
  const activeWorkspace =
    screen === "Song structure" ? "Import lyrics" : screen;
  const counts: Record<string, string> = project
    ? {
        Translations:
          project.phrases.filter((p) => p.review === "reviewed").length +
          "/" +
          project.phrases.length,
        Timing:
          project.occurrences.filter(
            (o) => timingStatus(o, project.audio?.durationMs) === "Reviewed",
          ).length +
          "/" +
          project.occurrences.length,
      }
    : {};
  const projectName = project
    ? [project.metadata.title || "Untitled song", project.metadata.artist]
        .filter(Boolean)
        .join(" · ")
    : "Lyric Workbench";
  const transcription = headerTranscription(transcriptionJob, project, screen);
  const pendingImportSplits =
    project?.timingRun?.candidates.some(needsImportSplit);
  const jobs: Record<string, string> = {
    "Import lyrics":
      importProgress || suggestionProgress || (pendingImportSplits ? "!" : ""),
    Translations:
      translationProgress ||
      (project?.translationWork?.drafts.length ? "!" : ""),
    Timing:
      timingProgress ||
      (project?.timingRun &&
      (project.timingRun.candidates.some((c) => !needsImportSplit(c)) ||
        project.occurrences.some(
          (o) =>
            (o.automaticTiming || o.timingIssue) &&
            o.timingReview !== "reviewed",
        ))
        ? "!"
        : ""),
    Export: exportProgress,
  };
  const attentionLabels: Record<string, string> = {
    "Import lyrics": "Needs attention: import splits to review",
    Translations: "Needs attention: translation drafts to review",
    Timing: "Needs attention: timing to review",
  };

  return (
    <header ref={headerRef}>
      <div className="project-identity">
        <span className="music-mark" aria-hidden="true">
          ♫
        </span>
        <strong>Lyric Workbench</strong>
        <small title={[projectName, saved].join(" · ")}>
          v{version}
          {project && " · " + projectName} {saved && " · " + saved}
        </small>
      </div>
      <nav className="workflow-tabs" aria-label="Workspaces">
        {workspaces.map(([name, label], index) => (
          <button
            key={name}
            data-workspace={name}
            aria-current={activeWorkspace === name ? "page" : undefined}
            onClick={() => openWorkspace(name)}
          >
            <span
              className="step-marker"
              data-complete={name === "Import lyrics" && !!project}
              aria-hidden="true"
            >
              {name === "Import lyrics" && project ? "✓" : index + 1}
            </span>
            {label}{" "}
            {jobs[name] && (
              <b
                aria-label={
                  jobs[name] === "!"
                    ? (attentionLabels[name] ?? "Needs attention")
                    : jobs[name]
                }
              >
                {jobs[name]}
              </b>
            )}
            {counts[name] && <small> {counts[name]}</small>}
          </button>
        ))}
      </nav>
      <label className="workspace-picker">
        Workspace
        <select
          value={activeWorkspace}
          onChange={(e) => openWorkspace(e.target.value)}
        >
          {workspaces.map(([name, label]) => (
            <option value={name} key={name}>
              {label} {counts[name]}
            </option>
          ))}
        </select>
      </label>
      <span className="mobile-job" role="status">
        {workspaces
          .filter(([name]) => jobs[name])
          .map(([name, label]) => label + " " + jobs[name])
          .join(" · ")}
      </span>
      <div className="actions">
        <AiSettingsMenu
          settings={aiSettings}
          update={onAiSettings}
          catalog={translationCatalog}
          timingModels={timingModels}
        />
        <button
          disabled={
            importing ||
            editingStructure ||
            (editorHistory ? !editorHistory.undo : !history?.past.length)
          }
          onClick={() => {
            if (editorHistory) {
              editorHistory.undo?.();
              return;
            }
            setHistory((h) => (h ? undo(h) : h));
            setDialog(null);
          }}
        >
          Undo
        </button>
        <button
          disabled={
            importing ||
            editingStructure ||
            (editorHistory ? !editorHistory.redo : !history?.future.length)
          }
          onClick={() => {
            if (editorHistory) {
              editorHistory.redo?.();
              return;
            }
            setHistory((h) => (h ? redo(h) : h));
            setDialog(null);
          }}
        >
          Redo
        </button>
        <button
          className="download-project"
          disabled={!project}
          onClick={() =>
            project &&
            download("song.workbench.json", serializeProject(project, 2))
          }
        >
          Download project JSON
        </button>
      </div>
      {/* A running job gets its own full-width header row (see styles.css),
          so it can no longer squeeze the actions until Download wraps. */}
      {transcription && (
        <span
          role="status"
          className={
            transcription.error
              ? "header-transcription header-transcription-error"
              : "header-transcription"
          }
          title={transcription.detail || undefined}
        >
          {transcription.text}
          {transcription.error && (
            <button type="button" onClick={onRetryTranscription}>
              Retry
            </button>
          )}
        </span>
      )}
    </header>
  );
}

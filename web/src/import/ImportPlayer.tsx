import { useEffect, useRef, useState } from "react";
import { formatTime } from "../timing/timing";

// A small player for the attached song media: play/pause, seek and skip,
// so lyrics can be checked against the audio while grouping. No waveform:
// the bar and the time are the whole transport.
export function ImportPlayer({
  file,
  durationMs,
}: {
  file: File;
  durationMs: number | undefined;
}) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [url, setUrl] = useState("");
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    setTime(0);
    setPlaying(false);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  const total = durationMs ?? 0;
  const seek = (ms: number) => {
    const el = audio.current;
    if (!el || !total) return;
    el.currentTime = Math.min(Math.max(ms, 0), total) / 1000;
    setTime(el.currentTime * 1000);
  };
  return (
    <div className="import-player">
      <audio
        ref={audio}
        src={url}
        preload="metadata"
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime * 1000)}
        onEnded={() => setPlaying(false)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      <button
        type="button"
        disabled={!total}
        onClick={() => {
          const el = audio.current;
          if (!el) return;
          if (el.paused) void el.play();
          else el.pause();
        }}
      >
        {playing ? "Pause" : "Play"}
      </button>
      <button
        type="button"
        aria-label="Back 10 seconds"
        disabled={!total}
        onClick={() => seek(time - 10000)}
      >
        −10s
      </button>
      <button
        type="button"
        aria-label="Forward 10 seconds"
        disabled={!total}
        onClick={() => seek(time + 10000)}
      >
        +10s
      </button>
      <input
        type="range"
        aria-label="Seek in song media"
        min={0}
        max={total}
        step={100}
        value={Math.min(time, total)}
        disabled={!total}
        onChange={(e) => seek(Number(e.target.value))}
      />
      <span aria-label="Playback position">
        {formatTime(Math.min(time, total)).split(".")[0]} /{" "}
        {total ? formatTime(total).split(".")[0] : "–:––"}
      </span>
    </div>
  );
}

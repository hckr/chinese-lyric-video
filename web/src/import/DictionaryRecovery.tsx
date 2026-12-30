import { useState } from "react";

/** The CC-CEDICT download page on MDBG — the same source the dictionary
 * panel cites. The official export linked from that page is what the
 * backend downloads. */
export const DICTIONARY_PAGE_URL =
  "https://www.mdbg.net/chinese/dictionary?page=cc-cedict";

export function isDictionaryMissingError(message: string) {
  return message.includes("CC-CEDICT is missing");
}

/**
 * Recovery for a missing CC-CEDICT dictionary: offer the one-click
 * backend download and, alongside it, the manual route. The backend
 * verifies the download before installing it; when the download fails
 * the error says so and the manual link remains. `onDownloaded` runs
 * after a successful download so the caller can retry its import;
 * `doneHint` tells the user what happens next.
 */
export function DictionaryRecovery({
  doneHint,
  onDownloaded,
}: {
  doneHint: string;
  onDownloaded: () => void;
}) {
  const [status, setStatus] = useState<
    "idle" | "downloading" | "done" | "failed"
  >("idle");
  const [detail, setDetail] = useState("");
  async function download() {
    setStatus("downloading");
    setDetail("");
    try {
      const res = await fetch("/api/dictionary/download", {
        method: "POST",
      });
      const data = await res
        .json()
        .catch(() => ({}) as { error?: string; entries?: number });
      if (!res.ok) throw Error(data.error || "Dictionary download failed.");
      setStatus("done");
      setDetail(
        `Dictionary downloaded (${typeof data.entries === "number" ? data.entries.toLocaleString("en-US") : "unknown"} entries).`,
      );
      onDownloaded();
    } catch (e) {
      setStatus("failed");
      setDetail(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <div className="dictionary-recovery">
      {status === "done" ? (
        <p>
          {detail} {doneHint}
        </p>
      ) : (
        <>
          <p>
            The word dictionary (CC-CEDICT) is missing, so Pinyin and word
            breakdowns cannot be created.
          </p>
          <p>
            <button disabled={status === "downloading"} onClick={download}>
              {status === "downloading"
                ? "Downloading dictionary…"
                : "Download dictionary"}
            </button>{" "}
            <a href={DICTIONARY_PAGE_URL} target="_blank" rel="noreferrer">
              Get it manually
            </a>
          </p>
          <p>
            The manual download is the same CC-CEDICT export from MDBG — place
            the downloaded cedict_1_0_ts_utf-8_mdbg.txt in the workbench public/
            folder.
          </p>
          {status === "failed" && <p role="alert">Download failed: {detail}</p>}
        </>
      )}
    </div>
  );
}

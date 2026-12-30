import { gunzip } from "node:zlib";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";

const gunzipAsync = promisify(gunzip);
// The official MDBG CC-CEDICT export (gzipped). The download is verified
// before it is installed: the decompressed text must carry the CC-CEDICT
// header, a sane size and a sane entry count, matching the file the
// workbench reads from public/. A failed or corrupt download never touches
// public/ — the manual download link stays available in the UI instead.
const DOWNLOAD_URL =
  "https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz";
const TARGET = "public/cedict_1_0_ts_utf-8_mdbg.txt";

export async function dictionaryApi(
  req: IncomingMessage,
  res: ServerResponse,
  root: string,
) {
  if (
    req.headers.origin &&
    req.headers.origin !== "http://" + req.headers.host
  ) {
    res.writeHead(403).end();
    return;
  }
  try {
    if (req.method !== "POST") {
      res
        .writeHead(405, { "Content-Type": "application/json" })
        .end(JSON.stringify({ error: "Use POST to download the dictionary." }));
      return;
    }
    const r = await fetch(DOWNLOAD_URL, {
      signal: AbortSignal.timeout(120000),
    });
    if (!r.ok) throw Error(`Dictionary download failed (HTTP ${r.status}).`);
    const compressed = Buffer.from(await r.arrayBuffer());
    if (compressed.length < 1_000_000 || compressed.length > 20_000_000)
      throw Error("Dictionary download was an unexpected size.");
    const text = (await gunzipAsync(compressed)).toString("utf8");
    if (!text.startsWith("# CC-CEDICT"))
      throw Error("Downloaded file is not the CC-CEDICT export.");
    const entries = text
      .split("\n")
      .filter((line) => line.includes(" /") && !line.startsWith("#")).length;
    if (
      text.length < 5_000_000 ||
      text.length > 30_000_000 ||
      entries < 100_000
    )
      throw Error("Downloaded dictionary failed verification.");
    const target = path.join(root, TARGET);
    try {
      await fs.writeFile(target + ".tmp", text, "utf8");
      await fs.rename(target + ".tmp", target);
    } catch {
      await fs.unlink(target + ".tmp").catch(() => {});
      throw Error("Could not install the downloaded dictionary.");
    }
    res
      .writeHead(200, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      })
      .end(JSON.stringify({ bytes: text.length, entries }));
  } catch (error) {
    if (!res.headersSent)
      res.writeHead(502, { "Content-Type": "application/json" }).end(
        JSON.stringify({
          error:
            error instanceof Error
              ? error.message
              : "Dictionary download failed.",
        }),
      );
  }
}

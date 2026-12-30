import type { IncomingMessage, ServerResponse } from "node:http";

// Lyrics search is served from the backend so the browser never needs
// direct internet access: the workbench forwards the search to LRCLIB
// and returns the candidate rows unchanged. Only the LRCLIB search
// endpoint is reachable, and only with the track/artist query parameters
// below — this is not a general-purpose proxy. No CA exception is needed
// here: the server's own clients already trust the environment's egress
// proxy.
export async function lyricsApi(req: IncomingMessage, res: ServerResponse) {
  if (
    req.headers.origin &&
    req.headers.origin !== "http://" + req.headers.host
  ) {
    res.writeHead(403).end();
    return;
  }
  try {
    if (req.method !== "GET") {
      res.writeHead(405).end();
      return;
    }
    const url = new URL(req.url || "", "http://127.0.0.1");
    const track = url.searchParams.get("track_name");
    const artist = url.searchParams.get("artist_name");
    if (!track) {
      res
        .writeHead(400, { "Content-Type": "application/json" })
        .end(JSON.stringify({ error: "Enter a song title to search." }));
      return;
    }
    const query = new URLSearchParams({ track_name: track });
    if (artist) query.set("artist_name", artist);
    const r = await fetch("https://lrclib.net/api/search?" + query, {
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) {
      res
        .writeHead(502, { "Content-Type": "application/json" })
        .end(JSON.stringify({ error: "Lyrics search unavailable." }));
      return;
    }
    res
      .writeHead(200, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      })
      .end(await r.text());
  } catch (error) {
    if (!res.headersSent)
      res.writeHead(502, { "Content-Type": "application/json" }).end(
        JSON.stringify({
          error:
            error instanceof Error
              ? error.message
              : "Lyrics search unavailable.",
        }),
      );
  }
}

# One-click demo song / frontend-only demo — feature spec

**Status:** Proposed. Owner chose the song on 2026-12-10. Not implemented; no implementation authorized yet. This document is the design record for the demo; building it is a separate decision (it is the `onboard` step in the Impeccable sequence). Outstanding checks are in [TEST_PLAN.md](../../TEST_PLAN.md); the roadmap item is in [ROADMAP.md](../../../ROADMAP.md).

## Song

《开源人之歌》 (The Song of the Open Source People) by Richard Lin & Zhuang Biaowei — https://github.com/richardlinq/The-Song-of-the-Open-Source-People

- License: **CC BY-SA 4.0**. Attribution, as the repo states it: **"CC-BY-SA by Richard Lin & Zhuang Biaowei © 2023"**. The demo must show that attribution.
- Repo contents: `lyrics/lyrics.md` (lyric text), `lyrics/lyrics.srt` (timed lyrics), `audio/song.mp4` (full recording), `audio/instrumental.mp3`, `story/story.md`.
- Why this song: permissive license, Chinese lyrics (the workbench's subject), and it ships with text, timings, and audio — everything a complete demo project needs.

## Goal

A public demo a first-time visitor can open from a link (e.g. from the owner's CV) and explore the finished workbench with a real song — **no backend, no API keys, no install**. The demo also links to the repo with instructions for installing and running the full app by oneself. The local workbench on the owner's machine remains the real thing; "works on my machine is enough" for it. The demo is a showcase, not a hosted service.

## Phase 1 — frontend-only demo (this spec)

- **Prebuilt demo project, bundled.** The demo loads a complete project: phrases and grouping from `lyrics.md`, timings from `lyrics.srt`, translation **hardcoded** (precomputed, bundled with the demo — not generated live). Default assumption, to confirm: the workbench's English + Polish pair.
- **Static build, no server.** Built with the existing static build (`npm run workbench:build`) and served as static files. No `/api` server runs behind it.
- **No live backend calls.** Translation, transcription, timing generation, YouTube fetch, and AI suggestions do not call any backend in the demo. Where the full app would call one, the demo serves the bundled data or disables the action — and says so in the UI. It must never silently fail or pretend a live call happened.
- **Media ships with the demo.** Project JSON stores audio metadata only, never media bytes, so the demo bundles the audio file (`song.mp4`) as a static asset alongside the project.
- **Background video, ping-pong loop.** The owner's generated short video plays as the background video, looping ping-pong style (forward, then reverse, seamlessly) so a short clip loops without a visible cut. The video file is supplied by the owner; its location is TBD.
- **Repo link + install instructions in the app.** Visible in the demo, pointing at https://github.com/hckr/chinese-lyric-video with instructions for installing and running it oneself.
- **Attribution visible.** The CC BY-SA attribution above is shown in the demo, not buried.

## Phase 2 — limited backend (later, out of scope here)

A limited backend on Cloudflare Workers with Turnstile limiting, for live features. Deferred idea only; not designed in this spec. It must not change Phase 1: the frontend-only demo stays working with no backend.

## Non-goals

- No full backend, no live AI calls, no user uploads, no persistence beyond the browser, no YouTube fetch in the demo.
- No accounts, no keys, no per-user state on a server.
- The demo does not replace the local workbench or its review/build workflow.

## Acceptance criteria

- Open the demo URL with no backend running and see the finished workbench with the demo song loaded — not a blank editor.
- All five workspaces (Import, Translations, Timing, Video, Export) are navigable with the demo project.
- Translations are present with zero calls to any AI provider.
- No failed network calls to backends; only static assets are fetched.
- The background video loops ping-pong without a visible cut.
- Attribution, repo link, and install instructions are visible.
- Desktop and 390px mobile both render correctly.

## Open questions

- Hosting location for the static demo.
- Which translations are bundled (assumed English + Polish).
- Exact placement of the background video (Video workspace background vs. demo page background) and which design it uses.
- Where the generated video file lives and in what format/resolution.
- Whether the demo is a separate static build or a mode/flag of the workbench.
- How backend-dependent actions present in the demo (disabled with an explanation vs. hidden).
- Whether the demo project is bundled as a project JSON or built into the app.

## Links

- Roadmap Triage: "One-click demo song for first-run exploration" ([ROADMAP.md](../../../ROADMAP.md)).
- Impeccable critique 2026-12-10, findings F17/F18 (empty workspaces are dead ends; no demo/help). Note: Impeccable is not installed in this repo — the skill lives in the agent's user-level custom skills and its snapshot lives in the untracked, self-ignored `.impeccable/` directory, so it is local-only and absent from a fresh clone.
- Song repo: https://github.com/richardlinq/The-Song-of-the-Open-Source-People

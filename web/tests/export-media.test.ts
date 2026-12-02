import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  ALL_FORMATS,
  BlobSource,
  EncodedPacketSink,
  Input,
  type StreamTargetChunk,
} from "mediabunny";
import {
  inspectAudioCopy,
  isAudioCopySupported,
  muxOriginalAudio,
  sourceAudioCodec,
} from "../src/export/export-media.ts";

function hasFfmpeg() {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

test("isAudioCopySupported distinguishes container compatibility", () => {
  assert.equal(isAudioCopySupported("aac", "mp4"), true);
  assert.equal(isAudioCopySupported("aac", "webm"), false);
  assert.equal(isAudioCopySupported("opus", "mp4"), true);
  assert.equal(isAudioCopySupported("opus", "webm"), true);
});

test(
  "Opus-in-MP4 audio copies bit-for-bit to WebM, MP4, and StreamTarget",
  { skip: !hasFfmpeg() },
  async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "workbench-mux-"));
    try {
      const mp4Path = path.join(dir, "source.mp4");
      const webmPath = path.join(dir, "rendered.webm");
      execFileSync(
        "ffmpeg",
        [
          "-y",
          "-f",
          "lavfi",
          "-i",
          "color=c=black:s=160x90:d=1",
          "-f",
          "lavfi",
          "-i",
          "sine=frequency=440:duration=1",
          "-c:v",
          "libx264",
          "-c:a",
          "libopus",
          mp4Path,
        ],
        { stdio: "ignore" },
      );
      execFileSync(
        "ffmpeg",
        [
          "-y",
          "-f",
          "lavfi",
          "-i",
          "color=c=black:s=160x90:d=1",
          "-c:v",
          "libvpx",
          webmPath,
        ],
        { stdio: "ignore" },
      );
      const sourceFile = new File(
        [await fs.readFile(mp4Path)],
        "recording.mp4",
        { type: "video/mp4" },
      );
      const renderedWebm = new Blob([await fs.readFile(webmPath)], {
        type: "video/webm",
      });
      assert.equal(await sourceAudioCodec(sourceFile), "opus");

      const input = new Input({
        source: new BlobSource(sourceFile),
        formats: ALL_FORMATS,
      });
      try {
        const duration = await input.computeDuration();
        assert.equal(await inspectAudioCopy(sourceFile, "webm", duration), "");
        assert.equal(await inspectAudioCopy(sourceFile, "mp4", duration), "");

        const sourceTrack = await input.getPrimaryAudioTrack();
        assert.ok(sourceTrack);
        const sourcePackets: Uint8Array[] = [];
        for await (const pkt of new EncodedPacketSink(sourceTrack).packets())
          sourcePackets.push(pkt.data);

        // BufferTarget WebM mux
        const webmBlob = await muxOriginalAudio(
          renderedWebm,
          sourceFile,
          "webm",
          new AbortController().signal,
        );
        const outWebm = new Input({
          source: new BlobSource(webmBlob),
          formats: ALL_FORMATS,
        });
        try {
          const outTrack = await outWebm.getPrimaryAudioTrack();
          assert.equal(await outTrack?.getCodec(), "opus");
          const outPackets: Uint8Array[] = [];
          for await (const pkt of new EncodedPacketSink(outTrack!).packets())
            outPackets.push(pkt.data);
          assert.equal(outPackets.length, sourcePackets.length);
          for (let i = 0; i < sourcePackets.length; i++)
            assert.deepEqual(outPackets[i], sourcePackets[i]);
        } finally {
          outWebm.dispose();
        }

        // StreamTarget MP4 mux
        const chunks: StreamTargetChunk[] = [];
        let closed = false;
        const writable = new WritableStream<StreamTargetChunk>({
          write(chunk) {
            chunks.push(chunk);
          },
          close() {
            closed = true;
          },
        });
        await muxOriginalAudio(
          sourceFile,
          sourceFile,
          "mp4",
          new AbortController().signal,
          writable,
        );
        assert.equal(closed, true);
        const totalSize = chunks.reduce(
          (max, c) => Math.max(max, c.position + c.data.byteLength),
          0,
        );
        const assembled = new Uint8Array(totalSize);
        for (const c of chunks) assembled.set(c.data, c.position);
        const outMp4 = new Input({
          source: new BlobSource(new Blob([assembled], { type: "video/mp4" })),
          formats: ALL_FORMATS,
        });
        try {
          const outTrack = await outMp4.getPrimaryAudioTrack();
          assert.equal(await outTrack?.getCodec(), "opus");
          const outPackets: Uint8Array[] = [];
          for await (const pkt of new EncodedPacketSink(outTrack!).packets())
            outPackets.push(pkt.data);
          assert.equal(outPackets.length, sourcePackets.length);
          for (let i = 0; i < sourcePackets.length; i++)
            assert.deepEqual(outPackets[i], sourcePackets[i]);
        } finally {
          outMp4.dispose();
        }
      } finally {
        input.dispose();
      }
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  },
);

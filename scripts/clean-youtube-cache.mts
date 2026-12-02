import { rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const cacheDir = path.resolve(
  root,
  process.env.WORKBENCH_YOUTUBE_CACHE_DIR || ".cache/youtube",
);

await rm(cacheDir, { recursive: true, force: true });
console.log(
  `Removed YouTube cache: ${path.relative(root, cacheDir) || cacheDir}`,
);

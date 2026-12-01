// Prototype render: timeline from words.json (word refs checked), silent video, then mix with proto_mix.py.
// node scripts/proto-render.mjs <job dir> <out dir>
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import fs from "node:fs";
import path from "node:path";
import { buildTimeline } from "./proto-timeline.mjs";

const [jobDir, outDir] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const tl = buildTimeline(jobDir);
fs.writeFileSync(path.join(outDir, "proto-timeline.json"), JSON.stringify(tl, null, 1));
console.log("scenes", JSON.stringify(tl.scenes));

const t0 = Date.now();
const root = path.resolve(import.meta.dirname, "..");
const serveUrl = await bundle({ entryPoint: path.join(root, "src/proto/index.ts"), publicDir: path.join(root, "public") });
const composition = await selectComposition({ serveUrl, id: "ProtoReel", inputProps: { tl } });
let last = 0;
await renderMedia({ serveUrl, composition, inputProps: { tl }, codec: "h264", crf: 18, muted: true, concurrency: 6,
  outputLocation: path.join(outDir, "video.mp4"),
  onProgress: ({ progress }) => { if (progress - last >= 0.25) { last = progress; console.log(`${Math.round(progress * 100)}%`); } } });
console.log(JSON.stringify({ frames: composition.durationInFrames, renderSec: (Date.now() - t0) / 1000 }));

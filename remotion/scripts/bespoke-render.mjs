// Render a checked bespoke reel (silent video). Runs INSIDE the offline sandbox with the job's scenes on src/bespoke/gen.
// node scripts/bespoke-render.mjs <job dir> <out dir>
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import fs from "node:fs";
import path from "node:path";

const [jobDir, outDir] = process.argv.slice(2);
const root = path.resolve(import.meta.dirname, "..");
const brief = JSON.parse(fs.readFileSync(path.join(jobDir, "brief.json"), "utf8"));
const t0 = Date.now();
const serveUrl = await bundle({
  entryPoint: path.join(root, "src/bespoke/index.ts"), publicDir: path.join(root, "public"),
  webpackOverride: (c) => ({ ...c, resolve: { ...c.resolve, alias: { ...(c.resolve?.alias || {}), "@kit": path.join(root, "src/kit/index.ts") } } }),
});
const composition = await selectComposition({ serveUrl, id: "BespokeReel", inputProps: { brief } });
await renderMedia({ serveUrl, composition, inputProps: { brief }, codec: "h264", crf: 18, muted: true, concurrency: 6, outputLocation: path.join(outDir, "video.mp4") });
console.log(JSON.stringify({ frames: composition.durationInFrames, renderSec: (Date.now() - t0) / 1000 }));

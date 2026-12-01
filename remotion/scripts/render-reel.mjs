// Render a reel (silent video) from a plan. Usage: node scripts/render-reel.mjs <plan.json> <out.mp4> [--frames=a-b]
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import fs from "node:fs";
import path from "node:path";

const [planPath, out, ...rest] = process.argv.slice(2);
const root = path.resolve(import.meta.dirname, "..");
const plan = JSON.parse(fs.readFileSync(planPath, "utf8"));
const inputProps = { plan };
const t0 = Date.now();
const serveUrl = await bundle({ entryPoint: path.join(root, "src/index.ts"), publicDir: path.join(root, "public") });
const composition = await selectComposition({ serveUrl, id: "Reel", inputProps });
const stills = rest.find((a) => a.startsWith("--stills="));
if (stills) {
  for (const s of stills.slice(9).split(",")) {
    const frame = Math.round(parseFloat(s) * plan.fps);
    await renderStill({ serveUrl, composition, inputProps, frame, output: `${out}-${s}s.png`, imageFormat: "png" });
  }
  console.log("stills done");
  process.exit(0);
}
let last = 0;
await renderMedia({
  serveUrl, composition, inputProps, codec: "h264", crf: 20, muted: true, outputLocation: out,
  concurrency: 6, chromiumOptions: { gl: "angle" },
  onProgress: ({ progress }) => { if (progress - last >= 0.25) { last = progress; console.log(`${Math.round(progress * 100)}%`); } },
});
console.log(JSON.stringify({ frames: composition.durationInFrames, renderSec: (Date.now() - t0) / 1000 }));

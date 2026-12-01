// Caption-zone check of the prototype: a still every 0.25 s, fails if a visual reaches the caption zone
// (60 px above the captions). node scripts/proto-check.mjs <job dir> <out dir>
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { buildTimeline } from "./proto-timeline.mjs";

const [jobDir, outDir] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const tl = { ...buildTimeline(jobDir), check: true };
const root = path.resolve(import.meta.dirname, "..");
const serveUrl = await bundle({ entryPoint: path.join(root, "src/proto/index.ts"), publicDir: path.join(root, "public") });
const composition = await selectComposition({ serveUrl, id: "ProtoReel", inputProps: { tl } });
const report = [];
let fails = 0, masked = 0;
for (let t = 0; t < tl.duration - 0.01; t += 0.25) {
  const frame = Math.min(composition.durationInFrames - 1, Math.round(t * 30));
  let r = null;
  const file = path.join(outDir, `t${t.toFixed(2).padStart(5, "0")}.png`);
  await renderStill({ serveUrl, composition, inputProps: { tl }, frame, output: file, imageFormat: "png",
    onBrowserLog: (l) => { const m = l.text.match(/^PROTO_CHECK (.*)$/); if (m) r = JSON.parse(m[1]); } });
  if (!r) r = { issues: ["probe did not report"], masked: [] };
  if (r.issues.length) fails++;
  if (r.masked.length) masked++;
  report.push({ t: +t.toFixed(2), frame, ...r });
  if (r.issues.length) console.log(`FAIL ${t.toFixed(2)}s  ${r.issues.join(" | ")}`);
}
fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 1));
const n = report.length;
execFileSync("ffmpeg", ["-v", "error", "-y", "-pattern_type", "glob", "-i", path.join(outDir, "t*.png"), "-vf", "scale=216:-1,tile=8x8:padding=4:color=0x333333", "-frames:v", "1", path.join(outDir, "sheet.png")]);
console.log(fails ? `${fails}/${n} stills FAILED (caption zone)` : `all ${n} stills passed (caption zone)`, `| ${masked} dive frames masked`);
process.exit(fails ? 1 : 0);

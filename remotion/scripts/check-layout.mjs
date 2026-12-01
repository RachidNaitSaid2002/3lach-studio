// Layout check: renders a still for every spoken line (middle + end) and fails on overflow / overlap /
// text outside the safe zone. Usage: node scripts/check-layout.mjs <plan.json> <outDir>
// Exit code 1 when any issue is found. Writes <outDir>/report.json and <outDir>/sheet.png.
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [planPath, outDir] = process.argv.slice(2);
const root = path.resolve(import.meta.dirname, "..");
const plan = { ...JSON.parse(fs.readFileSync(planPath, "utf8")), check: true };
fs.mkdirSync(outDir, { recursive: true });

// scene starts (same rule as types.ts sceneWindows)
const refTime = (r) => {
  const l = plan.lines[r.line];
  if (r.wi !== undefined && l.words[r.wi]) return l.words[r.wi].s;
  if (!r.word) return l.s;
  return (l.words.find((w) => w.w.includes(r.word)) ?? l).s;
};
const starts = plan.scenes.map((sc, k) => (k === 0 ? 0 : sc.start ? refTime(sc.start) : plan.lines[sc.lines[0]].s - 0.12));
const avoidWhip = (t) => {
  for (const s of starts) if (s > 0 && t >= s - 0.02 && t < s + 0.4) return s + 0.45; // skip whip frames
  return t;
};
const samples = [];
for (const l of plan.lines) {
  for (const [tag, t] of [["mid", (l.s + l.e) / 2], ["end", l.e - 0.15]]) {
    samples.push({ line: l.i, tag, t: Math.min(plan.duration - 0.05, avoidWhip(t)) });
  }
}
// every scene: 0.45 s after it starts AND just before it ends (last items of Steps / Advice must be visible)
const ends = starts.map((s, k) => (k + 1 < starts.length ? starts[k + 1] : plan.duration));
starts.forEach((s, k) => {
  if (k > 0) samples.push({ line: `s${k}`, tag: "start", t: s + 0.45 });
  samples.push({ line: `s${k}`, tag: "end", t: Math.max(s + 0.5, ends[k] - 0.12) });
});
samples.sort((a, b) => a.t - b.t);
samples.push({ line: "end", tag: "card", t: plan.duration - 0.2 });

const serveUrl = await bundle({ entryPoint: path.join(root, "src/index.ts"), publicDir: path.join(root, "public") });
const composition = await selectComposition({ serveUrl, id: "Reel", inputProps: { plan } });
const report = [];
let fail = 0;
for (const s of samples) {
  const frame = Math.min(composition.durationInFrames - 1, Math.round(s.t * plan.fps));
  const file = path.join(outDir, `line-${String(s.line).padStart(2, "0")}-${s.tag}-${s.t.toFixed(2)}s.png`);
  let result = null;
  await renderStill({
    serveUrl, composition, inputProps: { plan }, frame, output: file, imageFormat: "png",
    onBrowserLog: (log) => {
      const m = log.text.match(/^LAYOUT_CHECK (.*)$/);
      if (m) result = JSON.parse(m[1]);
    },
  });
  const issues = result ? result.issues : ["probe did not report"];
  if (issues.length) fail++;
  report.push({ ...s, frame, file: path.basename(file), issues });
  console.log(`${issues.length ? "FAIL" : "ok  "} line ${s.line} ${s.tag} ${s.t.toFixed(2)}s${issues.length ? "\n      " + issues.join("\n      ") : ""}`);
}
fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 1));
// contact sheet for a quick human look
const pngs = report.map((r) => path.join(outDir, r.file));
const cols = 6;
const rows = Math.ceil(pngs.length / cols);
const args = ["-v", "error", "-y"];
pngs.forEach((p) => args.push("-i", p));
const filt = pngs.map((_, i) => `[${i}]scale=270:-1[s${i}]`).join(";") + ";" +
  pngs.map((_, i) => `[s${i}]`).join("") + `xstack=inputs=${pngs.length}:layout=` +
  pngs.map((_, i) => `${(i % cols) * 270}_${Math.floor(i / cols) * 480}`).join("|") + `:fill=black`;
args.push("-filter_complex", filt, "-frames:v", "1", path.join(outDir, "sheet.png"));
execFileSync("ffmpeg", args);
console.log(fail ? `\n${fail}/${samples.length} stills FAILED` : `\nall ${samples.length} stills passed`);
process.exit(fail ? 1 : 0);

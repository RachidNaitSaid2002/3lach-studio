// Check a bespoke reel (runs INSIDE the offline sandbox, with the job's bespoke folder mounted on src/bespoke/gen).
// node scripts/bespoke-check.mjs <job dir> <out dir>   -> report.json + contact sheets, exit 1 if anything fails.
// 1 TypeScript  2 lint (text only from T(), allowed imports, banned APIs)  3 every scene present
// 4 layout probe every 0.25 s (caption zone, safe zones, text clipping/overlap, scene errors)
// 5 contact sheet: 2 frames per scene, 2x2 per image, readable on a phone
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [jobDir, outDir] = process.argv.slice(2);
const root = path.resolve(import.meta.dirname, "..");
fs.mkdirSync(outDir, { recursive: true });
const report = { ok: false, tsc: {}, lint: {}, missing: [], layout: {}, sheets: [], errors: [] };
const save = () => fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 1));
const brief = JSON.parse(fs.readFileSync(path.join(jobDir, "brief.json"), "utf8"));

// 1. TypeScript (whole project, with the generated scenes mounted in src/bespoke/gen)
const tsc = spawnSync(process.execPath, [path.join(root, "node_modules/typescript/bin/tsc"), "-p", root], { encoding: "utf8" });
report.tsc = { ok: tsc.status === 0, errors: (tsc.stdout + tsc.stderr).split("\n").filter((l) => l.includes("error TS")).slice(0, 30) };
// 2. lint of the Claude-written files
const lint = spawnSync(process.execPath, [path.join(root, "scripts/bespoke-lint.mjs"), path.join(jobDir, "bespoke")], { encoding: "utf8" });
report.lint = { ok: lint.status === 0, errors: lint.stdout.split("\n").filter((l) => l.startsWith("LINT")).slice(0, 40) };
// 3. every scene present
report.missing = brief.segments.filter((g) => g.type !== "EndCard" && !fs.existsSync(path.join(jobDir, "bespoke", `${g.id}.tsx`))).map((g) => g.id);
if (!report.tsc.ok || !report.lint.ok || report.missing.length) { save(); console.log("FAILED before render", JSON.stringify({ tsc: report.tsc.ok, lint: report.lint.ok, missing: report.missing })); process.exit(1); }

// 4. layout probe every 0.25 s
const serveUrl = await bundle({
  entryPoint: path.join(root, "src/bespoke/index.ts"), publicDir: path.join(root, "public"),
  webpackOverride: (c) => ({ ...c, resolve: { ...c.resolve, alias: { ...(c.resolve?.alias || {}), "@kit": path.join(root, "src/kit/index.ts") } } }),
});
const b = { ...brief, check: true };
const composition = await selectComposition({ serveUrl, id: "BespokeReel", inputProps: { brief: b } });
const issues = [];
let failed = 0, n = 0;
const perScene = {};
const stillsDir = path.join(outDir, "probe");
fs.mkdirSync(stillsDir, { recursive: true });
for (let t = 0; t < b.duration - 0.01; t += 0.25) {
  const frame = Math.min(composition.durationInFrames - 1, Math.round(t * 30));
  let r = null;
  try {
    await renderStill({ serveUrl, composition, inputProps: { brief: b }, frame, output: path.join(stillsDir, `t${t.toFixed(2).padStart(6, "0")}.jpg`), imageFormat: "jpeg", jpegQuality: 60,
      onBrowserLog: (l) => { const m = l.text.match(/^PROTO_CHECK (.*)$/); if (m) r = JSON.parse(m[1]); } });
  } catch (e) {
    r = { issues: [`render error: ${String(e.message || e).split("\n")[0].slice(0, 200)}`] };
  }
  n++;
  const iss = r ? r.issues : ["probe did not report"];
  if (iss.length) {
    failed++;
    const g = brief.segments.find((x) => x.s <= t && t < x.e) || brief.segments.find((x) => t < x.e + 0.5);
    const sid = g ? g.id : "?";
    perScene[sid] = perScene[sid] || { failed: 0, issues: [] };
    perScene[sid].failed++;
    perScene[sid].issues.push(...iss.map((x) => `${t.toFixed(2)}s ${x}`));
    issues.push(...iss.map((x) => `${t.toFixed(2)}s ${x}`));
  }
}
// every failing scene is named (a flat list cut at 60 would hide the later scenes from the repair round)
for (const k of Object.keys(perScene)) perScene[k].issues = perScene[k].issues.slice(0, 8);
report.layout = { stills: n, failed, per_scene: perScene, issues: Object.values(perScene).flatMap((x) => x.issues.slice(0, 4)).slice(0, 80) };

// 5. contact sheet: 2 frames per scene (40% and 85% of its window), 2x2 per image
const frames = [];
for (const g of brief.segments) {
  const e = g.e;
  for (const k of [0.4, 0.85]) {
    const t = g.s + (e - g.s) * k;
    const f = path.join(outDir, `cs-${g.id}-${k}.png`);
    await renderStill({ serveUrl, composition, inputProps: { brief }, frame: Math.min(composition.durationInFrames - 1, Math.round(t * 30)), output: f, imageFormat: "png" });
    frames.push({ f, label: `${g.id}  ${t.toFixed(1)} s` });
  }
}
const font = path.join(root, "public/fonts/JetBrainsMono-VF.ttf");
for (let i = 0; i < frames.length; i += 4) {
  const group = frames.slice(i, i + 4);
  while (group.length < 4) group.push(null);
  const args = ["-v", "error", "-y"];
  const parts = [];
  group.forEach((g, j) => {
    if (g) { args.push("-i", g.f); parts.push(`[${args.filter((a) => a === "-i").length - 1}:v]scale=520:-1,drawbox=y=0:h=64:color=black@0.7:t=fill,drawtext=fontfile=${font}:text='${g.label}':x=18:y=16:fontsize=32:fontcolor=white[p${j}]`); }
    else { args.push("-f", "lavfi", "-i", "color=c=0x16151C:s=520x924"); parts.push(`[${args.filter((a) => a === "-i").length - 1}:v]null[p${j}]`); }
  });
  const sheet = path.join(outDir, `contact-${String(i / 4 + 1).padStart(2, "0")}.jpg`);
  args.push("-filter_complex", parts.join(";") + ";[p0][p1]hstack[r0];[p2][p3]hstack[r1];[r0][r1]vstack", "-frames:v", "1", "-q:v", "3", sheet);
  execFileSync("ffmpeg", args);
  report.sheets.push(path.basename(sheet));
}
frames.forEach((f) => fs.unlinkSync(f.f));
report.ok = failed === 0;
save();
console.log(report.ok ? `bespoke check OK: ${n} stills, ${report.sheets.length} contact sheet(s)` : `bespoke check FAILED: ${failed}/${n} stills\n` + issues.slice(0, 15).join("\n"));
process.exit(report.ok ? 0 : 1);

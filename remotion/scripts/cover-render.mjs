// Render the reel cover (PNG still) + its check. Runs INSIDE the offline sandbox with the job's scenes on src/bespoke/gen.
// node scripts/cover-render.mjs <props.json> <out.png>   -> prints {"check": {...}, "ms": n}
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import fs from "node:fs";
import path from "node:path";

const [propsFile, outPng] = process.argv.slice(2);
const root = path.resolve(import.meta.dirname, "..");
const list = JSON.parse(fs.readFileSync(propsFile, "utf8"));   // one props object, or a list (one bundle for all)
const t0 = Date.now();
const serveUrl = await bundle({
  entryPoint: path.join(root, "src/bespoke/index.ts"), publicDir: path.join(root, "public"),
  webpackOverride: (c) => ({ ...c, resolve: { ...c.resolve, alias: { ...(c.resolve?.alias || {}), "@kit": path.join(root, "src/kit/index.ts") } } }),
});
const out = [];
for (const [n, p] of (Array.isArray(list) ? list : [list]).entries()) {
  const inputProps = { ...p, check: true };
  const composition = await selectComposition({ serveUrl, id: "ReelCover", inputProps });
  let check = null;
  const file = Array.isArray(list) ? outPng.replace(/\.png$/, `-${n + 1}.png`) : outPng;
  await renderStill({ serveUrl, composition, inputProps, output: file, imageFormat: "png",
    onBrowserLog: (l) => { const m = l.text.match(/^COVER_CHECK (.*)$/); if (m) check = JSON.parse(m[1]); } });
  out.push({ file, check: check ?? { ok: false, issues: ["probe did not report"] } });
}
console.log(JSON.stringify({ covers: out, ms: Date.now() - t0 }));

// Bidi test: renders the BidiTest still and checks measured word positions. Exit 1 on any failure.
// Rules per case (RTL paragraph): consecutive words go right-to-left, except inside one Latin run (left-to-right);
// an Arabic prefix sits right of its Latin word with a gap >= 4 px; trailing punctuation of a Latin word sits left of it.
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const out = process.argv[2] ?? "/tmp/bidi-test.png";
const serveUrl = await bundle({ entryPoint: path.join(root, "src/index.ts"), publicDir: path.join(root, "public") });
const composition = await selectComposition({ serveUrl, id: "BidiTest", inputProps: {} });
let data = null;
await renderStill({ serveUrl, composition, output: out, imageFormat: "png", onBrowserLog: (l) => { const m = l.text.match(/^BIDI_TEST (.*)$/); if (m) data = JSON.parse(m[1]); } });
if (!data) { console.log("FAIL: probe did not report"); process.exit(1); }
const isLatin = (s) => /^[A-Za-z0-9$%&]/.test(s ?? "");
let fails = 0;
for (const c of data) {
  const errs = [];
  const allLatin = !/[\u0600-\u06FF]/.test(c.text);
  const words = c.spans.filter((s) => s.kind === "latin" || s.kind === "ar");
  if (allLatin && c.id.startsWith("mixed")) {  // pure Latin text: plain left-to-right, punctuation untouched
    for (let k = 1; k < words.length; k++) if (Math.abs(words[k].top - words[k - 1].top) < 5 && !(words[k].l >= words[k - 1].r - 1)) errs.push(`LTR order "${words[k - 1].text}" -> "${words[k].text}"`);
    if (c.text.includes("Pass:") && !words.some((w) => w.text === "Pass:")) errs.push("colon moved away from its word");
    if (errs.length) fails++;
    console.log(`${errs.length ? "FAIL" : "ok  "} ${c.id}: ${c.text}${errs.length ? "\n      " + errs.join("\n      ") : ""}`);
    continue;
  }
  for (let k = 1; k < words.length; k++) {
    const a = words[k - 1], b = words[k];
    const bothLatinSameRun = a.kind === "latin" && b.kind === "latin" && !c.spans.some((s) => s.kind === "punct" && s.i === a.i) && !c.spans.some((s) => s.kind === "prefix" && s.i === b.i);
    if (Math.abs(a.top - b.top) > 5) continue; // different visual rows
    if (bothLatinSameRun ? !(b.l >= a.r - 1) : !(b.r <= a.l + 1)) errs.push(`order "${a.text}" -> "${b.text}"`);
  }
  for (const p of c.spans.filter((s) => s.kind === "prefix")) {
    const w = c.spans.find((s) => s.kind === "latin" && s.i === p.i);
    if (!w || !(p.l >= w.r + 4)) errs.push(`prefix "${p.text}" not right of "${w?.text}" with a gap`);
  }
  for (const p of c.spans.filter((s) => s.kind === "punct")) {
    const w = c.spans.filter((s) => s.kind === "latin" && s.i === p.i)[0];
    if (!w || !(p.r <= w.l + 1)) errs.push(`punct "${p.text}" not left of "${w?.text}"`);
  }
  if (errs.length) fails++;
  console.log(`${errs.length ? "FAIL" : "ok  "} ${c.id}: ${c.text}${errs.length ? "\n      " + errs.join("\n      ") : ""}`);
}
console.log(fails ? `${fails} case(s) failed` : "all bidi cases passed");
process.exit(fails ? 1 : 0);

// Render all brand stills + sting + end card. Usage: node scripts/render-brand.mjs
import { bundle } from "@remotion/bundler";
import { renderStill, renderMedia, selectComposition } from "@remotion/renderer";
import path from "node:path";
import fs from "node:fs";

const root = path.resolve(import.meta.dirname, "..");
const out = path.resolve(root, "../brand/out");
fs.mkdirSync(out, { recursive: true });
const serveUrl = await bundle({ entryPoint: path.join(root, "src/index.ts"), publicDir: path.join(root, "public") });

const stills = [
  ["MarkPng", "../logo/3lach-mark.png", "png"],
  ["WordmarkDark", "../logo/3lach-wordmark-dark.png", "png"],
  ["WordmarkLight", "../logo/3lach-wordmark-light.png", "png"],
  ["WordmarkDarkT", "../logo/3lach-wordmark-on-dark-transparent.png", "png"],
  ["WordmarkLightT", "../logo/3lach-wordmark-on-light-transparent.png", "png"],
  ["Avatar", "avatar.png", "png"],
  ["BrandBoard", "brand-board.png", "png"],
  ["Cover", "cover-template.png", "png"],
  ["SampleFrame", "sample-frame.png", "png"],
  ["SampleFrameSafe", "sample-frame-safezones.png", "png"],
];
for (const [id, file, fmt] of stills) {
  const composition = await selectComposition({ serveUrl, id, inputProps: {} });
  const t = Date.now();
  await renderStill({ serveUrl, composition, output: path.join(out, file), imageFormat: fmt });
  console.log("still", id, Date.now() - t, "ms");
}
for (const [id, file] of [["IntroSting", "intro-sting.mp4"], ["EndCard", "end-card.mp4"]]) {
  const composition = await selectComposition({ serveUrl, id, inputProps: {} });
  const t = Date.now();
  await renderMedia({ serveUrl, composition, codec: "h264", crf: 18, outputLocation: path.join(out, file), inputProps: {} });
  console.log("video", id, Date.now() - t, "ms");
}

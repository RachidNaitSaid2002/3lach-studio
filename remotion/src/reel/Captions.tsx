import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { Caption, isLatin } from "../brand/Kit";
import { Line, Word } from "./types";

type Chunk = { words: Word[]; s: number; e: number };

// Split each line into caption chunks (max ~26 letters or 5 words -> at most 2 rows at 62px in 780px).
export const chunkLines = (lines: Line[], maxChars = 26, maxWords = 5): Chunk[] => {
  const out: Chunk[] = [];
  lines.forEach((l, li) => {
    let cur: Word[] = [];
    const flush = () => {
      if (cur.length) out.push({ words: cur, s: cur[0].s, e: cur[cur.length - 1].e });
      cur = [];
    };
    for (const w of l.words) {
      const len = cur.reduce((a, x) => a + x.w.length + 1, 0) + w.w.length;
      const latinPair = cur.length > 0 && isLatin(cur[cur.length - 1].w) && isLatin(w.w); // keep "password manager" together
      if (cur.length && !latinPair && (len > maxChars || cur.length >= maxWords)) flush();
      cur.push(w);
    }
    flush();
    const nextS = lines[li + 1]?.s ?? Infinity;
    // let the last chunk of a line hold through the pause, but not into the next line
    const last = out[out.length - 1];
    last.e = Math.min(last.e + 0.5, nextS - 0.05);
  });
  // a chunk lives until the next one starts (if close)
  out.forEach((c, k) => {
    const n = out[k + 1];
    if (n && n.s - c.e < 0.35) c.e = n.s;
  });
  return out;
};

export const Captions: React.FC<{ lines: Line[]; hideFrom?: number; y?: number; paper?: [number, number][]; big?: [number, number][] }> = ({ lines, hideFrom = Infinity, y = 1330, paper = [], big = [] }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = f / fps;
  const chunks = React.useMemo(() => chunkLines(lines), [lines]);
  if (t >= hideFrom) return null;
  const c = chunks.find((x) => t >= x.s - 0.05 && t < x.e);
  if (!c) return null;
  let active = -1;
  c.words.forEach((w, i) => {
    if (t >= w.s - 0.03) active = i;
  });
  const p = interpolate(t, [c.s - 0.05, c.s + 0.12], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const isBig = big.some(([a, b]) => t >= a && t < b); // no headline in this scene: captions become the main text
  return (
    <AbsoluteFill style={{ top: isBig ? 760 : y, height: "auto", bottom: "auto", alignItems: "center" }}>
      <div style={{ opacity: p, transform: `translateY(${(1 - p) * 14}px)`, filter: p < 1 ? `blur(${(1 - p) * 6}px)` : undefined }}>
        <Caption words={c.words.map((w) => w.w)} active={active} tone={paper.some(([a, b]) => t >= a && t < b) ? "paper" : "dark"} size={isBig ? 86 : undefined} />
      </div>
    </AbsoluteFill>
  );
};

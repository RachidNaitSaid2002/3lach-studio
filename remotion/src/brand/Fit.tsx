import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Mixed, isLatin } from "./Kit";
import { C, FONT_AR, noTashkeel, useFontsReady } from "./tokens";

// Measure with canvas (same font as the DOM). Chrome shapes Arabic in measureText.
let ctx: CanvasRenderingContext2D | null = null;
const measure = (text: string, size: number, weight: number) => {
  if (!ctx) ctx = document.createElement("canvas").getContext("2d");
  ctx!.font = `${weight} ${size}px Cairo`;
  return ctx!.measureText(text).width;
};

// Split words into <= maxLines lines, balanced, all <= maxWidth. Returns null if impossible.
const wrap = (words: string[], size: number, weight: number, maxWidth: number, maxLines: number): string[] | null => {
  const W = (ws: string[]) => measure(ws.join(" "), size, weight);
  if (W(words) <= maxWidth) return [words.join(" ")];
  if (maxLines < 2) return null;
  // try balanced 2-line split first
  let best: string[] | null = null;
  let bestW = Infinity;
  for (let k = 1; k < words.length; k++) {
    const a = W(words.slice(0, k)), b = W(words.slice(k));
    const m = Math.max(a, b);
    if (m <= maxWidth && m < bestW) {
      bestW = m;
      best = [words.slice(0, k).join(" "), words.slice(k).join(" ")];
    }
  }
  if (best || maxLines < 3) return best;
  // greedy for 3+
  const lines: string[][] = [[]];
  for (const w of words) {
    const cur = lines[lines.length - 1];
    if (cur.length && W([...cur, w]) > maxWidth) lines.push([w]);
    else cur.push(w);
  }
  if (lines.length > maxLines || lines.some((l) => W(l) > maxWidth)) return null;
  return lines.map((l) => l.join(" "));
};

export const fitText = (text: string, o: { maxWidth: number; maxLines: number; maxSize: number; minSize: number; weight: number }) => {
  // unbreakable units: a Latin run stays on one line, and "الـ"/"لـ" (tatweel) sticks to the next word
  const raw = noTashkeel(text).split(/\s+/).filter(Boolean);
  const words: string[] = [];
  raw.forEach((w, i) => {
    const prev = words[words.length - 1];
    const lastW = prev?.split(" ").pop() ?? "";
    const glue = prev !== undefined && (prev.endsWith("ـ") || prev === "و" || prev.endsWith(" و") || (isLatin(lastW) && isLatin(w) && !/[؟?!.,،…:;]$/.test(lastW) && prev.split(" ").filter(isLatin).length < 2));
    if (glue) words[words.length - 1] = `${prev} ${w}`;
    else words.push(w);
    void i;
  });
  const floor2 = Math.max(o.minSize, Math.round(o.maxSize * 0.7));
  for (let size = o.maxSize; size >= floor2; size -= 2) {
    const lines = wrap(words, size, o.weight, o.maxWidth, Math.min(2, o.maxLines));
    if (lines) return { size, lines };
  }
  for (let size = o.maxSize; size >= o.minSize; size -= 2) {
    const lines = wrap(words, size, o.weight, o.maxWidth, o.maxLines);
    if (lines) return { size, lines };
  }
  return { size: o.minSize, lines: wrap(words, o.minSize, o.weight, o.maxWidth, 99) ?? [words.join(" ")] };
};

// Auto-fit headline: explicit lines (RTL), Latin runs isolated, never wider than maxWidth.
export const FitText: React.FC<{
  text: string;
  maxWidth?: number;
  maxLines?: number;
  maxSize: number;
  minSize?: number;
  weight?: number;
  lineHeight?: number;
  color?: string;
  hi?: string[];
  hiStyle?: React.CSSProperties;
  style?: React.CSSProperties;
  lineStyle?: React.CSSProperties;
  name?: string;
  wordStyle?: (i: number) => React.CSSProperties; // i = word index in the whole text (for word-by-word reveals)
}> = ({ wordStyle, text, maxWidth = 740, maxLines = 2, maxSize, minSize = 40, weight = 1000, lineHeight = 1.32, color = C.text, hi, hiStyle, style, lineStyle, name }) => {
  const ready = useFontsReady();
  const fit0 = useMemo(
    () => (ready ? fitText(text, { maxWidth, maxLines, maxSize, minSize, weight }) : { size: minSize, lines: [text] }),
    [ready, text, maxWidth, maxLines, maxSize, minSize, weight],
  );
  // DOM correction: canvas can under-measure mixed runs; shrink until the real lines fit (sync, before paint)
  const [adj, setAdj] = useState(1);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!ready || !ref.current) return;
    // real outer width of each line: content overflow (scrollWidth) + borders (offsetWidth - clientWidth)
    const widest = Math.max(...Array.from(ref.current.children).map((c) => { const e = c as HTMLElement; return e.scrollWidth + (e.offsetWidth - e.clientWidth); }));
    if (widest > maxWidth + 1) setAdj((a) => a * (maxWidth / widest) * 0.995);
  });
  const fit = { lines: fit0.lines, size: Math.floor(fit0.size * adj) };
  return (
    <div ref={ref} data-check="text" data-name={name ?? text} style={{ display: "flex", flexDirection: "column", alignItems: "center", maxWidth, ...style }}>
      {fit.lines.map((l, i) => {
        const off = fit.lines.slice(0, i).reduce((a, x) => a + x.split(" ").length, 0);
        return (
        <div
          key={i}
          data-check="text-line"
          dir="rtl"
          style={{ fontFamily: FONT_AR, fontWeight: weight, fontSize: fit.size, lineHeight, color, whiteSpace: "nowrap", textAlign: "center", ...lineStyle }}
        >
          <Mixed text={l} hi={hi} hiStyle={hiStyle} styleOf={wordStyle ? (j) => wordStyle(off + j) : undefined} />
        </div>
        );
      })}
    </div>
  );
};

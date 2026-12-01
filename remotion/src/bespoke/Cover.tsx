// Reel cover (1080x1920 PNG still), fully local and deterministic: no Claude. The visual is one scene of the job,
// frozen at a settled time and drawn WITHOUT its texts (every T() key is blanked), placed in the cover's own frame.
// Everything that matters (title, logo, visual) stays inside the central SAFE box 1000x1300 (x 40..1040, y 310..1610):
// the profile grid crops 3:4 (y 240..1680) and the feed 4:5 (y 285..1635).
// The CoverProbe logs ONE "COVER_CHECK {json}" line: safe box, text overflow, line count, bidi order of the title.
import React, { useLayoutEffect, useRef, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, Freeze } from "remotion";
import { Mark } from "../brand/Mark";
import { Ground, Mixed } from "../brand/Kit";
import { C, FONT_AR, FONT_MONO, GRAD, ensureFonts, noTashkeel } from "../brand/tokens";
import { BespokeCtx } from "../kit/text";
import { SCENES } from "./gen/scenes";
import { Brief } from "./types";

export const SAFE = { l: 40, t: 310, r: 1040, b: 1610 };
export type CoverProps = {
  brief: Brief;
  title: string;            // 3..6 words, Darija, no harakat (checked before render)
  scene: string;            // scene id of the visual (S03…)
  at: number;               // seconds inside the scene (settled moment)
  hi?: string[];            // words of the title drawn in the accent colour
  handle: string;           // from brand/tokens.json
};

// the scene, frozen, with every visible text blanked (only the drawing stays)
const SceneArt: React.FC<{ brief: Brief; scene: string; at: number }> = ({ brief, scene, at }) => {
  const g = brief.segments.find((x) => x.id === scene);
  const Comp = SCENES[scene];
  if (!g || !Comp) throw new Error(`cover: scene ${scene} missing`);
  const blank = Object.fromEntries(Object.keys(brief.texts).map((k) => [k, ""]));
  const dur = g.e - g.s;
  return (
    <BespokeCtx.Provider value={{ texts: blank, words: brief.words, sceneStart: g.s }}>
      <Freeze frame={Math.round(Math.min(at, Math.max(0, dur - 0.1)) * 30)}>
        <Comp dur={dur} />
      </Freeze>
    </BespokeCtx.Provider>
  );
};

// "foreground" elements of a frozen scene: what the eye sees as objects (not layers, glows, blurred specks)
const foreground = (root: HTMLElement, frame: DOMRect, scale = 1) => {
  const out: Element[] = [];
  root.querySelectorAll<Element>("*").forEach((e) => {
    if (e instanceof SVGElement && !(e instanceof SVGSVGElement)) return;       // an svg counts as one object
    const r = e.getBoundingClientRect();
    if (r.width < 16 * scale || r.height < 16 * scale || r.width > 900 * scale || r.height > 1500 * scale) return;
    if (r.right < frame.left || r.left > frame.right || r.bottom < frame.top || r.top > frame.bottom) return;
    let o = 1;
    for (let x: Element | null = e; x && x !== root; x = x.parentElement) {
      const cs = getComputedStyle(x);
      if (cs.visibility === "hidden" || cs.display === "none" || /blur/.test(cs.filter)) return;
      o *= parseFloat(cs.opacity || "1");
    }
    if (o < 0.3) return;
    const cs = getComputedStyle(e);
    const paints = e instanceof SVGSVGElement || cs.backgroundImage !== "none" || !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor) ||
      parseFloat(cs.borderTopWidth) > 0 || cs.boxShadow !== "none" || e.tagName === "IMG";
    if (paints) out.push(e);
  });
  return out;
};

// the frozen scene (1080x1920) placed in the window: scaled and centred so ALL its foreground objects fill the window
// (big, in the middle, nothing cut). Measured once in the browser (deterministic: same DOM -> same numbers).
const Window: React.FC<{ w: number; h: number; brief: Brief; scene: string; at: number; fill?: number; style?: React.CSSProperties }> = ({ w, h, brief, scene, at, fill = 0.88, style }) => {
  const inner = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ s: number; x: number; y: number } | null>(null);
  const [handle] = useState(() => delayRender("cover-window"));
  useLayoutEffect(() => {
    (ensureFonts() ?? Promise.resolve()).then(() => document.fonts.ready).then(() => requestAnimationFrame(() => {
      const root = inner.current!;
      const base = root.getBoundingClientRect();
      let l = 1e9, t = 1e9, r = -1e9, b = -1e9;
      foreground(root, base).forEach((e) => {
        const q = e.getBoundingClientRect();
        l = Math.min(l, q.left - base.left); t = Math.min(t, q.top - base.top); r = Math.max(r, q.right - base.left); b = Math.max(b, q.bottom - base.top);
      });
      if (r < l) { l = 90; t = 600; r = 990; b = 1300; }          // nothing found: the usual visual band
      const s = Math.max(0.45, Math.min(1.8, Math.min((w * fill) / (r - l), (h * fill) / (b - t))));
      setFit({ s, x: w / 2 - ((l + r) / 2) * s, y: h / 2 - ((t + b) / 2) * s });
      continueRender(handle);
    }));
  }, []);
  return (
    <div data-cover="visual" data-scale={fit?.s ?? 1} style={{ position: "absolute", width: w, height: h, overflow: "hidden", background: C.bg, ...style }}>
      <div ref={inner} data-cover-scene="1" style={{ position: "absolute", left: 0, top: 0, width: 1080, height: 1920, transformOrigin: "0 0",
        transform: fit ? `translate(${fit.x}px, ${fit.y}px) scale(${fit.s})` : undefined }}>
        <SceneArt brief={brief} scene={scene} at={at} />
      </div>
    </div>
  );
};

// title: biggest size (step 4 px) that keeps it in maxLines lines inside its box; Latin runs isolated (Mixed)
const Title: React.FC<{ text: string; hi?: string[]; max: number; min: number; maxLines: number; maxH: number; width: number; style?: React.CSSProperties; box?: boolean }> = ({ text, hi = [], max, min, maxLines, maxH, width, style, box }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(max);
  const [handle] = useState(() => delayRender("cover-title"));
  useLayoutEffect(() => {
    (ensureFonts() ?? Promise.resolve()).then(() => document.fonts.ready).then(() => {
      const el = ref.current!;
      // 2 lines if the words allow it at a good size, else up to maxLines; always inside maxH
      const fits = (s: number, nl: number) => {
        el.style.fontSize = `${s}px`;
        const h = el.getBoundingClientRect().height;
        return Math.round(h / (s * 1.18)) <= nl && h <= maxH && el.scrollWidth <= el.clientWidth + 1;
      };
      let s = max;
      const two = Math.max(min, Math.round(max * 0.72));
      for (s = max; s > two && !fits(s, Math.min(2, maxLines)); s -= 4);
      if (!fits(s, Math.min(2, maxLines))) for (s = max; s > min && !fits(s, maxLines); s -= 4);
      setSize(s);
      continueRender(handle);
    });
  }, []);
  return (
    <div ref={ref} data-cover="title" data-max-lines={maxLines} data-max-h={maxH} dir="rtl"
      style={{ width, fontFamily: FONT_AR, fontWeight: 1000, fontSize: size, lineHeight: 1.18, color: C.text, textAlign: "center", textWrap: "balance", ...style }}>
      <Mixed text={text} hi={hi}
        hiStyle={box ? { background: C.accent, color: C.text, borderRadius: 14, padding: "0 0.16em", boxDecorationBreak: "clone" } : { color: C.accent }} />
    </div>
  );
};

const Brand: React.FC<{ handle: string; size?: number }> = ({ handle, size = 84 }) => (
  <div data-cover="logo" style={{ display: "flex", alignItems: "center", gap: 18, direction: "ltr" }}>
    <Mark size={size} id="cv" />
    <span style={{ fontFamily: FONT_MONO, fontWeight: 600, fontSize: 30, letterSpacing: 2, color: C.text }}>{handle}</span>
  </div>
);

// one design: logo row, title (60 px of free space all around it), the visual card under it
const LOGO_H = 84, CARD_TOP = 560, MARGIN = 60;
export const ReelCover: React.FC<CoverProps & { check?: boolean }> = ({ brief, title, scene, at, hi, handle, check }) => {
  ensureFonts();
  const t = noTashkeel(title);
  const W = SAFE.r - SAFE.l, H = SAFE.b - SAFE.t;
  const tTop = LOGO_H + MARGIN, tH = CARD_TOP - MARGIN - tTop;
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <Ground glow={[50, 30]} seed={11} />
      <div style={{ position: "absolute", left: SAFE.l, top: SAFE.t, width: W, height: H }}>
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: LOGO_H, display: "flex", justifyContent: "center", alignItems: "center" }}><Brand handle={handle} /></div>
        <div style={{ position: "absolute", top: tTop, left: MARGIN, right: MARGIN, height: tH, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Title text={t} hi={hi} max={150} min={72} maxLines={3} maxH={tH} width={W - 2 * MARGIN} />
        </div>
        <div data-cover-solid="1" style={{ position: "absolute", top: CARD_TOP, left: 0, width: W, height: H - CARD_TOP, borderRadius: 44, padding: 7, background: GRAD, boxShadow: "0 30px 90px rgba(255,79,26,0.28)" }}>
          <Window w={W - 14} h={H - CARD_TOP - 14} brief={brief} scene={scene} at={at} style={{ borderRadius: 38 }} />
        </div>
      </div>
      {check ? <CoverProbe /> : null}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- check
const CoverProbe: React.FC = () => {
  useLayoutEffect(() => {
    const h = delayRender("cover-probe");
    (ensureFonts() ?? Promise.resolve()).then(() => document.fonts.ready).then(() => requestAnimationFrame(() => requestAnimationFrame(() => {
      const issues: string[] = [];
      const info: Record<string, unknown> = {};
      const box = (e: Element) => e.getBoundingClientRect();
      const inside = (name: string, e: Element) => {
        const r = box(e);
        if (r.left < SAFE.l - 1 || r.top < SAFE.t - 1 || r.right > SAFE.r + 1 || r.bottom > SAFE.b + 1)
          issues.push(`${name} out of the safe box: ${Math.round(r.left)},${Math.round(r.top)} -> ${Math.round(r.right)},${Math.round(r.bottom)}`);
      };
      for (const k of ["title", "logo", "visual"]) {
        const els = document.querySelectorAll(`[data-cover=${k}]`);
        if (!els.length) issues.push(`${k} missing`);
        els.forEach((e) => inside(k, e));
      }
      // visual: no object cut by the card edge
      document.querySelectorAll<HTMLElement>("[data-cover=visual]").forEach((win) => {
        const wr = box(win);
        const root = win.querySelector<HTMLElement>("[data-cover-scene]")!;
        const sc = Number(win.dataset.scale || 1);
        let n = 0;
        foreground(root, root.getBoundingClientRect(), sc).forEach((e) => {
          const r = box(e);
          if (r.right <= wr.left || r.left >= wr.right || r.bottom <= wr.top || r.top >= wr.bottom) return;   // not seen
          if (r.left < wr.left - 1 || r.right > wr.right + 1 || r.top < wr.top - 1 || r.bottom > wr.bottom + 1) {
            if (n++ < 3) issues.push(`visual object cut by the card edge: ${Math.round(r.left)},${Math.round(r.top)} -> ${Math.round(r.right)},${Math.round(r.bottom)}`);
          }
        });
        info.visual_scale = Math.round(sc * 100) / 100;
      });
      const title = document.querySelector<HTMLElement>("[data-cover=title]");
      if (title) {
        const fs = parseFloat(getComputedStyle(title).fontSize);
        const lines = Math.round(box(title).height / (fs * 1.18));
        info.font_px = fs; info.lines = lines;
        if (lines > Number(title.dataset.maxLines)) issues.push(`title has ${lines} lines (max ${title.dataset.maxLines})`);
        if (title.scrollWidth > title.clientWidth + 1) issues.push("title overflows its width");
        if (box(title).height > Number(title.dataset.maxH) + 1) issues.push(`title too tall: ${Math.round(box(title).height)} > ${title.dataset.maxH}`);
        // every word piece inside the title box, and never under the logo
        const logo = document.querySelector("[data-cover=logo]");
        const lr = logo ? box(logo) : null;
        const tr = box(title);
        const pieces = Array.from(title.querySelectorAll<HTMLElement>("[data-bidi]"));
        pieces.forEach((p) => {
          const r = box(p);
          if (r.left < tr.left - 2 || r.right > tr.right + 2) issues.push(`word "${p.textContent}" cut`);
          document.querySelectorAll("[data-cover-solid]").forEach((v) => {
            const q = box(v);
            if (r.right > q.left && r.left < q.right && r.bottom > q.top + 4 && r.top < q.bottom) issues.push(`word "${p.textContent}" over the visual card`);
          });
          if (lr && r.right > lr.left && r.left < lr.right && r.bottom > lr.top && r.top < lr.bottom) issues.push(`word "${p.textContent}" under the logo`);
        });
        // 60 px of free space around the title words (safe box sides, logo, visual card)
        if (pieces.length) {
          const u = pieces.map(box).reduce((a, r) => ({ left: Math.min(a.left, r.left), right: Math.max(a.right, r.right), top: Math.min(a.top, r.top), bottom: Math.max(a.bottom, r.bottom) }), { left: 1e9, right: -1e9, top: 1e9, bottom: -1e9 });
          const card = document.querySelector("[data-cover-solid]");
          const gaps: [string, number][] = [["left", u.left - SAFE.l], ["right", SAFE.r - u.right]];
          if (lr) gaps.push(["logo", u.top - lr.bottom]);
          if (card) gaps.push(["card", box(card).top - u.bottom]);
          info.margins = Object.fromEntries(gaps.map(([k, v]) => [k, Math.round(v)]));
          gaps.forEach(([k, v]) => { if (v < 59) issues.push(`title margin ${k} ${Math.round(v)} px < 60`); });
        }
        // bidi: on each line, Arabic words / runs read right -> left in script order; inside one Latin run, left -> right
        type P = { i: number; run: Element | null; cx: number; cy: number; t: string };
        const ps: P[] = pieces.map((p) => {
          const r = box(p);
          const kind = p.dataset.bidi;
          return { i: Number(p.dataset.i) + (kind === "punct" ? 0.5 : kind === "prefix" ? -0.5 : 0), run: kind === "latin" ? p.parentElement : null, cx: (r.left + r.right) / 2, cy: (r.top + r.bottom) / 2, t: p.textContent || "" };
        });
        for (const a of ps) for (const b of ps) {
          if (a.i >= b.i || Math.abs(a.cy - b.cy) > 10) continue;     // a before b in the text, same line
          const sameRun = a.run && a.run === b.run;
          if (sameRun ? a.cx > b.cx : a.cx < b.cx) issues.push(`bidi: "${a.t}" / "${b.t}" in the wrong order`);
        }
        info.text = title.textContent;
      }
      console.log("COVER_CHECK " + JSON.stringify({ ok: issues.length === 0, issues: [...new Set(issues)], ...info }));
      continueRender(h);
    })));
  }, []);
  return null;
};

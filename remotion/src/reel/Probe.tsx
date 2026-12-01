import { useLayoutEffect } from "react";
import { continueRender, delayRender, useCurrentFrame } from "remotion";
import { T, ensureFonts } from "../brand/tokens";

// Layout check (only when plan.check is set). Measures every [data-check] element after layout and logs
// one "LAYOUT_CHECK {json}" line; scripts/check-layout.mjs collects it and fails on problems.
// Rules: text/caption inside the safe zone; FitText lines not wider than their box; caption <= 2 rows;
// no overlap between visible text, captions and blocks (unless one contains the other).
const TOL = 6;

const effOpacity = (el: Element | null): number => {
  let o = 1;
  while (el && el instanceof HTMLElement) {
    o *= parseFloat(getComputedStyle(el).opacity || "1");
    el = el.parentElement;
  }
  return o;
};

export const LayoutProbe: React.FC = () => {
  const frame = useCurrentFrame();
  useLayoutEffect(() => {
    const h = delayRender("layout-probe");
    const fontsIn = (ensureFonts() ?? Promise.resolve()).then(() => document.fonts.ready);
    fontsIn.then(() => requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const safe = { l: T.safe.left, r: 1080 - T.safe.right, t: T.safe.top, b: 1920 - T.safe.bottom };
        const els = Array.from(document.querySelectorAll<HTMLElement>("[data-check]")).filter((e) => effOpacity(e) >= 0.5);
        const box = (e: HTMLElement) => e.getBoundingClientRect();
        const name = (e: HTMLElement) => `${e.dataset.check}:${(e.dataset.name ?? e.textContent ?? "").slice(0, 40)}`;
        const issues: string[] = [];
        for (const e of els) {
          const r = box(e);
          const kind = e.dataset.check!;
          if (kind === "text" || kind === "text-line" || kind === "caption") {
            if (r.left < safe.l - TOL || r.right > safe.r + TOL || r.top < safe.t - TOL || r.bottom > safe.b + TOL)
              issues.push(`outside safe zone ${name(e)} [${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}]`);
          }
          if (kind === "text-line") {
            const parent = e.parentElement!.getBoundingClientRect();
            if (r.width > parent.width + 2) issues.push(`overflow ${name(e)} ${Math.round(r.width)}>${Math.round(parent.width)}`);
          }
          if (kind === "caption") {
            const lh = parseFloat(getComputedStyle(e).lineHeight);
            if (r.height > lh * 2 * (r.height / e.offsetHeight) + 4) issues.push(`caption > 2 rows ${name(e)}`);
          }
        }
        // empty frame: something besides the caption must be on screen
        const content = els.filter((e) => e.dataset.check !== "caption");
        if (!content.length) issues.push("empty frame: only captions (or nothing) visible");
        // overlaps: text-line / caption / block (skip FitText wrappers: their lines are checked)
        const pool = els.filter((e) => e.dataset.check !== "text" || !e.querySelector("[data-check=text-line]"));
        for (let i = 0; i < pool.length; i++)
          for (let j = i + 1; j < pool.length; j++) {
            const a = pool[i], b = pool[j];
            if (a.contains(b) || b.contains(a)) continue;
            if (a.dataset.check === "block" && b.dataset.check === "block") continue;
            const A = box(a), B = box(b);
            const w = Math.min(A.right, B.right) - Math.max(A.left, B.left);
            const hh = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top);
            if (w > TOL && hh > TOL) issues.push(`overlap ${name(a)} <> ${name(b)} (${Math.round(w)}x${Math.round(hh)})`);
          }
        console.log("LAYOUT_CHECK " + JSON.stringify({ frame, issues }));
        continueRender(h);
      }),
    ));
  }, [frame]);
  return null;
};

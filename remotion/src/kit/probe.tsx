// Layout probe for bespoke / prototype reels (used by the check scripts). See ProtoReel for the original.
import React, { useLayoutEffect } from "react";
import { continueRender, delayRender, useCurrentFrame } from "remotion";
import { ensureFonts } from "../brand/tokens";
import { CAPTION_LIMIT } from "./camera";

// Probe: every visual tagged data-proto="v" must end 60 px above the top of the captions (limit 1270 when no caption
// is on screen). During camera dives (transition windows) the screen-space mask hides what crosses the line: those
// frames report "masked" instead of failing. Logs one "PROTO_CHECK {json}" line per frame.
const effOpacity = (el: Element | null) => {
  let o = 1;
  while (el && el instanceof HTMLElement) {
    o *= parseFloat(getComputedStyle(el).opacity || "1");
    el = el.parentElement;
  }
  return o;
};
export const Probe: React.FC<{ dive: boolean }> = ({ dive }) => {
  const frame = useCurrentFrame();
  useLayoutEffect(() => {
    const h = delayRender("proto-probe");
    (ensureFonts() ?? Promise.resolve()).then(() => document.fonts.ready).then(() =>
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const cap = document.querySelector<HTMLElement>("[data-check=caption]");
        const capTop = cap ? cap.getBoundingClientRect().top : Infinity;
        const limit = Math.min(CAPTION_LIMIT, capTop - 60);
        const over: string[] = [];
        document.querySelectorAll<HTMLElement>("[data-proto=v]").forEach((e) => {
          if (effOpacity(e) < 0.3) return;
          const r = e.getBoundingClientRect();
          if (r.bottom > limit + 2 && r.top < 1920 && r.right > 0 && r.left < 1080) over.push(`${(e.textContent || e.firstElementChild?.tagName || "el").slice(0, 24)} bottom ${Math.round(r.bottom)} > ${Math.round(limit)}`);
        });
        // harness blocks (EndCard, data-check="block"): every child stays above the caption limit and never touches the
        // caption box (the block itself spans the frame, so its children are measured)
        const capBox = cap && effOpacity(cap) >= 0.3 ? cap.getBoundingClientRect() : null;
        document.querySelectorAll<HTMLElement>("[data-check=block]").forEach((blk) => {
          Array.from(blk.children).forEach((ch) => {
            if (effOpacity(ch) < 0.3) return;
            const r = ch.getBoundingClientRect();
            if (r.height < 1) return;
            const name = `${blk.dataset.name || "block"} ${(ch.textContent || ch.tagName).trim().slice(0, 16)}`;
            if (r.bottom > CAPTION_LIMIT + 2) over.push(`${name} bottom ${Math.round(r.bottom)} > ${CAPTION_LIMIT}`);
            if (capBox && r.bottom > capBox.top && r.top < capBox.bottom && r.right > capBox.left && r.left < capBox.right) over.push(`${name} overlaps the captions`);
          });
        });
        // text inside visuals: never clipped by its containers, never covered by list rows or by another text
        type R = { l: number; t: number; r: number; b: number };
        const rect = (e: Element): R => { const x = e.getBoundingClientRect(); return { l: x.left, t: x.top, r: x.right, b: x.bottom }; };
        const inter = (a: R, b: R): R => ({ l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b) });
        const area = (a: R) => Math.max(0, a.r - a.l) * Math.max(0, a.b - a.t);
        const clipOf = (e: Element): R => {
          let v: R = { l: -1e5, t: -1e5, r: 1e5, b: 1e5 };
          for (let p = e.parentElement; p; p = p.parentElement) {
            const cs = getComputedStyle(p);
            const q = rect(p);
            const isFrame = q.l <= 0 && q.t <= 0 && q.r >= 1080 && q.b >= 1920; // the frame itself: camera moves may leave things off-screen
            if (!isFrame && (cs.overflow === "hidden" || cs.overflowX === "hidden" || cs.overflowY === "hidden" || cs.clipPath !== "none")) v = inter(v, q);
          }
          return v;
        };
        const texts = Array.from(document.querySelectorAll<HTMLElement>("[data-proto-text]")).filter((e) => effOpacity(e) >= 0.3);
        const rows = Array.from(document.querySelectorAll<HTMLElement>("[data-proto-ui]")).filter((e) => effOpacity(e) >= 0.3);
        const textIssues: string[] = [];
        texts.forEach((e, i) => {
          const r = rect(e), vis = inter(r, clipOf(e));
          const name = (e.textContent || "").slice(0, 24);
          if (area(r) > 0 && area(vis) < area(r) - 2) {
            let who = "";
            for (let p = e.parentElement; p; p = p.parentElement) {
              const cs = getComputedStyle(p);
              const qq = rect(p);
              const frameBox = qq.l <= 0 && qq.t <= 0 && qq.r >= 1080 && qq.b >= 1920;
              if (!frameBox && (cs.overflow === "hidden" || cs.clipPath !== "none") && area(inter(r, rect(p))) < area(r) - 2) {
                const q = rect(p);
                who = `${p.tagName.toLowerCase()}${p.dataset.protoClip ? "[list]" : ""} ${Math.round(q.r - q.l)}x${Math.round(q.b - q.t)} at ${Math.round(q.l)},${Math.round(q.t)}`;
                break;
              }
            }
            textIssues.push(`text clipped: "${name}" (${Math.round((100 * area(vis)) / area(r))}% visible, by ${who})`);
          }
          rows.forEach((w) => {
            if (w.contains(e) || e.contains(w)) return;
            const o = area(inter(vis, inter(rect(w), clipOf(w))));
            if (o > 4) textIssues.push(`text covered by a list row: "${name}" (${Math.round(o)} px²)`);
          });
          texts.slice(i + 1).forEach((f) => {
            if (f.contains(e) || e.contains(f)) return;
            const o = area(inter(vis, inter(rect(f), clipOf(f))));
            if (o > 4) textIssues.push(`texts overlap: "${name}" / "${(f.textContent || "").slice(0, 24)}"`);
          });
        });
        // KIT rule 9: a text never overlaps a visual, unless it is inside it (a label in a node)
        const visuals = Array.from(document.querySelectorAll<HTMLElement>("[data-proto=v]")).filter((v) => effOpacity(v) >= 0.3);
        texts.forEach((e) => {
          if (e.dataset.protoText === "ui") return;
          const r = rect(e), vis = inter(r, clipOf(e));
          visuals.forEach((v) => {
            if (v.contains(e) || e.contains(v)) return;
            const o = area(inter(vis, rect(v)));
            if (o > Math.max(400, 0.03 * area(r))) textIssues.push(`text over a visual: "${(e.textContent || "").slice(0, 24)}" / ${(v.firstElementChild?.tagName || "el").toLowerCase()} (${Math.round(o)} px²)`);
          });
        });
        // text safe zones (REEL_SPEC + Instagram UI): top 250, sides 60, right column (x > 930) below y 880
        texts.forEach((e) => {
          if (e.dataset.protoText === "ui") return; // text drawn inside a device screen: clipping/overlap only
          const r = rect(e);
          if (r.r < 0 || r.l > 1080 || r.b < 0 || r.t > 1920) return; // off screen (camera move)
          const name = (e.textContent || "").slice(0, 24);
          if (r.t < 250 - 2 || r.l < 60 - 2 || r.r > 1020 + 2 || (r.b > 880 && r.r > 930 + 2)) textIssues.push(`text outside safe zone: "${name}" [${Math.round(r.l)},${Math.round(r.t)},${Math.round(r.r)},${Math.round(r.b)}]`);
        });
        const all = [...over, ...textIssues];
        console.log("PROTO_CHECK " + JSON.stringify({ frame, limit: Math.round(limit), capTop: Math.round(capTop), dive, issues: dive ? [] : all, masked: dive ? all : [] }));
        continueRender(h);
      })),
    );
  }, [frame, dive]);
  return null;
};


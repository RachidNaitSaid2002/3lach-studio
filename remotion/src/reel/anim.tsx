import React, { createContext, useContext } from "react";
import { spring, useCurrentFrame, useVideoConfig } from "remotion";
import { T } from "../brand/tokens";
import { Line, Ref, refTime } from "./types";

// Scene context: scene start (global seconds) + lines, so scenes can time things to spoken words.
export const SceneCtx = createContext<{ t0: number; lines: Line[]; dur: number }>({ t0: 0, lines: [], dur: 1 });

export const useScene = () => {
  const ctx = useContext(SceneCtx);
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = f / fps; // scene-local seconds
  const at = (r: Ref) => refTime(ctx.lines, r) - ctx.t0; // scene-local seconds of a spoken word
  const pr = (start: number, cfg = T.motion.spring) => spring({ frame: Math.round((t - start) * fps), fps, config: cfg });
  return { ...ctx, f, fps, t, at, pr };
};

// focus-pull entrance (blur -> sharp, small rise)
export const enter = (p: number, dist = 40): React.CSSProperties => ({
  opacity: Math.min(1, p * 1.4),
  transform: `translateY(${(1 - p) * dist}px) scale(${0.96 + 0.04 * p})`,
  filter: p < 0.98 ? `blur(${(1 - p) * 14}px)` : undefined,
});

export const pop = (p: number): React.CSSProperties => ({
  opacity: Math.min(1, p * 2),
  transform: `scale(${0.6 + 0.4 * p})`,
});

import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";

// Virtual camera over a scene canvas. One main move per scene + optional shakes (scene-local seconds).
// Deterministic: shake uses fixed sine mixes, no randomness.
export const Camera: React.FC<{
  move?: string;
  dur: number; // frames
  shakes?: { t: number; amp: number }[];
  children: React.ReactNode;
}> = ({ move = "drift", dur, shakes = [], children }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = interpolate(f, [0, Math.max(1, dur)], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.sin) });
  let s = 1, x = 0, y = 0, r = 0;
  switch (move) {
    case "pushIn": s = 1 + 0.045 * p; break;
    case "pullOut": s = 1.05 - 0.05 * p; break;
    case "panUp": y = 18 - 36 * p; s = 1.02; break;
    case "panDown": y = -18 + 36 * p; s = 1.02; break;
    case "drift": s = 1.01 + 0.025 * p; x = -8 + 16 * p; r = -0.3 + 0.6 * p; break;
  }
  for (const sh of shakes) {
    const dt = f / fps - sh.t;
    if (dt >= 0 && dt < 0.5) {
      const k = sh.amp * Math.exp(-dt * 9);
      x += k * Math.sin(dt * 95);
      y += k * 0.7 * Math.sin(dt * 71 + 1.3);
      r += k * 0.02 * Math.sin(dt * 60);
    }
  }
  return (
    <AbsoluteFill style={{ transform: `translate(${x}px, ${y}px) scale(${s}) rotate(${r}deg)`, transformOrigin: "50% 42%" }}>
      {children}
    </AbsoluteFill>
  );
};

// Parallax layer: moves with depth relative to the camera progress.
export const Layer: React.FC<{ depth: number; dur: number; children: React.ReactNode; style?: React.CSSProperties }> = ({
  depth,
  dur,
  children,
  style,
}) => {
  const f = useCurrentFrame();
  const p = f / Math.max(1, dur);
  return <AbsoluteFill style={{ transform: `translateY(${(0.5 - p) * 60 * depth}px)`, ...style }}>{children}</AbsoluteFill>;
};

// Whip transition wrapper: vertical whip in (first frames) and out (last frames) with motion blur.
export const Whip: React.FC<{ dur: number; inF?: number; outF?: number; children: React.ReactNode; first?: boolean }> = ({
  dur,
  inF = 6,
  outF = 6,
  first,
  children,
}) => {
  const f = useCurrentFrame();
  const a = first ? 1 : interpolate(f, [0, inF], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  const b = outF > 0 ? interpolate(f, [dur - outF, dur], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.in(Easing.cubic) }) : 0;
  const y = (1 - a) * 1400 - b * 1400;
  const blur = (1 - a) * 40 + b * 40;
  return (
    <AbsoluteFill style={{ transform: `translateY(${y}px) scaleY(${1 + (1 - a + b) * 0.25})`, filter: blur > 0.5 ? `blur(${blur}px)` : undefined }}>
      {children}
    </AbsoluteFill>
  );
};

// Scene-to-scene transitions used by the harness (and available to scenes).
import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";

const cl = { extrapolateLeft: "clamp" as const, extrapolateRight: "clamp" as const };

// the next scene opens through a growing circle at (x, y) (e.g. the keyhole / lens / screen of the previous one)
export const Iris: React.FC<{ from: number; dur: number; x?: number; y?: number; children: React.ReactNode }> = ({ from, dur, x = 540, y = 960, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const r = interpolate(frame / fps, [from, from + dur], [0, 1250], cl);
  return <AbsoluteFill style={{ clipPath: `circle(${r}px at ${x}px ${y}px)` }}>{children}</AbsoluteFill>;
};

// short cross-dissolve on a matched element (both scenes draw the same thing at the same place)
export const Match: React.FC<{ at: number; dur: number; children: React.ReactNode }> = ({ at, dur, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return <AbsoluteFill style={{ opacity: interpolate(frame / fps, [at, at + dur], [0, 1], cl) }}>{children}</AbsoluteFill>;
};

import React, { createContext, useContext } from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";

// Virtual camera: piecewise keyframes {t (scene seconds), x, y (world point at screen centre), z (zoom), r (deg)}.
// Layers move with a depth factor -> parallax (far 0.25, mid 0.6, near 1, fore 1.35).
export type Key = { t: number; x: number; y: number; z: number; r?: number; ease?: (n: number) => number };
export type Cam = { x: number; y: number; z: number; r: number };
const EASE = Easing.bezier(0.45, 0, 0.15, 1);

export const camAt = (t: number, keys: Key[]): Cam => {
  if (t <= keys[0].t) return { x: keys[0].x, y: keys[0].y, z: keys[0].z, r: keys[0].r ?? 0 };
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (t <= b.t) {
      const p = (b.ease ?? EASE)((t - a.t) / Math.max(1e-6, b.t - a.t));
      return { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, z: a.z * Math.pow(b.z / a.z, p), r: (a.r ?? 0) + ((b.r ?? 0) - (a.r ?? 0)) * p };
    }
  }
  const l = keys[keys.length - 1];
  return { x: l.x, y: l.y, z: l.z, r: l.r ?? 0 };
};

// deterministic camera shake: decaying sines, no randomness
export const shake = (t: number, hits: number[], amp = 18): [number, number, number] => {
  let x = 0, y = 0, r = 0;
  for (const h of hits) {
    const d = t - h;
    if (d >= 0 && d < 0.45) {
      const k = amp * Math.exp(-d * 10);
      x += k * Math.sin(d * 92);
      y += k * 0.7 * Math.sin(d * 71 + 1.1);
      r += k * 0.025 * Math.sin(d * 57);
    }
  }
  return [x, y, r];
};

const CamCtx = createContext<Cam & { sx: number; sy: number; sr: number }>({ x: 540, y: 960, z: 1, r: 0, sx: 0, sy: 0, sr: 0 });

export const World: React.FC<{ keys: Key[]; hits?: number[]; amp?: number; children: React.ReactNode }> = ({ keys, hits = [], amp, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const c = camAt(t, keys);
  const [sx, sy, sr] = shake(t, hits, amp);
  return <CamCtx.Provider value={{ ...c, sx, sy, sr }}>{children}</CamCtx.Provider>;
};

// A layer of the world. depth 1 = follows the camera exactly; < 1 = farther (moves less, zooms less).
// Captions start at y 1330; visuals must end 60 px above (owner rule). Visual layers (depth >= 0.6) are masked in
// SCREEN space below this line, so even camera dives never cover the captions. The far background is not masked.
export const CAPTION_LIMIT = 1270;
const MASK = `linear-gradient(to bottom, #000 0px, #000 ${CAPTION_LIMIT - 40}px, transparent ${CAPTION_LIMIT}px)`;

export const Layer: React.FC<{ depth: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ depth, children, style }) => {
  const c = useContext(CamCtx);
  const z = Math.pow(c.z, depth);
  const tx = 540 - (540 + (c.x - 540) * depth) * z;
  const ty = 960 - (960 + (c.y - 960) * depth) * z;
  const inner = (
    <AbsoluteFill style={{ transformOrigin: "0 0", translate: `${tx + c.sx * depth}px ${ty + c.sy * depth}px`, scale: String(z), rotate: `${c.r + c.sr}deg`, ...style }}>
      {children}
    </AbsoluteFill>
  );
  return depth >= 0.6 ? <AbsoluteFill data-mask-bottom={CAPTION_LIMIT} style={{ maskImage: MASK, WebkitMaskImage: MASK }}>{inner}</AbsoluteFill> : inner;
};

export const useT = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return frame / fps;
};

// spring-like progress for an event at time `at` (scene seconds)
export const rise = (t: number, at: number, dur = 0.45) =>
  interpolate(t, [at, at + dur], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.bezier(0.16, 1, 0.3, 1) });
export const springIn = (t: number, at: number, dur = 0.6) =>
  interpolate(t, [at, at + dur], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.spring({ damping: 11, mass: 0.6, stiffness: 180 }) });

// Library mode (no Claude): a closed set of kit scenes driven by text keys and word ids only. The runner writes one
// tiny file per segment (S03.tsx -> <LibSteps …/>), which goes through the same lint + probe as bespoke scenes.
import React from "react";
import { AbsoluteFill, interpolate } from "remotion";
import { World, Layer, useT, rise, springIn } from "./camera";
import { AppUI, Character, Desktop, FarLayer, ForeSpecks, Laptop, Phone, Vault, WarnBadge } from "./art";
import { Car, DocCard, EntityNode, Gauge, Money, SpeedLines } from "./art2";
import { Txt, useTexts } from "./text";
import { useWord } from "./timing";
import { C, GRAD } from "../brand/tokens";

type Base = { dur: number; at: string[] };

// slow orbit rings: motion without meaning (never a logo, never a claim)
const Rings: React.FC<{ t: number; size: number; p?: number }> = ({ t, size, p = 1 }) => (
  <svg width={size} height={size} viewBox="-100 -100 200 200" style={{ overflow: "visible", opacity: p }}>
    {[88, 64, 40].map((r, i) => (
      <circle key={r} r={r} fill="none" stroke={i === 1 ? C.accent : "rgba(255,255,255,0.14)"} strokeWidth={i === 1 ? 1.6 : 1}
        strokeDasharray={`${r * 0.9} ${r * 0.5}`} transform={`rotate(${(i % 2 ? -1 : 1) * t * (14 + i * 9)})`} />
    ))}
    <circle r={10} fill={C.accent} opacity={0.85} />
  </svg>
);

// deco moves with the camera (parallax, zoom, shake); children (texts, steps, nodes) stay in screen space so the
// camera zoom never pushes a text out of the safe zone
// Layout of every library scene (never depends on how long the approved text is):
//   title band  y 300 … 740  -> texts, font size chosen from the text length (≤ 4 lines)
//   visual band y 780 … 1240 -> deco; the camera zoom is small (≤ 1.06) so the deco never climbs into the title band
const BAND_TOP = 300, VIS_TOP = 780;
const fitSize = (text: string, base: number) => {
  const n = [...text].length;
  return n <= 22 ? base : n <= 40 ? Math.min(base, 72) : n <= 64 ? Math.min(base, 60) : n <= 96 ? Math.min(base, 50) : 44;
};
const useFit = () => {
  const T = useTexts();
  return (k: string, base: number) => fitSize(T(k), base);
};
const Bg: React.FC<{ t: number; dur: number; hits: number[]; deco?: React.ReactNode; children?: React.ReactNode; z?: [number, number] }> = ({ t, dur, hits, deco, children, z = [1, 1.05] }) => (
  <AbsoluteFill style={{ background: C.bg }}>
    <World keys={[{ t: 0, x: 540, y: 1010, z: z[0] }, { t: Math.max(0.1, dur), x: 548, y: 1000, z: z[1] }]} hits={hits} amp={6}>
      <Layer depth={0.25}><FarLayer /></Layer>
      <Layer depth={1}>{deco}</Layer>
      <Layer depth={1.35}><ForeSpecks t={t} /></Layer>
    </World>
    <AbsoluteFill>{children}</AbsoluteFill>
  </AbsoluteFill>
);

const Center: React.FC<{ top: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ top, children, style }) => (
  <div style={{ position: "absolute", left: 110, right: 110, top, display: "flex", justifyContent: "center", textAlign: "center", ...style }}>{children}</div>
);

export const LibHook: React.FC<Base & { k: string }> = ({ dur, at, k }) => {
  const t = useT();
  const w = useWord();
  const a = w(at[0]);
  const fit = useFit();
  return (
    <Bg t={t} dur={dur} hits={[a]} z={[1.02, 1.06]} deco={<div data-proto="v" style={{ position: "absolute", left: 540, top: 1010, translate: "-50% -50%", scale: String(0.85 + 0.15 * springIn(t, 0)) }}><Rings t={t} size={420} /></div>}>
      <Center top={BAND_TOP} style={{ opacity: 0.6 + 0.4 * rise(t, 0, 0.35), translate: `0 ${(1 - rise(t, 0, 0.5)) * 30}px` }}><Txt k={k} size={fit(k, 84)} /></Center>
    </Bg>
  );
};

export const LibStatement: React.FC<Base & { k?: string; ents?: string[] }> = ({ dur, at, k, ents = [] }) => {
  const t = useT();
  const w = useWord();
  const a = w(at[0]);
  const e = ents.slice(0, 3);
  // right edge of every node + label stays left of x 930 (Instagram buttons column below y 880)
  const xs = e.length === 1 ? [540] : e.length === 2 ? [320, 740] : [210, 480, 750];
  const lw = e.length === 3 ? 240 : 300;
  const fit = useFit();
  return (
    <Bg t={t} dur={dur} hits={[a]} deco={e.length === 0 ? <div data-proto="v" style={{ position: "absolute", left: 540, top: 1010, translate: "-50% -50%" }}><Rings t={t} size={420} p={0.9} /></div> : null}>
      {e.map((key, i) => {
        const at2 = w(at[Math.min(at.length - 1, Math.floor(((i + 1) * at.length) / (e.length + 2)))]);
        const p = springIn(t, at2);
        return (
          <div key={key} data-proto="v" style={{ position: "absolute", left: xs[i], top: VIS_TOP, translate: "-50% 0", scale: String(0.4 + 0.6 * p), opacity: Math.max(i === 0 ? 0.7 : 0, p), display: "flex", flexDirection: "column", alignItems: "center", gap: 22, width: lw }}>
            <EntityNode size={170} tone={i === 0 ? "accent" : "neutral"}><div style={{ width: 46, height: 46, borderRadius: "50%", background: GRAD }} /></EntityNode>
            <Txt k={key} size={fit(key, 40)} style={{ textAlign: "center" }} />
          </div>
        );
      })}
      {k ? <Center top={BAND_TOP} style={{ opacity: rise(t, a, 0.4) }}><Txt k={k} size={fit(k, 68)} /></Center> : null}
    </Bg>
  );
};

export const LibSteps: React.FC<Base & { items: string[] }> = ({ dur, at, items }) => {
  const t = useT();
  const w = useWord();
  const n = Math.min(4, items.length);
  const ts = items.slice(0, n).map((_, i) => w(at[Math.min(at.length - 1, Math.floor((i * at.length) / n))]));
  const fit = useFit();
  const gap = n <= 2 ? 300 : 220;
  const top = 380;
  const isz = Math.min(...items.slice(0, n).map((k) => fit(k, 56)));
  return (
    <Bg t={t} dur={dur} hits={ts}>
      <div data-proto="v" style={{ position: "absolute", left: 900, top, width: 8, borderRadius: 4, background: GRAD,
        height: interpolate(t, [ts[0], ts[n - 1] + 0.5], [0, gap * (n - 1)], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) }} />
      {items.slice(0, n).map((key, i) => {
        const p = rise(t, ts[i], 0.45);
        return (
          <React.Fragment key={key}>
            <div data-proto="v" style={{ position: "absolute", left: 904, top: top + i * gap, width: 44, height: 44, translate: "-50% -50%", borderRadius: "50%", background: p > 0.5 ? C.accent : "#2E2C36", scale: String(0.5 + 0.5 * springIn(t, ts[i])) }} />
            <div style={{ position: "absolute", left: 110, width: 720, top: top + i * gap - 40, opacity: p, translate: `${(1 - p) * 40}px 0` }}><Txt k={key} size={isz} /></div>
          </React.Fragment>
        );
      })}
    </Bg>
  );
};

export const LibQuestion: React.FC<Base & { small?: string; big: string }> = ({ dur, at, small, big }) => {
  const t = useT();
  const w = useWord();
  const a = w(at[Math.min(at.length - 1, Math.floor(at.length / 3))]);
  const fit = useFit();
  // small + big share the title band: small is one short line, big gets what is left
  const sz = small ? fit(small, 46) : 0;
  const bigTop = small ? BAND_TOP + Math.ceil(sz * 1.25 * Math.min(2, Math.ceil([...useTexts()(small)].length / 30))) + 24 : BAND_TOP + 40;
  return (
    <Bg t={t} dur={dur} hits={[a]} deco={<div data-proto="v" style={{ position: "absolute", left: 540, top: 1020, translate: "-50% -50%" }}><Rings t={t} size={400} /></div>}>
      {small ? <Center top={BAND_TOP} style={{ opacity: 0.6 + 0.4 * rise(t, 0, 0.4) }}><Txt k={small} size={sz} color="rgba(242,237,230,0.8)" /></Center> : null}
      <Center top={bigTop} style={{ opacity: rise(t, a, 0.4), scale: String(0.9 + 0.1 * springIn(t, a)) }}><Txt k={big} size={Math.min(fit(big, 84), small ? 64 : 84)} /></Center>
    </Bg>
  );
};

// no on-screen text (CaptionOnly): motion only, the captions carry the words
export const LibAmbient: React.FC<{ dur: number }> = ({ dur }) => {
  const t = useT();
  return (
    <Bg t={t} dur={dur} hits={[]} z={[1.15, 1]} deco={<div data-proto="v" style={{ position: "absolute", left: 540, top: 820, translate: "-50% -50%" }}><Rings t={t} size={640} p={0.8} /></div>} />
  );
};

// ---------------------------------------------------------------- LibScene (library v2): one subject, one short label
// kind = a drawn subject chosen by the runner from the words said in the segment (closed list), or a neutral motif
// when nothing fits (never rings). The runner never puts the same kind in two scenes in a row, nor in more than 2.
export type LibKind = "phone" | "laptop" | "desktop" | "lock" | "warn" | "money" | "car" | "gauge" | "doc" | "person" | "nodes" | "tiles" | "bars" | "beams";

const Tiles: React.FC<{ t: number }> = ({ t }) => (
  <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 64px)", gap: 18 }}>
    {Array.from({ length: 20 }, (_, i) => {
      const ph = Math.sin(t * 2.2 - (i % 5) * 0.6 - Math.floor(i / 5) * 0.9);
      return <div key={i} style={{ width: 64, height: 64, borderRadius: 14, background: ph > 0.55 ? GRAD : "#24222C", opacity: 0.55 + 0.45 * Math.max(0, ph) }} />;
    })}
  </div>
);
// neutral: three stacked cards sliding (never a chart: no values, no axis)
const BarsMotif: React.FC<{ t: number }> = ({ t }) => (
  <div style={{ position: "relative", width: 560, height: 340 }}>
    {[0, 1, 2].map((i) => (
      <div key={i} style={{ position: "absolute", left: 40 + i * 50 + Math.sin(t * 1.3 + i) * 18, top: 30 + i * 70, width: 420, height: 170, borderRadius: 28,
        background: i === 2 ? GRAD : i === 1 ? "#2E2C36" : "#24222C", opacity: 0.6 + 0.2 * i, boxShadow: "0 20px 50px rgba(0,0,0,0.45)" }} />
    ))}
  </div>
);
const Beams: React.FC<{ t: number }> = ({ t }) => (
  <div style={{ position: "relative", width: 640, height: 300, overflow: "hidden", borderRadius: 28 }}>
    {Array.from({ length: 6 }, (_, i) => (
      <div key={i} style={{ position: "absolute", top: 40 + i * 40, height: 14, borderRadius: 7, width: 220 + (i % 3) * 90,
        left: ((t * (160 + i * 30) + i * 140) % 900) - 260, background: i % 2 ? GRAD : "rgba(255,255,255,0.16)" }} />
    ))}
  </div>
);

const Subject: React.FC<{ kind: LibKind; t: number; a: number; id: string }> = ({ kind, t, a, id }) => {
  const g = rise(t, a, 0.6);
  switch (kind) {
    case "phone": return <Phone w={210} glow={0.4 + 0.4 * g}><AppUI rows={5} scroll={t * 30} alarm={0} /></Phone>;
    case "laptop": return <Laptop w={600}><AppUI rows={4} scroll={t * 20} /></Laptop>;
    case "desktop": return <Desktop w={520}><AppUI rows={4} scroll={t * 20} /></Desktop>;
    case "lock": return <Vault size={340} glow={0.5 + 0.5 * g} />;
    case "warn": return <WarnBadge size={260} />;
    case "money": return <Money w={420} n={3 + Math.round(3 * g)} />;
    case "car": return <div style={{ position: "relative" }}><div style={{ position: "absolute", left: -240, top: 40 }}><SpeedLines w={1040} h={160} p={0.5 + 0.5 * g} t={t} /></div><Car w={600} glow={0.4 + 0.5 * g} /></div>;
    case "gauge": return <Gauge size={360} value={0.25 + 0.65 * g} />;
    case "doc": return <DocCard w={360} />;
    case "person": return <Character w={320} id={id} lit={0.4 + 0.5 * g} look={0.2} />;
    case "bars": return <BarsMotif t={t} />;
    case "beams": return <Beams t={t} />;
    default: return <Tiles t={t} />;
  }
};

export const LibScene: React.FC<Base & { kind: LibKind; k?: string; ents?: string[]; id: string }> = ({ dur, at, kind, k, ents = [], id }) => {
  const t = useT();
  const w = useWord();
  const a = at.length ? w(at[Math.min(at.length - 1, Math.floor(at.length / 3))]) : 0.3;
  const fit = useFit();
  const e = ents.slice(0, 3);
  const xs = e.length === 1 ? [540] : e.length === 2 ? [320, 740] : [210, 480, 750];
  const lw = e.length === 3 ? 240 : 300;
  const float = Math.sin(t * 1.4) * 8;
  return (
    <Bg t={t} dur={dur} hits={[a]} deco={kind === "nodes" ? null : (
      // visible from frame 0 (scale 0.88 -> 1), centred in the visual band
      <div data-proto="v" style={{ position: "absolute", left: 540, top: 1010 + float, translate: "-50% -50%", scale: String(0.88 + 0.12 * springIn(t, Math.min(a, 0.4))) }}>
        <Subject kind={kind} t={t} a={a} id={id} />
      </div>)}>
      {kind === "nodes" ? e.map((key, i) => {
        const p = springIn(t, Math.min(0.15 + i * 0.35, Math.max(0.15, dur - 1)));
        return (
          <div key={key} data-proto="v" style={{ position: "absolute", left: xs[i], top: VIS_TOP + 40, translate: "-50% 0", scale: String(0.8 + 0.2 * p), opacity: 0.7 + 0.3 * p, display: "flex", flexDirection: "column", alignItems: "center", gap: 22, width: lw }}>
            <EntityNode size={170} tone={i === 0 ? "accent" : "neutral"}><div style={{ width: 46, height: 46, borderRadius: 12, background: GRAD }} /></EntityNode>
            <Txt k={key} size={fit(key, 44)} style={{ textAlign: "center" }} />
          </div>
        );
      }) : null}
      {k ? <Center top={BAND_TOP + 60} style={{ opacity: 0.6 + 0.4 * rise(t, 0, 0.4) }}><Txt k={k} size={fit(k, 84)} /></Center> : null}
    </Bg>
  );
};

// Drawn assets for the prototype: our own SVG/shapes only (no logos, no third-party art).
import React from "react";
import { AbsoluteFill } from "remotion";
import { C, FONT_AR, GRAD } from "../brand/tokens";

const RED = C.accent2;
const SHADOW = "0 40px 90px rgba(0,0,0,0.55), 0 12px 28px rgba(0,0,0,0.45)";

// ---------------------------------------------------------------- background layers (deterministic)
const rnd = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export const FarLayer: React.FC<{ tint?: string; w?: number; h?: number }> = ({ tint = "rgba(255,79,26,0.16)", w = 3000, h = 3600 }) => (
  <div style={{ position: "absolute", left: -900, top: -800, width: w, height: h }}>
    <div style={{ position: "absolute", inset: 0, background: `radial-gradient(40% 30% at 50% 45%, ${tint}, transparent 70%)` }} />
    <div style={{ position: "absolute", inset: 0, backgroundImage: "radial-gradient(rgba(255,255,255,0.07) 2.4px, transparent 2.8px)", backgroundSize: "48px 48px" }} />
    {Array.from({ length: 16 }, (_, i) => (
      <div key={i} style={{ position: "absolute", left: rnd(i) * w, top: rnd(i + 40) * h, width: 80 + rnd(i + 80) * 260, height: 80 + rnd(i + 80) * 260, borderRadius: "50%",
        background: i % 3 === 0 ? "rgba(255,51,102,0.10)" : "rgba(255,79,26,0.08)", filter: "blur(30px)" }} />
    ))}
  </div>
);

export const ForeSpecks: React.FC<{ t: number }> = ({ t }) => (
  <>
    {Array.from({ length: 14 }, (_, i) => (
      <div key={i} style={{ position: "absolute", left: rnd(i + 7) * 1500 - 200, top: rnd(i + 19) * 2100 - 100 + Math.sin(t * 0.8 + i) * 14,
        width: 6 + rnd(i + 3) * 10, height: 6 + rnd(i + 3) * 10, borderRadius: "50%", background: "rgba(255,180,150,0.35)", filter: "blur(2px)" }} />
    ))}
  </>
);

// ---------------------------------------------------------------- vault icon (password manager)
export const Vault: React.FC<{ size: number; danger?: number; glow?: number }> = ({ size, danger = 0, glow = 1 }) => {
  const ring = danger > 0.5 ? RED : C.accent;
  return (
    <div style={{ width: size, height: size, position: "relative", filter: `drop-shadow(0 0 ${30 * glow}px ${danger > 0.5 ? "rgba(255,51,102,0.55)" : "rgba(255,79,26,0.35)"})` }}>
      <svg width={size} height={size} viewBox="0 0 400 400" style={{ position: "absolute", inset: 0, boxShadow: "none" }}>
        <defs>
          <linearGradient id="vbody" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#2A2733" />
            <stop offset="1" stopColor="#121117" />
          </linearGradient>
          <linearGradient id="vring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={danger > 0.5 ? "#FF6A86" : C.gradient[0]} />
            <stop offset="1" stopColor={danger > 0.5 ? RED : C.gradient[1]} />
          </linearGradient>
        </defs>
        <rect x="14" y="14" width="372" height="372" rx="88" fill="url(#vbody)" stroke="#3B3746" strokeWidth="5" />
        <rect x="34" y="34" width="332" height="332" rx="70" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="3" />
        <circle cx="200" cy="200" r="122" fill="#0E0D13" stroke="url(#vring)" strokeWidth="16" />
        {Array.from({ length: 24 }, (_, i) => {
          const a = (i / 24) * Math.PI * 2;
          const r1 = 92, r2 = i % 2 ? 100 : 106;
          return <line key={i} x1={200 + Math.cos(a) * r1} y1={200 + Math.sin(a) * r1} x2={200 + Math.cos(a) * r2} y2={200 + Math.sin(a) * r2} stroke="rgba(255,255,255,0.22)" strokeWidth="4" strokeLinecap="round" />;
        })}
        <circle cx="200" cy="184" r="30" fill={ring} />
        <path d="M184 196 L216 196 L226 252 L174 252 Z" fill={ring} />
      </svg>
    </div>
  );
};

export const WarnBadge: React.FC<{ size: number }> = ({ size }) => (
  <svg width={size} height={size} viewBox="0 0 100 100" style={{ filter: "drop-shadow(0 10px 24px rgba(255,51,102,0.6))" }}>
    <circle cx="50" cy="50" r="48" fill={RED} />
    <path d="M50 22 L78 72 H22 Z" fill="none" stroke="#fff" strokeWidth="7" strokeLinejoin="round" />
    <path d="M50 42 V56 M50 63 V64" stroke="#fff" strokeWidth="7" strokeLinecap="round" />
  </svg>
);

export const PassChip: React.FC<{ w?: number }> = ({ w = 230 }) => (
  <div style={{ width: w, height: 70, borderRadius: 35, background: "linear-gradient(180deg,#24222C,#18171E)", border: "2px solid rgba(255,255,255,0.08)",
    boxShadow: "0 18px 40px rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", gap: 14 }}>
    {Array.from({ length: 6 }, (_, i) => <div key={i} style={{ width: 14, height: 14, borderRadius: "50%", background: i < 5 ? C.text : C.accent }} />)}
  </div>
);

// ---------------------------------------------------------------- generic app UI (no logo, the name as plain text)
const Bar: React.FC<{ w: number; o?: number; h?: number }> = ({ w, o = 0.16, h = 16 }) => <div style={{ width: w, height: h, borderRadius: h, background: `rgba(255,255,255,${o})` }} />;
const TINT = ["#3B82F6", "#A855F7", "#22C55E", "#EAB308", "#06B6D4", "#F97316"];

// Generic app screen: an OPAQUE header (name as plain text, no logo) above a list viewport that clips its rows, so a
// scrolling list never runs over the name. Text carries data-proto-text, rows data-proto-ui (checked by the probe).
export const AppUI: React.FC<{ name?: string; rows?: number; scale?: number; alarm?: number; scroll?: number; dim?: number }> = ({ name, rows = 5, scale = 1, alarm = 0, scroll = 0, dim = 0 }) => (
  <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", background: "#101017", overflow: "hidden", filter: dim ? `grayscale(${dim}) brightness(${1 - 0.55 * dim})` : undefined }}>
    <div style={{ flex: "0 0 auto", position: "relative", zIndex: 1, background: "#101017", padding: `${60 * scale}px ${26 * scale}px ${20 * scale}px`, boxShadow: `0 ${6 * scale}px ${14 * scale}px rgba(0,0,0,0.5)` }}>
      {name ? (
        <div data-proto-text="ui" dir="ltr" style={{ fontFamily: FONT_AR, fontWeight: 900, fontSize: 44 * scale, lineHeight: 1.25, color: C.text, whiteSpace: "nowrap" }}>{name}</div>
      ) : (
        <Bar w={180 * scale} h={26 * scale} o={0.3} />
      )}
    </div>
    <div data-proto-clip="1" style={{ flex: "1 1 auto", position: "relative", overflow: "hidden", padding: `${8 * scale}px ${26 * scale}px 0` }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 16 * scale, translate: `0 ${-scroll * scale}px` }}>
        {Array.from({ length: rows }, (_, k) => (
          <div key={k} data-proto-ui="row" style={{ display: "flex", alignItems: "center", gap: 16 * scale, padding: `${16 * scale}px ${18 * scale}px`, borderRadius: 22 * scale,
            background: alarm > 0 && k % 2 === 0 ? `rgba(255,51,102,${0.18 * alarm})` : "rgba(255,255,255,0.04)" }}>
            <div style={{ width: 54 * scale, height: 54 * scale, borderRadius: 16 * scale, background: TINT[k % 6], opacity: 0.9 }} />
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 9 * scale }}>
              <Bar w={(150 + ((k * 53) % 90)) * scale} h={15 * scale} />
              <Bar w={90 * scale} h={11 * scale} o={0.08} />
            </div>
            <div style={{ display: "flex", gap: 6 * scale }}>
              {Array.from({ length: 4 }, (_, i) => <div key={i} style={{ width: 9 * scale, height: 9 * scale, borderRadius: "50%", background: "rgba(255,255,255,0.45)" }} />)}
            </div>
          </div>
        ))}
      </div>
    </div>
  </div>
);

export const Phone: React.FC<{ w: number; children?: React.ReactNode; glow?: number }> = ({ w, children, glow = 0 }) => {
  const h = w * 2.05;
  return (
    <div style={{ width: w, height: h, borderRadius: w * 0.16, background: "linear-gradient(160deg,#2A2833,#16151C)", padding: w * 0.03, boxShadow: `${SHADOW}, 0 0 ${120 * glow}px rgba(255,79,26,${0.45 * glow})` }}>
      <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: w * 0.13, overflow: "hidden", background: "#101017" }}>
        {children}
        <div style={{ position: "absolute", top: w * 0.035, left: "50%", translate: "-50% 0", width: w * 0.28, height: w * 0.06, borderRadius: 99, background: "#000" }} />
      </div>
    </div>
  );
};

export const Laptop: React.FC<{ w: number; children?: React.ReactNode }> = ({ w, children }) => (
  <div style={{ width: w, filter: "drop-shadow(0 30px 50px rgba(0,0,0,0.55))" }}>
    <div style={{ width: w, height: w * 0.63, borderRadius: w * 0.04, background: "#22202A", padding: w * 0.025 }}>
      <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: w * 0.02, overflow: "hidden" }}>{children}</div>
    </div>
    <div style={{ width: w * 1.16, marginLeft: -w * 0.08, height: w * 0.05, borderRadius: `0 0 ${w * 0.04}px ${w * 0.04}px`, background: "linear-gradient(180deg,#3A3744,#24222B)" }} />
  </div>
);

export const Desktop: React.FC<{ w: number; children?: React.ReactNode }> = ({ w, children }) => (
  <div style={{ width: w, display: "flex", flexDirection: "column", alignItems: "center", filter: "drop-shadow(0 30px 50px rgba(0,0,0,0.55))" }}>
    <div style={{ width: w, height: w * 0.6, borderRadius: w * 0.03, background: "#22202A", padding: w * 0.02 }}>
      <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: w * 0.015, overflow: "hidden" }}>{children}</div>
    </div>
    <div style={{ width: w * 0.1, height: w * 0.14, background: "linear-gradient(90deg,#2A2833,#3A3744,#2A2833)" }} />
    <div style={{ width: w * 0.38, height: w * 0.03, borderRadius: 99, background: "#2E2C36" }} />
  </div>
);

export const Tablet: React.FC<{ w: number; children?: React.ReactNode }> = ({ w, children }) => (
  <div style={{ width: w, height: w * 1.33, borderRadius: w * 0.08, background: "linear-gradient(160deg,#2A2833,#16151C)", padding: w * 0.04, boxShadow: SHADOW }}>
    <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: w * 0.04, overflow: "hidden" }}>{children}</div>
  </div>
);

// ---------------------------------------------------------------- people + device glyphs
export const Person: React.FC<{ w: number; hue?: string; screen?: number }> = ({ w, hue = "#3A3746", screen = 0 }) => (
  <svg width={w} height={w * 1.5} viewBox="0 0 200 300">
    <defs>
      <linearGradient id={`p${hue.slice(1)}`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={hue} />
        <stop offset="1" stopColor="#15141A" />
      </linearGradient>
    </defs>
    <circle cx="100" cy="74" r="46" fill={`url(#p${hue.slice(1)})`} />
    <path d="M20 300 C24 190 60 150 100 150 C140 150 176 190 180 300 Z" fill={`url(#p${hue.slice(1)})`} />
    {/* phone held in front, its screen lights up */}
    <rect x="70" y="170" width="60" height="104" rx="12" fill="#0F0E14" stroke="#3B3746" strokeWidth="4" />
    <rect x="76" y="178" width="48" height="88" rx="8" fill={screen > 0 ? `rgba(255,79,26,${0.25 + 0.6 * screen})` : "#17161D"} />
    <circle cx="100" cy="216" r="10" fill="none" stroke={screen > 0 ? "#fff" : "#3B3746"} strokeWidth="4" />
    <rect x="92" y="222" width="16" height="14" rx="3" fill={screen > 0 ? "#fff" : "#3B3746"} />
  </svg>
);

export const LockGlyph: React.FC<{ size: number; color?: string }> = ({ size, color = C.text }) => (
  <svg width={size} height={size} viewBox="0 0 64 64">
    <rect x="14" y="28" width="36" height="28" rx="6" fill={color} />
    <path d="M22 28v-8a10 10 0 0 1 20 0v8" fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" />
    <circle cx="32" cy="41" r="4" fill="#101017" />
  </svg>
);

export const DeviceGlyph: React.FC<{ kind: "laptop" | "phone" | "desktop" | "tablet"; size: number }> = ({ kind, size }) => {
  const p = { fill: "none", stroke: C.text, strokeWidth: 4, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg width={size} height={size} viewBox="0 0 64 64">
      {kind === "laptop" && <><rect x="12" y="14" width="40" height="26" rx="3" {...p} /><path d="M6 48h52" {...p} /></>}
      {kind === "phone" && <><rect x="20" y="8" width="24" height="48" rx="5" {...p} /><path d="M29 49h6" {...p} /></>}
      {kind === "desktop" && <><rect x="8" y="10" width="48" height="32" rx="3" {...p} /><path d="M32 42v8M22 54h20" {...p} /></>}
      {kind === "tablet" && <><rect x="14" y="8" width="36" height="48" rx="5" {...p} /><path d="M30 50h4" {...p} /></>}
    </svg>
  );
};

export const Label: React.FC<{ children: React.ReactNode; dir?: "rtl" | "ltr"; size?: number; style?: React.CSSProperties }> = ({ children, dir = "rtl", size = 64, style }) => (
  <div data-proto-text="1" dir={dir} style={{ fontFamily: FONT_AR, fontWeight: 1000, fontSize: size, lineHeight: 1.2, color: C.text, textShadow: "0 8px 30px rgba(0,0,0,0.6)", whiteSpace: "nowrap", ...style }}>
    {children}
  </div>
);

export const Grad: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span style={{ background: GRAD, WebkitBackgroundClip: "text", color: "transparent" }}>{children}</span>
);

export const Fill: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => <AbsoluteFill style={style}>{children}</AbsoluteFill>;

// ---------------------------------------------------------------- character: simple face, short wide neck, clear
// shoulders, two arms (sleeve + forearm + hand) holding a phone, screen light on the face.
// viewBox 300 x 420; phone screen centre at (150, 352).
const shade = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
};
export const Character: React.FC<{ w: number; skin?: string; hair?: string; shirt?: string; lit?: number; id: string; look?: number }> = ({
  w, skin = "#C98E6B", hair = "#2A1E1A", shirt = "#3B4A6B", lit = 0, id, look = 0,
}) => {
  const glow = `rgba(255,120,70,${0.12 + 0.55 * lit})`;
  const sleeve = shade(shirt, 1.18), sleeveDark = shade(shirt, 0.62), skinDark = shade(skin, 0.78);
  return (
    <svg width={w} height={w * 1.4} viewBox="0 0 300 420" style={{ overflow: "visible" }}>
      <defs>
        <linearGradient id={`sh${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={shirt} />
          <stop offset="1" stopColor={shade(shirt, 0.45)} />
        </linearGradient>
        <radialGradient id={`fl${id}`} cx="0.5" cy="1" r="0.9">
          <stop offset="0" stopColor={glow} />
          <stop offset="1" stopColor="rgba(255,120,70,0)" />
        </radialGradient>
      </defs>
      {/* torso with rounded shoulders, a collar */}
      <path d="M22 420 C24 330 52 262 104 252 L196 252 C248 262 276 330 278 420 Z" fill={`url(#sh${id})`} />
      <path d="M22 420 C24 330 52 262 104 252" stroke="rgba(255,255,255,0.16)" strokeWidth="4" fill="none" />
      {/* short, wide neck + collar */}
      <path d="M124 214 H176 V250 C164 262 136 262 124 250 Z" fill={skinDark} />
      <path d="M112 252 L150 278 L188 252" stroke={sleeveDark} strokeWidth="7" fill="none" strokeLinejoin="round" />
      {/* head */}
      <ellipse cx="94" cy="160" rx="10" ry="16" fill={skin} />
      <ellipse cx="206" cy="160" rx="10" ry="16" fill={skin} />
      <ellipse cx="150" cy="152" rx="60" ry="68" fill={skin} />
      <path d="M90 142 C88 88 120 72 152 72 C190 72 216 94 210 144 C198 112 172 104 150 108 C124 104 102 114 90 142 Z" fill={hair} />
      {/* face: brows, eyes looking down at the phone, nose, mouth */}
      <path d={`M120 ${142 - look * 3} q12 -6 22 0`} stroke={hair} strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d={`M158 ${142 - look * 3} q12 -6 22 0`} stroke={hair} strokeWidth="5" fill="none" strokeLinecap="round" />
      <ellipse cx="131" cy={160 + look * 4} rx="6" ry="5" fill="#1B1418" />
      <ellipse cx="169" cy={160 + look * 4} rx="6" ry="5" fill="#1B1418" />
      <path d="M150 168 q-6 16 2 20" stroke="rgba(0,0,0,0.25)" strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d={look > 0.5 ? "M138 198 q12 4 24 0" : "M138 196 q12 8 24 0"} stroke="#7A3B33" strokeWidth="5" fill="none" strokeLinecap="round" />
      <ellipse cx="150" cy="180" rx="66" ry="58" fill={`url(#fl${id})`} style={{ mixBlendMode: "screen" }} />
      {/* arms: upper arm along the body (sleeve, outlined), elbow, forearm up to the hands */}
      {[-1, 1].map((sd) => {
        const sx = 150 + sd * 104, ex = 150 + sd * 92, hx = 150 + sd * 48;
        return (
          <g key={sd}>
            <path d={`M${sx} 300 C${sx + sd * 6} 336 ${ex + sd * 8} 372 ${ex} 392`} stroke={sleeveDark} strokeWidth="40" fill="none" strokeLinecap="round" />
            <path d={`M${sx} 300 C${sx + sd * 6} 336 ${ex + sd * 8} 372 ${ex} 392`} stroke={sleeve} strokeWidth="32" fill="none" strokeLinecap="round" />
            <path d={`M${ex} 396 C${ex - sd * 20} 398 ${hx + sd * 16} 392 ${hx} 386`} stroke={skinDark} strokeWidth="26" fill="none" strokeLinecap="round" />
            <path d={`M${ex} 396 C${ex - sd * 20} 398 ${hx + sd * 16} 392 ${hx} 386`} stroke={skin} strokeWidth="20" fill="none" strokeLinecap="round" />
          </g>
        );
      })}
      {/* phone held in both hands */}
      <g transform="rotate(-4 150 352)">
        <rect x="110" y="292" width="80" height="128" rx="14" fill="#0E0D13" stroke="#3B3746" strokeWidth="4" />
        <rect x="117" y="301" width="66" height="110" rx="9" fill={lit > 0 ? `rgba(255,79,26,${0.2 + 0.65 * lit})` : "#1A1920"} />
        <circle cx="150" cy="345" r="11" fill="none" stroke={lit > 0 ? "#fff" : "#4A4656"} strokeWidth="5" />
        <rect x="140" y="351" width="20" height="17" rx="4" fill={lit > 0 ? "#fff" : "#4A4656"} />
      </g>
      {/* hands: palm + thumb, in front of the phone edges */}
      {[-1, 1].map((sd) => (
        <g key={`h${sd}`}>
          <ellipse cx={150 + sd * 46} cy="384" rx="14" ry="19" fill={skin} stroke={skinDark} strokeWidth="3" />
          <path d={`M${150 + sd * 38} 372 q${-sd * 8} -3 ${-sd * 9} 5`} stroke={skinDark} strokeWidth="4" fill="none" strokeLinecap="round" />
        </g>
      ))}
    </svg>
  );
};

// More drawn assets (our own SVG). Decorative only: they never draw digits or words; values come through <Txt>.
import React from "react";
import { C, GRAD } from "../brand/tokens";

const SH = "drop-shadow(0 30px 50px rgba(0,0,0,0.55))";

// stylised sports car, side view, facing right. `glow` lights the headlight + underglow.
export const Car: React.FC<{ w: number; body?: string; glow?: number }> = ({ w, body = "#2B2A33", glow = 0.6 }) => (
  <svg width={w} height={w * 0.42} viewBox="0 0 500 210" style={{ filter: SH, overflow: "visible" }}>
    <defs>
      <linearGradient id="carb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4A4756" /><stop offset="0.55" stopColor={body} /><stop offset="1" stopColor="#121117" /></linearGradient>
      <linearGradient id="carw" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#1B2230" /><stop offset="1" stopColor="#3A4C66" /></linearGradient>
    </defs>
    <ellipse cx="250" cy="196" rx="230" ry="10" fill={`rgba(255,79,26,${0.35 * glow})`} style={{ filter: "blur(8px)" }} />
    <path d="M20 150 C24 118 60 108 110 102 L190 62 C214 50 300 46 344 60 L420 98 C456 104 482 116 486 140 L486 160 L20 166 Z" fill="url(#carb)" stroke="#5A5666" strokeWidth="2" />
    <path d="M206 70 C228 60 296 58 332 68 L380 98 L170 100 Z" fill="url(#carw)" />
    <path d="M270 62 L262 100" stroke="#2B2A33" strokeWidth="6" />
    <path d="M30 140 L470 132" stroke="rgba(255,255,255,0.12)" strokeWidth="3" />
    <path d="M470 118 L486 124 L484 134 L466 132 Z" fill={`rgba(255,220,180,${0.5 + 0.5 * glow})`} />
    {[120, 390].map((x) => (
      <g key={x}>
        <circle cx={x} cy="160" r="38" fill="#0C0B10" stroke="#3B3746" strokeWidth="5" />
        <circle cx={x} cy="160" r="20" fill="none" stroke={C.accent} strokeWidth="5" />
        <circle cx={x} cy="160" r="6" fill="#5A5666" />
      </g>
    ))}
  </svg>
);

// horizontal speed streaks behind something moving left->right; p = 0..1 intensity
export const SpeedLines: React.FC<{ w: number; h: number; p: number; t: number }> = ({ w, h, p, t }) => (
  <svg width={w} height={h} style={{ overflow: "visible", opacity: p }}>
    {Array.from({ length: 14 }, (_, i) => {
      const y = ((i * 37) % h);
      const len = 120 + ((i * 53) % 220);
      const x = w - (((t * 1400 + i * 173) % (w + len)));
      return <line key={i} x1={x} y1={y} x2={x + len} y2={y} stroke={i % 3 ? "rgba(255,255,255,0.35)" : C.accent} strokeWidth={i % 3 ? 4 : 6} strokeLinecap="round" />;
    })}
  </svg>
);

// round gauge (speed / level). value 0..1 sets the needle; no numbers are drawn.
export const Gauge: React.FC<{ size: number; value: number; danger?: boolean }> = ({ size, value, danger }) => {
  const a0 = 150, a1 = 390, a = a0 + (a1 - a0) * value;
  const pt = (deg: number, r: number) => [200 + Math.cos((deg * Math.PI) / 180) * r, 200 + Math.sin((deg * Math.PI) / 180) * r];
  const arc = (from: number, to: number, r: number) => {
    const [x1, y1] = pt(from, r), [x2, y2] = pt(to, r);
    return `M${x1} ${y1} A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`;
  };
  const [nx, ny] = pt(a, 130);
  return (
    <svg width={size} height={size} viewBox="0 0 400 400" style={{ filter: SH }}>
      <circle cx="200" cy="200" r="180" fill="#15141B" stroke="#2E2C36" strokeWidth="8" />
      <path d={arc(a0, a1, 150)} stroke="rgba(255,255,255,0.08)" strokeWidth="22" fill="none" strokeLinecap="round" />
      <path d={arc(a0, Math.max(a0 + 1, a), 150)} stroke={danger ? C.accent2 : C.accent} strokeWidth="22" fill="none" strokeLinecap="round" />
      {Array.from({ length: 13 }, (_, i) => {
        const d = a0 + (i / 12) * (a1 - a0);
        const [x1, y1] = pt(d, 118), [x2, y2] = pt(d, i % 3 ? 128 : 134);
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgba(255,255,255,0.35)" strokeWidth={i % 3 ? 3 : 5} />;
      })}
      <line x1="200" y1="200" x2={nx} y2={ny} stroke="#fff" strokeWidth="8" strokeLinecap="round" />
      <circle cx="200" cy="200" r="16" fill={C.accent} />
    </svg>
  );
};

// money: a stack of bills/coins; n = how many are visible (animate it)
export const Money: React.FC<{ w: number; n?: number }> = ({ w, n = 5 }) => (
  <svg width={w} height={w} viewBox="0 0 300 300" style={{ filter: SH, overflow: "visible" }}>
    {Array.from({ length: Math.max(0, Math.min(8, Math.round(n))) }, (_, i) => (
      <g key={i} transform={`translate(0 ${-i * 22})`}>
        <ellipse cx="150" cy="240" rx="110" ry="30" fill="#1B5E3B" />
        <rect x="40" y="210" width="220" height="30" fill="#2E8B57" />
        <ellipse cx="150" cy="210" rx="110" ry="30" fill="#3CB371" stroke="#1B5E3B" strokeWidth="3" />
        <ellipse cx="150" cy="210" rx="40" ry="11" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="4" />
      </g>
    ))}
  </svg>
);

// bar chart; values 0..1 (relative heights only, no axis numbers). `down` colours the last bar red.
export const Bars: React.FC<{ w: number; h: number; values: number[]; p?: number; down?: boolean }> = ({ w, h, values, p = 1, down }) => {
  const bw = w / (values.length * 1.6);
  return (
    <svg width={w} height={h} style={{ filter: SH, overflow: "visible" }}>
      <line x1="0" y1={h} x2={w} y2={h} stroke="rgba(255,255,255,0.25)" strokeWidth="4" />
      {values.map((v, i) => {
        const bh = h * v * Math.min(1, Math.max(0, p * values.length - i));
        const last = i === values.length - 1;
        return <rect key={i} x={i * bw * 1.6 + bw * 0.3} y={h - bh} width={bw} height={bh} rx={10} fill={last && down ? C.accent2 : last ? C.accent : "rgba(255,255,255,0.28)"} />;
      })}
    </svg>
  );
};

// line chart through points (0..1, y up); draws progressively with p
export const LineChart: React.FC<{ w: number; h: number; points: number[]; p?: number; down?: boolean }> = ({ w, h, points, p = 1, down }) => {
  const xy = points.map((v, i) => [(i / (points.length - 1)) * w, h - v * h]);
  const d = xy.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join(" ");
  const col = down ? C.accent2 : C.accent;
  return (
    <svg width={w} height={h} style={{ overflow: "visible", filter: SH }}>
      <path d={d} fill="none" stroke={col} strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" pathLength={1000} strokeDasharray={1000} strokeDashoffset={1000 * (1 - p)} style={{ filter: `drop-shadow(0 0 14px ${col})` }} />
      {p >= 1 ? <circle cx={xy[xy.length - 1][0]} cy={xy[xy.length - 1][1]} r={16} fill={col} /> : null}
    </svg>
  );
};

// an entity (company, product, person) as a round node; put its NAME with <Txt> under it
export const EntityNode: React.FC<{ size: number; tone?: "accent" | "danger" | "neutral"; children?: React.ReactNode }> = ({ size, tone = "neutral", children }) => (
  <div style={{ width: size, height: size, borderRadius: "50%", padding: size * 0.05, background: tone === "neutral" ? "#2E2C36" : tone === "danger" ? C.accent2 : GRAD, boxShadow: "0 24px 60px rgba(0,0,0,0.55)" }}>
    <div style={{ width: "100%", height: "100%", borderRadius: "50%", background: "linear-gradient(160deg,#24222C,#15141B)", display: "flex", alignItems: "center", justifyContent: "center" }}>{children}</div>
  </div>
);

// a document / article card (source); lines are bars, the source name goes in with <Txt>
export const DocCard: React.FC<{ w: number; children?: React.ReactNode }> = ({ w, children }) => (
  <div style={{ width: w, padding: w * 0.07, borderRadius: w * 0.06, background: "#F2EDE6", boxShadow: "0 30px 70px rgba(0,0,0,0.5)", display: "flex", flexDirection: "column", gap: w * 0.035 }}>
    {children}
    {[0.9, 0.75, 0.85, 0.6].map((k, i) => <div key={i} style={{ width: `${k * 100}%`, height: w * 0.035, borderRadius: 99, background: "rgba(11,11,16,0.18)" }} />)}
  </div>
);

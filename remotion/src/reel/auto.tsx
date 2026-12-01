// Scenes used by the automatic planner. Contract (owner rules, Phase 3 review):
//  - a headline is ALWAYS a complete clause of the script (or text the owner wrote in screen.txt); never a cut.
//  - no headline -> CaptionOnly: a visual + big captions.
//  - every scene shows content from its first frame (no empty frames).
//  - diagrams only with 2+ real elements, each node labelled.
import React from "react";
import { AbsoluteFill, interpolate } from "remotion";
import { FitText } from "../brand/Fit";
import { Ground, Icon } from "../brand/Kit";
import { C, FONT_AR, GRAD } from "../brand/tokens";
import { enter, pop, useScene } from "./anim";
import { Ref } from "./types";

const clamp = { extrapolateLeft: "clamp" as const, extrapolateRight: "clamp" as const };
const GRAD_TEXT: React.CSSProperties = { background: GRAD, WebkitBackgroundClip: "text", color: "transparent" };

const Zone: React.FC<{ top: number; height?: number; children: React.ReactNode; center?: boolean; style?: React.CSSProperties }> = ({ top, height, children, center, style }) => (
  <div style={{ position: "absolute", top, height, left: 0, right: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: center ? "center" : "flex-start", ...style }}>
    {children}
  </div>
);

// ---------------------------------------------------------------- Statement (headline = one full clause)
export const Statement: React.FC<{ headline: string; variant?: "bar" | "stack" | "paper" | "ring"; icon?: string; hi?: string }> = ({ headline, variant = "bar", icon = "chip", hi }) => {
  const { t, pr } = useScene();
  const p = pr(0);
  const paper = variant === "paper";
  const words = hi ? hi.split(" ") : [];
  if (variant === "stack") {
    // each line of the clause on its own sticker, staggered
    return (
      <AbsoluteFill>
        <Ground glow={[50, 44]} seed={121} />
        <Zone top={330} height={900} center>
          <FitText
            text={headline}
            maxSize={104}
            minSize={50}
            maxLines={5}
            lineHeight={1.2}
            hi={words}
            hiStyle={{ color: C.accent }}
            lineStyle={{ background: C.surface2, borderRadius: 26, padding: "6px 30px 14px", margin: "10px 0", border: "2px solid rgba(255,255,255,0.08)" }}
            wordStyle={(i) => enter(pr(0.04 * i), 30)}
            maxWidth={680}
          />
        </Zone>
      </AbsoluteFill>
    );
  }
  if (variant === "ring") {
    const pIcon = pr(0.1, { damping: 11, stiffness: 170, mass: 0.8 });
    return (
      <AbsoluteFill>
        <Ground glow={[50, 55]} seed={91} />
        <Zone top={280} height={460} center>
          <div style={enter(p, 50)}>
            <FitText text={headline} maxSize={104} minSize={56} maxLines={3} lineHeight={1.22} hi={words} hiStyle={{ color: C.accent }} />
          </div>
        </Zone>
        <Zone top={800}>
          <div data-check="block" data-name="icon" style={{ position: "relative", width: 400, height: 400, ...pop(pIcon) }}>
            <svg width={400} height={400} viewBox="0 0 400 400" style={{ position: "absolute", inset: 0, transform: `rotate(${t * 40}deg)` }}>
              <circle cx={200} cy={200} r={186} fill="none" stroke={C.accent} strokeWidth={4} strokeDasharray="8 18" opacity={0.7} />
            </svg>
            <div style={{ position: "absolute", inset: 50, borderRadius: "50%", padding: 16, background: GRAD }}>
              <div style={{ width: "100%", height: "100%", borderRadius: "50%", background: C.surface, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Icon name={icon} size={160} color={C.text} sw={3} />
              </div>
            </div>
          </div>
        </Zone>
      </AbsoluteFill>
    );
  }
  // bar / paper: big centred clause with an accent bar drawing under it
  const bar = interpolate(t, [0.2, 0.7], [0, 1], clamp);
  return (
    <AbsoluteFill>
      <Ground tone={paper ? "paper" : "dark"} glow={[50, 46]} seed={paper ? 131 : 93} />
      <Zone top={330} height={860} center>
        <div style={enter(p, 50)}>
          <FitText text={headline} maxSize={122} minSize={56} maxLines={4} lineHeight={1.22} color={paper ? C.ink : C.text} hi={words} hiStyle={{ color: C.accent }} />
        </div>
        <div style={{ marginTop: 36, width: 420 * bar, height: 14, borderRadius: 7, background: GRAD }} />
      </Zone>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- CaptionOnly (no headline: visual + big captions)
export const CaptionOnly: React.FC = () => {
  const { t, pr } = useScene();
  const p = pr(0);
  const N = 25;
  return (
    <AbsoluteFill>
      <Ground glow={[50, 40]} seed={141} />
      {/* voice waveform visual (deterministic), the big captions are drawn by Reel under it */}
      <Zone top={330} height={360} center>
        <div data-check="block" data-name="wave" style={{ display: "flex", alignItems: "center", gap: 12, height: 300, ...enter(p, 30) }}>
          {Array.from({ length: N }, (_, i) => {
            const x = i - (N - 1) / 2;
            const env = Math.exp(-(x * x) / 60);
            const h = 30 + 240 * env * (0.55 + 0.45 * Math.sin(t * 9 + i * 0.8) * Math.sin(t * 5.3 + i * 0.37));
            return <div key={i} style={{ width: 16, height: h, borderRadius: 8, background: GRAD, opacity: 0.35 + 0.65 * env }} />;
          })}
        </div>
      </Zone>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- NumberCard (number + unit + who it belongs to)
export const NumberCard: React.FC<{ owner: string; number: string; numberAt?: Ref; unit: string; headline?: string }> = ({ owner, number, numberAt, unit, headline }) => {
  const { at, pr } = useScene();
  const tn = numberAt ? Math.max(0.15, Math.min(at(numberAt) - 0.1, 0.5)) : 0.2;
  return (
    <AbsoluteFill>
      <Ground glow={[50, 40]} seed={151} />
      <Zone top={300}>
        <div data-check="text" data-name="owner" style={{ ...enter(pr(0)), padding: "8px 30px 12px", borderRadius: 999, background: C.surface2, border: `2px solid ${C.accent}` }}>
          <FitText text={owner} maxSize={52} minSize={36} maxLines={1} maxWidth={600} weight={900} />
        </div>
        <div style={{ marginTop: 26, ...enter(pr(tn, { damping: 12, stiffness: 200, mass: 0.7 }), 80) }}>
          <FitText text={number} maxSize={190} minSize={90} maxLines={2} lineHeight={1.15} wordStyle={() => ({ ...GRAD_TEXT, paddingBottom: 8 })} />
        </div>
        <div style={{ marginTop: 4, ...enter(pr(tn + 0.2), 30) }}>
          <FitText text={unit} maxSize={84} minSize={48} maxLines={1} weight={900} />
        </div>
      </Zone>
      {headline ? (
        <Zone top={1000} height={290} center>
          <div style={enter(pr(0.3), 30)}>
            <FitText text={headline} maxSize={54} minSize={38} maxLines={3} weight={800} color={C.muted} lineHeight={1.3} />
          </div>
        </Zone>
      ) : null}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- Flow2 (two real, labelled elements)
export const Flow2: React.FC<{ headline?: string; from: { label: string; icon?: string }; to: { label: string; icon?: string }; mode?: "flow" | "attempts" | "blocked" }> = ({ headline, from, to, mode = "flow" }) => {
  const { t, pr } = useScene();
  const col = mode === "flow" ? C.accent : C.accent2;
  const A = { x: 540, y: 700 };
  const B = { x: 540, y: 1100 };
  const draw = interpolate(t, [0.3, 0.8], [0, 1], clamp);
  const Node: React.FC<{ y: number; n: { label: string; icon?: string }; d: number; name: string }> = ({ y, n, d, name }) => (
    <div style={{ position: "absolute", top: y - 80, left: 150, right: 150, display: "flex", flexDirection: "row-reverse", alignItems: "center", gap: 28, ...pop(pr(d)) }}>
      <div data-check="block" data-name={name} style={{ flex: "0 0 auto", width: 160, height: 160, borderRadius: 40, background: name === "from" ? GRAD : C.surface2, border: `3px solid ${col}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Icon name={n.icon ?? "user"} size={96} color={C.text} sw={3.5} />
      </div>
      <div style={{ flex: 1, display: "flex", justifyContent: "flex-end" }}>
        <FitText text={n.label} maxWidth={560} maxSize={64} minSize={40} maxLines={2} weight={900} style={{ alignItems: "flex-end" }} lineStyle={{ textAlign: "right" }} />
      </div>
    </div>
  );
  return (
    <AbsoluteFill>
      <Ground glow={[50, 55]} seed={161} />
      {headline ? (
        <Zone top={285} height={250} center>
          <div style={enter(pr(0), 40)}>
            <FitText text={headline} maxSize={84} minSize={50} maxLines={2} lineHeight={1.25} />
          </div>
        </Zone>
      ) : null}
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        <line x1={850} y1={A.y + 80} x2={850} y2={A.y + 80 + (B.y - A.y - 160) * draw} stroke={col} strokeWidth={6} strokeDasharray="16 12" strokeDashoffset={-t * 90} />
        {draw >= 1 ? [0, 1, 2].map((d) => <circle key={d} cx={850} cy={A.y + 80 + ((t * 0.8 + d / 3) % 1) * (B.y - A.y - 160)} r={11} fill={col} />) : null}
        {mode === "blocked" ? <line x1={760} x2={940} y1={(A.y + B.y) / 2} y2={(A.y + B.y) / 2} stroke={C.success} strokeWidth={14} strokeLinecap="round" opacity={draw} /> : null}
      </svg>
      <Node y={A.y} n={from} d={0.05} name="from" />
      <Node y={B.y} n={to} d={0.25} name="to" />
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- Steps (2-4 real steps, each a full clause)
// Big text that fills the frame: the free height is split between the items, each item gets up to 3 lines.
export const Steps: React.FC<{ headline?: string; items: { text: string; at?: Ref }[] }> = ({ headline, items }) => {
  const { at, pr, t } = useScene();
  const its = items.slice(0, 4);
  // first item visible from the start (no empty frame); the others when spoken
  const times = its.map((it, i) => (i === 0 ? 0.05 : it.at ? Math.max(0.2, at(it.at) - 0.1) : 0.4 + i * 0.6));
  const top = headline ? 560 : 300;
  const bottom = 1290;
  const slot = (bottom - top) / Math.max(1, its.length);
  const maxSize = Math.min(104, Math.floor(slot / 2.7));
  const prog = interpolate(t, [times[0], times[times.length - 1] + 0.4], [0, 1], clamp);
  let active = 0;
  times.forEach((x, i) => { if (t >= x) active = i; });
  return (
    <AbsoluteFill>
      <Ground glow={[50, 50]} seed={111} />
      {headline ? (
        <Zone top={285} height={250} center>
          <div style={enter(pr(0), 40)}>
            <FitText text={headline} maxSize={84} minSize={50} maxLines={2} lineHeight={1.25} />
          </div>
        </Zone>
      ) : null}
      <div style={{ position: "absolute", top, left: 0, right: 0, height: bottom - top }}>
        <div style={{ position: "absolute", right: 181, top: slot / 2, width: 8, height: slot * (its.length - 1) * prog, background: GRAD, borderRadius: 4 }} />
        {its.map((it, i) => {
          const on = i <= active;
          return (
            <div key={i} style={{ position: "absolute", top: i * slot, height: slot, right: 150, left: 120, display: "flex", flexDirection: "row-reverse", alignItems: "center", gap: 34, ...enter(pr(times[i], { damping: 13, stiffness: 190, mass: 0.7 }), 40) }}>
              <div style={{ flex: "0 0 auto", width: 70, height: 70, borderRadius: "50%", background: on ? GRAD : C.bg, border: `8px solid ${C.accent}` }} />
              <div style={{ flex: 1, display: "flex", justifyContent: "flex-end", opacity: on ? 1 : 0.55 }}>
                <FitText text={it.text} maxWidth={640} maxSize={maxSize} minSize={44} maxLines={3} weight={1000} lineHeight={1.2} style={{ alignItems: "flex-end" }} lineStyle={{ textAlign: "right" }} />
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- Honesty (calm, paper: what we do not know)
export const Honesty: React.FC<{ kicker: string; title: string }> = ({ kicker, title }) => {
  const { pr } = useScene();
  return (
    <AbsoluteFill>
      <Ground tone="paper" seed={171} />
      <Zone top={320}>
        <div style={enter(pr(0))}>
          <FitText text={kicker} maxSize={56} minSize={38} maxLines={2} weight={800} color="#6B6577" />
        </div>
        <div data-check="block" data-name="card" style={{ ...enter(pr(0.15)), marginTop: 40, width: 800, padding: "50px 30px", borderRadius: 40, background: "#FFFFFF", boxShadow: "0 30px 80px rgba(11,11,16,0.14)", display: "flex", justifyContent: "center" }}>
          <FitText text={title} maxWidth={720} maxSize={92} minSize={48} maxLines={4} color={C.ink} lineHeight={1.25} />
        </div>
      </Zone>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- Advice (notes card; items are full clauses)
export const Advice: React.FC<{ title?: string; items: { text: string; at?: Ref }[] }> = ({ title, items }) => {
  const { at, pr, t } = useScene();
  const times = items.map((it, i) => (i === 0 ? 0.1 : it.at ? Math.max(0.2, at(it.at) - 0.1) : 0.5 + i * 0.8));
  return (
    <AbsoluteFill>
      <Ground glow={[50, 40]} seed={181} />
      <Zone top={290}>
        <div data-check="block" data-name="notes" style={{ ...enter(pr(0)), width: 800, borderRadius: 44, background: C.surface, border: "2px solid rgba(255,255,255,0.08)", boxShadow: "0 40px 100px rgba(0,0,0,0.5)", padding: "28px 40px 40px" }}>
          <div style={{ display: "flex", gap: 12, direction: "ltr" }}>
            {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => <div key={c} style={{ width: 22, height: 22, borderRadius: "50%", background: c }} />)}
          </div>
          {title ? (
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}>
              <FitText text={title} maxWidth={700} maxSize={96} minSize={56} maxLines={1} wordStyle={() => ({ color: C.accent })} />
            </div>
          ) : null}
          <div style={{ display: "flex", flexDirection: "column", gap: 30, marginTop: 20 }}>
            {items.map((it, k) => {
              const chk = interpolate(t, [times[k] + 0.35, times[k] + 0.6], [0, 1], clamp);
              return (
                <div key={k} style={{ display: "flex", flexDirection: "row-reverse", alignItems: "flex-start", gap: 24, ...enter(pr(times[k]), 30) }}>
                  <div style={{ flex: "0 0 auto", width: 70, height: 70, borderRadius: 20, border: `5px solid ${C.accent}`, background: chk > 0 ? C.accent : "transparent", display: "flex", alignItems: "center", justifyContent: "center", marginTop: 8 }}>
                    <svg width={44} height={44} viewBox="0 0 50 50">
                      <path d="M10 26L21 37L41 14" fill="none" stroke={C.text} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={50} strokeDashoffset={50 * (1 - chk)} />
                    </svg>
                  </div>
                  <div style={{ flex: 1, display: "flex", justifyContent: "flex-end" }}>
                    <FitText text={it.text} maxWidth={600} maxSize={58} minSize={36} maxLines={3} weight={900} lineHeight={1.28} style={{ alignItems: "flex-end" }} lineStyle={{ textAlign: "right" }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Zone>
    </AbsoluteFill>
  );
};

// suppress unused warning for FONT_AR in some builds
void FONT_AR;

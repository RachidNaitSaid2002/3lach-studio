// Scene library. Layout contract for every scene (1080x1920):
//   headline zone y 250..~520, visual zone y ~540..1290, captions 1330..1520 (drawn by Reel).
//   All text through FitText (auto-fit, max width 740) or tagged data-check, so tools/check can verify it.
import React from "react";
import { AbsoluteFill, interpolate } from "remotion";
import { FitText } from "../brand/Fit";
import { Ground, Icon } from "../brand/Kit";
import { C, FONT_AR, FONT_MONO, GRAD } from "../brand/tokens";
import { enter, pop, useScene } from "./anim";
import { Ref } from "./types";

const clamp = { extrapolateLeft: "clamp" as const, extrapolateRight: "clamp" as const };
const W = 740;
const GRAD_TEXT: React.CSSProperties = { background: GRAD, WebkitBackgroundClip: "text", color: "transparent" };

// absolutely positioned column, centred on the frame
const Zone: React.FC<{ top: number; height?: number; children: React.ReactNode; style?: React.CSSProperties; center?: boolean }> = ({
  top,
  height,
  children,
  style,
  center,
}) => (
  <div
    style={{
      position: "absolute", top, height, left: 0, right: 0, display: "flex", flexDirection: "column", alignItems: "center",
      justifyContent: center ? "center" : "flex-start", ...style,
    }}
  >
    {children}
  </div>
);

// beat helper: which beat (by spoken line) is active, and its local time
const useBeats = <B extends { line: number }>(beats: B[]) => {
  const sc = useScene();
  const starts = beats.map((b, i) => (i === 0 ? 0 : sc.lines[b.line].s - sc.t0 - 0.1));
  let bi = 0;
  starts.forEach((s, i) => {
    if (sc.t >= s) bi = i;
  });
  return { ...sc, bi, beat: beats[bi], bs: starts[bi], tb: sc.t - starts[bi] };
};

// headline that swaps per beat
const BeatLabel: React.FC<{ k: number; p: number; label: string; hi?: string; hiColor?: string }> = ({ k, p, label, hi, hiColor = C.accent }) => !label ? null : (
  <Zone top={285} height={245} center>
    <div key={k} style={enter(p, 40)}>
      <FitText text={label} maxSize={90} minSize={52} maxLines={2} lineHeight={1.3} hi={hi ? hi.split(" ") : []} hiStyle={{ color: hiColor }} />
    </div>
  </Zone>
);

// ======================= HookTitle =======================
export const HookTitle: React.FC<{ kicker: string; big: string; sub?: string; subAt?: Ref; shockAt?: Ref; icon?: string }> = ({ kicker, big, sub, subAt, shockAt, icon = "lock" }) => {
  const { t, at, pr } = useScene();
  const shock = shockAt ? at(shockAt) : 0.8;
  const pLock = pr(0, { damping: 10, stiffness: 200, mass: 0.7 });
  const crack = interpolate(t, [shock, shock + 0.25], [0, 1], clamp);
  const nBig = big.split(/\s+/).length;
  // big words land when they are spoken (word refs from shockAt.wi); hand plans without wi keep the old timing
  const wp = (i: number) =>
    pr(
      shockAt?.wi !== undefined ? Math.max(0.1, at({ line: shockAt.line, wi: shockAt.wi + i }) - 0.05) : i === 0 ? 0.25 : shock - 0.05 + (i - 1) * 0.08,
      { damping: 12, stiffness: 240, mass: 0.6 },
    );
  return (
    <AbsoluteFill>
      <Ground glow={[50, 34]} seed={21} />
      {icon ? <Zone top={260}>
        <div data-check="block" data-name="lock" style={{ position: "relative", width: 330, height: 330, ...pop(pLock) }}>
          <div style={{ position: "absolute", inset: -40, borderRadius: "50%", background: `radial-gradient(circle, rgba(255,79,26,${0.12 + crack * 0.25}), transparent 70%)` }} />
          {icon !== "lock" ? (
            <div style={{ position: "absolute", inset: -20 - 60 * interpolate(t, [shock, shock + 0.5], [0, 1], clamp), borderRadius: "50%", border: `6px solid ${C.accent}`, opacity: interpolate(t, [shock, shock + 0.1, shock + 0.5], [0, 1, 0], clamp) }} />
          ) : null}
          <div style={{ position: "absolute", inset: 30 }}>
            <Icon name={icon} size={270} color={crack > 0 ? C.accent : C.text} sw={2.6} />
          </div>
          <svg width={330} height={330} viewBox="0 0 440 440" style={{ position: "absolute", inset: 0, display: icon === "lock" ? "block" : "none" }}>
            {["M220 230 L196 280 L232 312 L205 372", "M220 230 L262 266 L250 320", "M196 280 L150 300"].map((d, i) => (
              <path key={i} d={d} fill="none" stroke={C.accent2} strokeWidth={8} strokeLinecap="round" strokeDasharray={300} strokeDashoffset={300 * (1 - crack)} />
            ))}
          </svg>
        </div>
      </Zone> : null}
      <Zone top={icon ? 620 : 380}>
        <div style={enter(pr(0.05))}>
          <FitText text={kicker} maxSize={62} minSize={38} maxLines={2} weight={800} color={C.muted} />
        </div>
        <FitText
          text={big}
          maxSize={170}
          minSize={64}
          maxLines={3}
          lineHeight={1.22}
          style={{ marginTop: 6 }}
          wordStyle={(i) => {
            // ghost words on screen from the first frames (big type immediately), filled when spoken
            const p = wp(Math.min(i, nBig - 1));
            const ghost = pr(0.08);
            return p > 0.02
              ? { ...GRAD_TEXT, paddingBottom: 6, transform: `scale(${1.15 - 0.15 * Math.min(1, p)})`, filter: p < 0.98 ? `blur(${(1 - p) * 6}px)` : undefined }
              : { color: "rgba(246,242,236,0.16)", paddingBottom: 6, opacity: Math.min(1, ghost * 1.5), transform: `translateY(${(1 - ghost) * 40}px)` };
          }}
        />
        {sub ? (
          <div
            data-check="text"
            data-name="sub"
            style={{ ...enter(pr(subAt ? at(subAt) : 1.5)), marginTop: 22, display: "flex", alignItems: "center", gap: 18, padding: "8px 30px", borderRadius: 999, background: C.surface2, border: `3px solid ${C.accent}` }}
          >
            <Icon name="lock" size={46} color={C.accent} sw={4} />
            <span dir="ltr" style={{ fontFamily: FONT_AR, fontWeight: 900, fontSize: 58, color: C.text }}>{sub}</span>
          </div>
        ) : null}
      </Zone>
    </AbsoluteFill>
  );
};

// ======================= PhoneMockup (generic invented UI) =======================
type PhoneBeat = { line: number; mode: "vault" | "attack" | "emails" | "devices" | "notification"; label: string; hi?: string; note?: string; icon?: string };

const Bar: React.FC<{ w: number; c?: string; h?: number }> = ({ w, c = "rgba(255,255,255,0.14)", h = 16 }) => (
  <div style={{ width: w, height: h, borderRadius: h, background: c }} />
);

const Row: React.FC<{ k: number; mode: string; tb: number; hot: boolean }> = ({ k, mode, tb, hot }) => {
  const jitter = mode === "attack" ? Math.sin(tb * 40 + k * 2.1) * 10 * Math.exp(-tb * 1.2) : 0;
  const tint = ["#3B82F6", "#A855F7", "#22C55E", "#EAB308", "#06B6D4", "#F97316"][k % 6];
  const email = mode === "emails";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 18, padding: "18px 20px", borderRadius: 22, background: hot ? "rgba(255,51,102,0.16)" : "rgba(255,255,255,0.04)", border: hot ? `2px solid ${C.accent2}` : "2px solid transparent", transform: `translateX(${jitter}px)` }}>
      <div style={{ width: 58, height: 58, borderRadius: 16, background: email ? C.surface2 : tint, opacity: email ? 1 : 0.85, display: "flex", alignItems: "center", justifyContent: "center", color: C.text, fontFamily: FONT_MONO, fontWeight: 700, fontSize: 30 }}>
        {email ? "@" : ""}
      </div>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10 }}>
        {email ? (
          <div dir="ltr" style={{ fontFamily: FONT_MONO, fontSize: 24, color: hot ? C.text : C.muted }}>•••••@•••••.com</div>
        ) : (
          <>
            <Bar w={150 + ((k * 53) % 90)} />
            <Bar w={90} h={12} c="rgba(255,255,255,0.08)" />
          </>
        )}
      </div>
      <div dir="ltr" style={{ fontFamily: FONT_MONO, color: hot ? C.accent2 : C.muted, fontSize: 26 }}>{hot ? "!" : "••••••"}</div>
    </div>
  );
};

export const PhoneMockup: React.FC<{ app: string; beats: PhoneBeat[]; layout?: "center" | "zoom" }> = ({ app, beats, layout = "center" }) => {
  const { bi, beat, bs, tb, pr } = useBeats(beats);
  const pPhone = pr(0);
  const mode = beat.mode;
  const red = mode === "attack" ? 1 - Math.min(1, tb / 2.5) * 0.6 : 0;
  const scan = mode === "emails" ? interpolate(tb, [0.2, 2.6], [0, 6], clamp) : -1;
  const headCol = mode === "vault" || mode === "notification" ? C.text : C.accent2;
  const zoom = layout === "zoom";
  // zoom layout: bigger phone, tilted, offset left so the list reads large
  const phoneStyle: React.CSSProperties = zoom
    ? { left: 150, width: 640, top: 20 + (1 - pPhone) * 700, transform: "rotate(-5deg)", transformOrigin: "50% 0%" }
    : { left: 270, width: 540, top: 30 + (1 - pPhone) * 700 };
  return (
    <AbsoluteFill>
      <Ground glow={[50, 52]} seed={31} />
      <BeatLabel k={bi} p={pr(bs)} label={beat.label} hi={beat.hi} />
      <div data-check="block" data-name="phone" style={{ position: "absolute", top: 540, left: 0, right: 0, height: 750, overflow: "hidden", maskImage: "linear-gradient(to bottom, black 80%, transparent)" }}>
        <div style={{ position: "absolute", height: 1060, borderRadius: 76, background: "#1d1c24", padding: 16, boxShadow: `0 40px 120px rgba(0,0,0,0.6), 0 0 ${80 * red}px rgba(255,51,102,${0.5 * red})`, ...phoneStyle }}>
          <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: 62, background: "#111018", overflow: "hidden", padding: "70px 26px 0" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 26 }}>
              <Icon name={mode === "vault" || mode === "notification" ? beat.icon ?? "lock" : "alert"} size={54} color={headCol} sw={4} />
              <div dir="ltr" style={{ fontFamily: FONT_AR, fontWeight: 900, fontSize: 40, color: C.text }}>{app}</div>
              <div style={{ flex: 1 }} />
              <div dir="ltr" style={{ fontFamily: FONT_MONO, fontSize: 20, color: headCol, letterSpacing: "0.12em" }}>{mode === "vault" ? "VAULT" : mode === "notification" ? "NOW" : "WARNING"}</div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {[0, 1, 2, 3, 4, 5].map((k) => (
                <Row key={k} k={k} mode={mode} tb={tb} hot={(mode === "emails" && scan > k) || (mode === "attack" && tb > 0.2 + k * 0.12 && k % 2 === 0)} />
              ))}
            </div>
            {mode === "emails" ? <div style={{ position: "absolute", left: 0, right: 0, top: 170 + scan * 106, height: 6, background: C.accent2, boxShadow: `0 0 30px ${C.accent2}` }} /> : null}
            {mode === "attack" ? (
              <>
                <AbsoluteFill style={{ background: `rgba(255,51,102,${0.28 * red * (0.7 + 0.3 * Math.sin(tb * 18))})` }} />
                <AbsoluteFill style={{ alignItems: "center", justifyContent: "flex-start", paddingTop: 230 }}>
                  <div style={{ ...pop(pr(bs + 0.05, { damping: 9, stiffness: 220, mass: 0.6 })), width: 250, height: 250, borderRadius: "50%", background: C.accent2, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 0 80px ${C.accent2}` }}>
                    <Icon name="alert" size={150} color={C.text} sw={4.5} />
                  </div>
                </AbsoluteFill>
              </>
            ) : null}
            {mode === "notification" ? (
              <div style={{ position: "absolute", left: 18, right: 18, top: 60 + (1 - pr(bs + 0.25, { damping: 13, stiffness: 200, mass: 0.7 })) * -220, display: "flex", flexDirection: "row-reverse", alignItems: "center", gap: 16, padding: "22px 20px", borderRadius: 28, background: "rgba(44,42,54,0.97)", border: `2px solid ${C.accent}`, boxShadow: "0 20px 50px rgba(0,0,0,0.6)" }}>
                <div style={{ flex: "0 0 auto", width: 70, height: 70, borderRadius: 18, background: GRAD, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <Icon name={beat.icon ?? "alert"} size={48} color={C.text} sw={4.5} />
                </div>
                <div style={{ flex: 1, display: "flex", justifyContent: "flex-end" }}>
                  <FitText text={beat.note ?? beat.label} maxWidth={zoom ? 470 : 380} maxSize={40} minSize={28} maxLines={2} weight={800} lineHeight={1.25} style={{ alignItems: "flex-end" }} lineStyle={{ textAlign: "right" }} />
                </div>
              </div>
            ) : null}
            {mode === "devices"
              ? [0, 1].map((k) => {
                  const p = pr(bs + 0.25 + k * 0.5, { damping: 12, stiffness: 190, mass: 0.7 });
                  return (
                    <div key={k} style={{ position: "absolute", left: k === 0 ? 40 : 250, top: 250 + k * 190, ...pop(p) }}>
                      <div style={{ position: "relative", width: 200, height: 160, borderRadius: 28, background: C.surface2, border: `3px solid ${C.accent}`, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 20px 50px rgba(0,0,0,0.6)" }}>
                        <Icon name={k === 0 ? "chip" : "phone"} size={90} color={C.text} sw={3.5} />
                        <div style={{ position: "absolute", top: -22, right: -22, width: 64, height: 64, borderRadius: "50%", background: C.accent, color: C.text, fontFamily: FONT_AR, fontWeight: 1000, fontSize: 44, display: "flex", alignItems: "center", justifyContent: "center" }}>?</div>
                      </div>
                    </div>
                  );
                })
              : null}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ======================= QuoteEvidence (statement + company reply) =======================
export const QuoteEvidence: React.FC<{ app?: string; stamp: string; stampAt?: Ref; title: string; reply?: string; replyAt?: Ref }> = ({ app = "", stamp, stampAt, title, reply = "", replyAt }) => {
  const { at, pr } = useScene();
  const ps = pr(stampAt ? at(stampAt) : 0.3, { damping: 9, stiffness: 260, mass: 0.6 });
  const pReply = pr(replyAt ? at(replyAt) : 99, { damping: 14, stiffness: 180, mass: 0.8 });
  return (
    <AbsoluteFill>
      <Ground glow={[50, 40]} seed={71} />
      <Zone top={290}>
        {app ? <div data-check="text" data-name="app" style={{ ...enter(pr(0)), display: "flex", alignItems: "center", gap: 14, padding: "10px 28px", borderRadius: 999, background: C.surface2, border: "2px solid rgba(255,255,255,0.12)" }}>
          <Icon name="lock" size={40} color={C.accent} sw={4} />
          <span dir="ltr" style={{ fontFamily: FONT_AR, fontWeight: 900, fontSize: 44, color: C.text }}>{app}</span>
        </div> : <div style={{ height: 66 }} />}
        <div data-check="block" data-name="statement" style={{ ...enter(pr(0.1)), position: "relative", marginTop: 40, width: 780, padding: "150px 20px 56px", borderRadius: 40, background: C.surface, border: `2px solid rgba(255,255,255,0.1)`, display: "flex", justifyContent: "center" }}>
          <FitText text={title} maxWidth={680} maxSize={110} minSize={46} maxLines={3} hi={title.split(" ").slice(-1)} hiStyle={{ color: C.accent2 }} />
          {/* stamp */}
          <div
            data-check="text"
            data-name="stamp"
            style={{
              position: "absolute", right: 40, top: 26, padding: "0px 30px 6px", border: `6px solid ${C.accent2}`, borderRadius: 18, color: C.accent2, background: C.bg,
              fontFamily: FONT_AR, fontWeight: 1000, fontSize: 64, lineHeight: 1.2,
              opacity: Math.min(1, ps * 2), transform: `rotate(-6deg) scale(${2.2 - 1.2 * ps})`, transformOrigin: "100% 0%",
            }}
          >
            {stamp}
          </div>
        </div>
        {/* reply bubble */}
        {reply ? <div style={{ ...enter(pReply, 40), marginTop: 70, display: "flex", flexDirection: "row-reverse", alignItems: "center", gap: 22, width: 780 }}>
          <div data-check="block" data-name="avatar" style={{ flex: "0 0 auto", width: 110, height: 110, borderRadius: "50%", background: GRAD, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width={60} height={60} viewBox="0 0 64 64">
              <path d="M10 56V20L32 8L54 20V56M10 56H54M22 56V36H42V56M20 26H24M30 26H34M40 26H44" fill="none" stroke={C.text} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div data-check="block" data-name="bubble" style={{ flex: 1, padding: "26px 30px", borderRadius: "40px 8px 40px 40px", background: C.text, display: "flex", justifyContent: "center" }}>
            <FitText text={reply} maxWidth={560} maxSize={64} minSize={40} maxLines={2} color={C.ink} weight={900} />
          </div>
        </div> : null}
      </Zone>
    </AbsoluteFill>
  );
};

// ======================= FlowDiagram (attacker -> accounts, then blocked) =======================
type FlowBeat = { line: number; mode: "attempts" | "blocked" | "flow"; label: string; hi?: string };
type Node = { label?: string; icon?: string };

export const FlowDiagram: React.FC<{ beats: FlowBeat[]; blockedTag?: string; from?: Node; to?: Node }> = ({ beats, blockedTag = "", from = { icon: "bot" }, to }) => {
  const { bi, beat, bs, tb, t, pr } = useBeats(beats);
  const blocked = beat.mode === "blocked";
  const flow = beat.mode === "flow";
  const linkCol = flow ? C.accent : C.accent2;
  const pWall = blocked ? pr(bs + 0.1, { damping: 12, stiffness: 170, mass: 0.8 }) : 0;
  const A = { x: 540, y: 660 };
  const users = [250, 540, 830].map((x) => ({ x, y: 1110 }));
  const wallY = 885;
  return (
    <AbsoluteFill>
      <Ground glow={[50, 48]} seed={81} />
      <BeatLabel k={bi} p={pr(bs)} label={beat.label} hi={beat.hi} hiColor={blocked ? C.success : C.accent} />
      {/* links */}
      <svg width={1080} height={1920} style={{ position: "absolute", inset: 0 }}>
        {users.map((u, k) => {
          const draw = interpolate(t, [0.2 + k * 0.15, 0.7 + k * 0.15], [0, 1], clamp);
          const cut = blocked ? (wallY - A.y) / (u.y - A.y) : 1; // stop at the wall
          return (
            <g key={k}>
              <line x1={A.x} y1={A.y} x2={A.x + (u.x - A.x) * draw} y2={A.y + (u.y - A.y) * draw} stroke={blocked ? "rgba(255,255,255,0.12)" : linkCol} strokeWidth={5} strokeDasharray="14 12" strokeDashoffset={-t * 90} />
              {/* packet dots travelling toward the account */}
              {[0, 1, 2].map((d) => {
                const ph = ((t * 0.9 + d / 3 + k * 0.17) % 1) * (blocked ? cut : 1);
                return draw >= 1 ? <circle key={d} cx={A.x + (u.x - A.x) * ph} cy={A.y + (u.y - A.y) * ph} r={10} fill={blocked ? C.muted : linkCol} /> : null;
              })}
            </g>
          );
        })}
      </svg>
      {/* attacker node */}
      <div data-check="block" data-name="attacker" style={{ position: "absolute", left: A.x - 95, top: A.y - 95, width: 190, height: 190, borderRadius: "50%", background: flow ? GRAD : C.accent2, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 0 70px rgba(255,51,102,0.5)`, ...pop(pr(0.05)) }}>
        <Icon name={from.icon ?? "bot"} size={120} color={C.text} sw={4} />
      </div>
      {from.label ? (
        <div style={{ position: "absolute", top: A.y - 95, left: 0, right: 0, display: "flex", justifyContent: "flex-end", paddingRight: 150 }}>
          <div style={{ width: 230, ...enter(pr(0.2)) }}>
            <FitText text={from.label} maxWidth={230} maxSize={50} minSize={34} maxLines={2} weight={900} color={C.muted} />
          </div>
        </div>
      ) : null}
      {/* accounts */}
      {users.map((u, k) => {
        const hit = beat.mode === "attempts" && tb > 0.6 + k * 0.4;
        const ok = false; // the script says the attack was stopped, NOT that accounts are safe: no green checks
        return (
          <div key={k} data-check="block" data-name={`acct${k}`} style={{ position: "absolute", left: u.x - 90, top: u.y - 20, width: 180, height: 170, borderRadius: 30, background: C.surface2, border: `3px solid ${hit ? C.accent2 : "rgba(255,255,255,0.14)"}`, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, ...pop(pr(0.1 + k * 0.1)) }}>
            {to?.icon ? <Icon name={to.icon} size={80} color={C.text} sw={3.5} /> : <div style={{ width: 62, height: 62, borderRadius: "50%", background: "rgba(255,255,255,0.18)" }} />}
            <Bar w={100} />
            {hit || ok ? (
              <div style={{ position: "absolute", top: -24, right: -24, width: 62, height: 62, borderRadius: "50%", background: hit ? C.accent2 : C.success, color: C.text, fontFamily: FONT_MONO, fontWeight: 800, fontSize: 34, display: "flex", alignItems: "center", justifyContent: "center" }}>
                {hit ? "✕" : "✓"}
              </div>
            ) : null}
          </div>
        );
      })}
      {to?.label ? (
        <Zone top={1180}>
          <div style={enter(pr(0.4))}>
            <FitText text={to.label} maxSize={52} minSize={34} maxLines={1} weight={900} color={C.muted} />
          </div>
        </Zone>
      ) : null}
      {/* wall */}
      {blocked && blockedTag ? (
        <div style={{ position: "absolute", left: 150, width: 780, top: wallY - 22, height: 44, borderRadius: 22, background: C.success, boxShadow: `0 0 50px ${C.success}`, transform: `scaleX(${pWall})`, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div data-check="text" data-name="blocked-tag" dir="ltr" style={{ fontFamily: FONT_MONO, fontWeight: 800, fontSize: 26, letterSpacing: "0.14em", color: C.bg, opacity: pWall > 0.8 ? 1 : 0 }}>{blockedTag}</div>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

// ======================= AlertCard (honesty beat, calm, paper ground) =======================
export const AlertCard: React.FC<{ kicker: string; title: string; items: { text: string; at: Ref }[] }> = ({ kicker, title, items }) => {
  const { at, pr } = useScene();
  const first = items.length ? at(items[0].at) : 0.9;
  return (
    <AbsoluteFill>
      <Ground tone="paper" seed={41} />
      <Zone top={290}>
        <div style={enter(pr(0))}>
          <FitText text={kicker} maxSize={52} minSize={36} maxLines={1} weight={800} color="#6B6577" />
        </div>
        <div style={{ ...enter(pr(0.5)), marginTop: 10 }}>
          <FitText text={title} maxSize={124} minSize={70} maxLines={2} color={C.ink} lineHeight={1.25} />
        </div>
        {/* card appears with its first row: never empty on screen */}
        {items.length ? <div data-check="block" data-name="card" style={{ marginTop: 44, width: 780, borderRadius: 40, background: "#FFFFFF", boxShadow: "0 30px 80px rgba(11,11,16,0.14)", padding: 30, display: "flex", flexDirection: "column", gap: 20, ...enter(pr(first - 0.12)) }}>
          {items.map((it, k) => {
            const s = at(it.at);
            const p = k === 0 ? 1 : pr(s, { damping: 14, stiffness: 170, mass: 0.8 });
            if (k > 0 && p < 0.01) return null;
            return (
              <div key={k} style={{ display: "flex", flexDirection: "row-reverse", alignItems: "center", gap: 22, padding: "18px 24px", borderRadius: 26, background: C.paper, ...enter(p, 30) }}>
                <FitText text={it.text} maxWidth={700} maxSize={58} minSize={40} maxLines={2} weight={900} color={C.ink} />
              </div>
            );
          })}
        </div> : null}
      </Zone>
    </AbsoluteFill>
  );
};

// ======================= Checklist (notes app card) =======================
export const Checklist: React.FC<{ title: string; items: { text: string; at: Ref }[] }> = ({ title, items }) => {
  const { at, pr, t } = useScene();
  return (
    <AbsoluteFill>
      <Ground glow={[50, 40]} seed={51} />
      <Zone top={290}>
        <div data-check="block" data-name="notes" style={{ ...enter(pr(0)), width: 800, borderRadius: 44, background: C.surface, border: "2px solid rgba(255,255,255,0.08)", boxShadow: "0 40px 100px rgba(0,0,0,0.5)", padding: "30px 40px 44px" }}>
          <div style={{ display: "flex", gap: 12, direction: "ltr" }}>
            {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => <div key={c} style={{ width: 22, height: 22, borderRadius: "50%", background: c }} />)}
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}>
            <FitText text={title} maxWidth={700} maxSize={110} minSize={60} maxLines={1} wordStyle={() => ({ color: C.accent })} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 34, marginTop: 24 }}>
            {items.map((it, k) => {
              const s = at(it.at);
              const p = pr(s);
              const chk = interpolate(t, [s + 0.35, s + 0.6], [0, 1], clamp);
              return (
                <div key={k} style={{ display: "flex", flexDirection: "row-reverse", alignItems: "center", gap: 26, minHeight: 90, ...enter(p, 30) }}>
                  <div style={{ flex: "0 0 auto", width: 78, height: 78, borderRadius: 22, border: `5px solid ${C.accent}`, background: chk > 0 ? C.accent : "transparent", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <svg width={50} height={50} viewBox="0 0 50 50">
                      <path d="M10 26L21 37L41 14" fill="none" stroke={C.text} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={50} strokeDashoffset={50 * (1 - chk)} />
                    </svg>
                  </div>
                  <div style={{ flex: 1, display: "flex", justifyContent: "flex-end" }}>
                    <FitText text={it.text} maxWidth={590} maxSize={64} minSize={42} maxLines={2} weight={900} lineHeight={1.3} hi={["password", "manager"]} hiStyle={{ color: C.accent }} style={{ alignItems: "flex-end" }} lineStyle={{ textAlign: "right" }} />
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

// ======================= QuestionCard =======================
export const QuestionCard: React.FC<{ small?: string; big: string; comment?: string; commentAt?: Ref; share?: string; shareAt?: Ref }> = ({ small = "", big, comment = "", commentAt, share = "", shareAt }) => {
  const { at, pr, t } = useScene();
  const cs = commentAt ? at(commentAt) : 99;
  const ts = Math.min(cs, 0.4);
  const typed = Math.round(interpolate(t, [ts, ts + 1.2], [0, comment.length], clamp));
  const sa = shareAt ? at(shareAt) : 99;
  const ps = pr(sa, { damping: 11, stiffness: 200, mass: 0.7 });
  const fly = interpolate(t, [sa + 0.6, sa + 1.2], [0, 1], clamp);
  return (
    <AbsoluteFill>
      <Ground glow={[50, 30]} seed={61} />
      <Zone top={280}>
        {small ? <div style={enter(pr(0))}>
          <FitText text={small} maxSize={70} minSize={40} maxLines={2} weight={800} color={C.muted} />
        </div> : null}
        {/* RTL line: the question mark lands at the sentence end (left), outside the LTR run */}
        <FitText text={big} maxSize={130} minSize={56} maxLines={3} lineHeight={1.2} wordStyle={() => ({ ...enter(pr(0.25), 60), ...GRAD_TEXT, paddingBottom: 6 })} />
        {comment ? <div data-check="block" data-name="composer" style={{ ...enter(pr(ts - 0.2)), marginTop: 50, width: 780, borderRadius: 999, background: C.surface, border: "2px solid rgba(255,255,255,0.12)", padding: "18px 22px", display: "flex", flexDirection: "row-reverse", alignItems: "center", gap: 20 }}>
          <div style={{ width: 76, height: 76, borderRadius: "50%", background: GRAD, flex: "0 0 auto" }} />
          <div dir="rtl" style={{ flex: 1, fontFamily: FONT_AR, fontWeight: 700, fontSize: 44, color: C.text, whiteSpace: "nowrap", overflow: "hidden" }}>
            {comment.slice(0, typed)}
            <span style={{ opacity: Math.floor(t * 2.5) % 2 ? 0 : 1, color: C.accent }}>|</span>
          </div>
        </div> : null}
        {share ? <div data-check="block" data-name="share" style={{ ...pop(ps), position: "relative", marginTop: 56, display: "flex", alignItems: "center", justifyContent: "center", padding: "18px 60px", borderRadius: 999, background: C.text }}>
          <FitText text={share} maxWidth={560} maxSize={60} minSize={36} maxLines={1} color={C.ink} />
          <svg width={66} height={66} viewBox="0 0 64 64" style={{ position: "absolute", left: -76, top: "50%", marginTop: -33, transform: `translate(${-fly * 500}px, ${-fly * 300}px) rotate(${-fly * 20}deg)`, opacity: 1 - fly * 0.8 }}>
            <path d="M58 6L6 28L26 36L34 58Z M58 6L26 36" fill="none" stroke={C.accent} strokeWidth={5} strokeLinejoin="round" />
          </svg>
        </div> : null}
      </Zone>
    </AbsoluteFill>
  );
};

// ======================= KeywordCard (default / fallback: caption-only scene) =======================
export const KeywordCard: React.FC<{ label: string; hi?: string; icon?: string; tone?: "dark" | "paper"; variant?: "ring" | "bar" | "paper" }> = ({ label, hi, icon = "chip", tone = "dark", variant = "ring" }) => {
  const { t, pr } = useScene();
  const pIcon = pr(0.15, { damping: 11, stiffness: 170, mass: 0.8 });
  const paper = tone === "paper";
  if (variant === "bar") {
    // big centred statement with a drawn accent bar and a small icon chip, no ring
    const bar = interpolate(t, [0.25, 0.7], [0, 1], clamp);
    return (
      <AbsoluteFill>
        <Ground glow={[50, 46]} seed={93} />
        <Zone top={430} height={560} center>
          <div data-check="block" data-name="chip" style={{ ...pop(pIcon), width: 120, height: 120, borderRadius: 34, background: GRAD, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 40 }}>
            <Icon name={icon} size={80} color={C.text} sw={4} />
          </div>
          <div style={enter(pr(0.05), 50)}>
            <FitText text={label} maxSize={130} minSize={64} maxLines={3} lineHeight={1.22} hi={hi ? hi.split(" ") : []} hiStyle={{ color: C.accent }} />
          </div>
          <div style={{ marginTop: 34, width: 420 * bar, height: 14, borderRadius: 7, background: GRAD }} />
        </Zone>
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill>
      <Ground tone={tone} glow={[50, 55]} seed={91} />
      <Zone top={280} height={450} center>
        <div style={enter(pr(0), 50)}>
          <FitText text={label} maxSize={112} minSize={60} maxLines={3} lineHeight={1.22} color={paper ? C.ink : C.text} hi={hi ? hi.split(" ") : []} hiStyle={{ color: C.accent }} />
        </div>
      </Zone>
      <Zone top={790}>
        <div data-check="block" data-name="icon" style={{ position: "relative", width: 420, height: 420, ...pop(pIcon) }}>
          <svg width={420} height={420} viewBox="0 0 420 420" style={{ position: "absolute", inset: 0, transform: `rotate(${t * 40}deg)` }}>
            <circle cx={210} cy={210} r={196} fill="none" stroke={C.accent} strokeWidth={4} strokeDasharray="8 18" opacity={0.7} />
            <circle cx={210} cy={14} r={12} fill={C.accent2} />
          </svg>
          <div style={{ position: "absolute", inset: 50, borderRadius: "50%", padding: 18, background: GRAD }}>
            <div style={{ width: "100%", height: "100%", borderRadius: "50%", background: paper ? C.paper : C.surface, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Icon name={icon} size={170} color={paper ? C.ink : C.text} sw={3} />
            </div>
          </div>
        </div>
      </Zone>
    </AbsoluteFill>
  );
};

// ======================= BigNumber (counts up when the number is spoken) =======================
const parseNum = (s: string) => {
  const m = s.match(/^([^\d]*)([\d][\d,. ]*)(.*)$/);
  if (!m) return null;
  const raw = m[2].trim();
  const dec = raw.includes(".") ? raw.split(".")[1].replace(/\D/g, "").length : 0;
  const v = parseFloat(raw.replace(/[, ]/g, ""));
  return Number.isFinite(v) ? { pre: m[1], v, dec, post: m[3], comma: raw.includes(",") } : null;
};

export const BigNumber: React.FC<{ number: string; numberAt?: Ref; unit?: string; label?: string; hi?: string }> = ({ number, numberAt, unit, label, hi }) => {
  const { t, at, pr } = useScene();
  const t0 = numberAt ? Math.max(0.2, at(numberAt) - 0.1) : 0.3;
  const n = /^\D*\d/.test(number) && number.split(" ").length === 1 ? parseNum(number) : null;
  const k = interpolate(t, [t0, t0 + 0.9], [0, 1], { ...clamp, easing: (x) => 1 - Math.pow(1 - x, 3) });
  let shown = number;
  if (n) {
    const val = n.v * k;
    let body = val.toFixed(n.dec);
    if (n.comma) body = Number(body).toLocaleString("en-US", { minimumFractionDigits: n.dec, maximumFractionDigits: n.dec });
    shown = `${n.pre}${body}${n.post}`;
  }
  const pN = pr(Math.min(t0 - 0.05, 0.35), { damping: 12, stiffness: 200, mass: 0.7 });
  return (
    <AbsoluteFill>
      <Ground glow={[50, 46]} seed={101} />
      {label ? <BeatLabel k={0} p={pr(0)} label={label} hi={hi} /> : null}
      <Zone top={560} height={420} center>
        {n ? (
          <div data-check="text" data-name="number" dir="ltr" style={{ ...enter(pN, 80), fontFamily: FONT_AR, fontWeight: 1000, fontSize: shown.length > 6 ? 200 : 280, lineHeight: 1.1, ...GRAD_TEXT, whiteSpace: "nowrap", paddingBottom: 10, maxWidth: W }}>
            {shown}
          </div>
        ) : (
          <FitText text={number} maxSize={190} minSize={90} maxLines={2} lineHeight={1.2} wordStyle={() => ({ ...enter(pN, 80), ...GRAD_TEXT, paddingBottom: 8 })} />
        )}
      </Zone>
      {unit ? (
        <Zone top={990}>
          <div style={enter(pr(t0 + 0.3), 30)}>
            <FitText text={unit} maxSize={84} minSize={48} maxLines={2} weight={900} />
          </div>
        </Zone>
      ) : null}
    </AbsoluteFill>
  );
};

// ======================= Timeline (items appear when spoken) =======================
export const Timeline: React.FC<{ label?: string; hi?: string; items: { text: string; at?: Ref }[] }> = ({ label, hi, items }) => {
  const { at, pr, t } = useScene();
  const its = items.slice(0, 4);
  const times = its.map((it, i) => (it.at ? at(it.at) : 0.4 + i * 0.6));
  const prog = interpolate(t, [times[0] ?? 0, (times[times.length - 1] ?? 0) + 0.4], [0, 1], clamp);
  const gap = 170;
  const top = 600;
  return (
    <AbsoluteFill>
      <Ground glow={[50, 50]} seed={111} />
      {label ? <BeatLabel k={0} p={pr(0)} label={label} hi={hi} /> : null}
      <div style={{ position: "absolute", top, left: 0, right: 0, height: gap * its.length }}>
        <div style={{ position: "absolute", right: 210, top: 20, width: 6, height: (gap * (its.length - 1)) * prog, background: GRAD, borderRadius: 3 }} />
        {its.map((it, i) => {
          const p = pr(times[i], { damping: 13, stiffness: 190, mass: 0.7 });
          return (
            <div key={i} style={{ position: "absolute", top: i * gap, right: 190, left: 150, display: "flex", flexDirection: "row-reverse", alignItems: "center", gap: 34, ...enter(p, 30) }}>
              <div style={{ flex: "0 0 auto", width: 46, height: 46, borderRadius: "50%", background: C.bg, border: `8px solid ${C.accent}` }} />
              <div style={{ flex: 1, display: "flex", justifyContent: "flex-end" }}>
                <FitText text={it.text} maxWidth={560} maxSize={64} minSize={40} maxLines={2} weight={900} lineHeight={1.25} style={{ alignItems: "flex-end" }} lineStyle={{ textAlign: "right" }} />
              </div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Mark } from "./Mark";
import { Caption, Ground, Icon, Mixed, Mono, Pill } from "./Kit";
import { C, FONT_AR, GRAD, T, ensureFonts } from "./tokens";

const S = T.safe;

// ---------- logo exports ----------
export const MarkPng: React.FC = () => {
  ensureFonts();
  return <Mark size={1080} />;
};

export const Wordmark: React.FC<{ tone: "dark" | "light"; bg: boolean }> = ({ tone, bg }) => {
  ensureFonts();
  return (
    <AbsoluteFill style={{ background: bg ? (tone === "dark" ? C.bg : C.paper) : "transparent", alignItems: "center", justifyContent: "center" }}>
      <Img src={staticFile(`logo/3lach-wordmark-on-${tone}.svg`)} style={{ width: "92%" }} />
    </AbsoluteFill>
  );
};

// ---------- avatar (Instagram crops to a circle) ----------
export const Avatar: React.FC = () => {
  ensureFonts();
  return (
    <AbsoluteFill style={{ background: C.bg, alignItems: "center", justifyContent: "center" }}>
      <AbsoluteFill style={{ background: `radial-gradient(50% 50% at 50% 50%, rgba(255,79,26,0.18), transparent 70%)` }} />
      <Mark size={1000} id="av" />
    </AbsoluteFill>
  );
};

// ---------- brand board (for review only) ----------
const Swatch: React.FC<{ name: string; hex: string; dark?: boolean }> = ({ name, hex, dark }) => (
  <div style={{ display: "flex", flexDirection: "column", gap: 10, width: 170 }}>
    <div style={{ height: 150, borderRadius: 24, background: hex, border: "2px solid rgba(255,255,255,0.12)" }} />
    <Mono size={20} color={dark ? C.muted : C.text}>{name}</Mono>
    <Mono size={20}>{hex}</Mono>
  </div>
);

export const BrandBoard: React.FC = () => {
  ensureFonts();
  return (
    <AbsoluteFill>
      <Ground />
      <AbsoluteFill style={{ padding: "140px 110px", display: "flex", flexDirection: "column", gap: 56 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 36 }}>
          <Mark size={220} id="bb" />
          <div>
            <div style={{ fontFamily: FONT_AR, fontWeight: 1000, fontSize: 120, color: C.text, lineHeight: 1 }}>
              3lach<span style={{ color: C.accent }}>.ai</span>
            </div>
            <div dir="rtl" style={{ fontFamily: FONT_AR, fontWeight: 800, fontSize: 52, color: C.muted, marginTop: 6 }}>
              <Mixed text="AI بالدارجة" />
            </div>
          </div>
        </div>
        <Mono color={C.accent}>01 · palette</Mono>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 28 }}>
          <Swatch name="bg / ink" hex={C.bg} />
          <Swatch name="surface" hex={C.surface} />
          <Swatch name="text" hex={C.text} />
          <Swatch name="paper" hex={C.paper} />
          <Swatch name="accent" hex={C.accent} />
          <Swatch name="accent2" hex={C.accent2} />
          <Swatch name="muted" hex={C.muted} />
          <Swatch name="success" hex={C.success} />
          <div style={{ display: "flex", flexDirection: "column", gap: 10, width: 368 }}>
            <div style={{ height: 150, borderRadius: 24, background: GRAD }} />
            <Mono size={20} color={C.text}>gradient (ring)</Mono>
          </div>
        </div>
        <Mono color={C.accent}>02 · type — Cairo 1000 / 800 · JetBrains Mono</Mono>
        <div dir="rtl" style={{ fontFamily: FONT_AR, color: C.text, display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ fontWeight: 1000, fontSize: 150, lineHeight: 1.05 }}>
            <Mixed text="شنو هو AI؟" hi={["AI؟"]} hiStyle={{ color: C.accent }} />
          </div>
          <div style={{ fontWeight: 800, fontSize: 72, lineHeight: 1.3 }}>
            <Mixed text="ChatGPT و Gemini و Claude كاملين LLM" hi={["LLM"]} hiStyle={{ color: C.accent }} />
          </div>
          <div style={{ fontWeight: 600, fontSize: 48, lineHeight: 1.5, color: C.muted }}>
            <Mixed text="جملة عادية فيها كلمات بحال API و GPU و 8GB بلا ما يتخربق الترتيب." />
          </div>
        </div>
        <Mono>mono label · 30px · 0123456789</Mono>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------- reel cover template ----------
export type CoverProps = {
  tag: string; // small topic tag (top right)
  headline: string; // white line
  highlight: string; // orange boxed line
  question: string; // white pill
  icon: "chip" | "phone" | "lock" | "alert" | "bot";
  badge?: string; // optional number badge, only from the script
};

export const Cover: React.FC<CoverProps> = ({ tag, headline, highlight, question, icon, badge }) => {
  ensureFonts();
  // Grid preview crops 3:4 -> keep everything in y 240..1680
  return (
    <AbsoluteFill>
      <Ground glow={[50, 40]} seed={7} />
      <AbsoluteFill style={{ width: "auto", height: "auto", top: 270, bottom: 260, left: 90, right: 90, display: "flex", flexDirection: "column", alignItems: "center" }}>
        <div style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Pill tone="ghost" size={32}>
            <span dir="ltr">@3lach.ai</span>
          </Pill>
          <Pill tone="accent" size={32}>
            <span dir="rtl"><Mixed text={tag} /></span>
          </Pill>
        </div>
        <div style={{ position: "relative", marginTop: 70, width: 500, height: 500 }}>
          <div style={{ position: "absolute", inset: 0, borderRadius: "50%", padding: 26, background: GRAD, boxShadow: "0 30px 90px rgba(255,79,26,0.35)" }}>
            <div style={{ width: "100%", height: "100%", borderRadius: "50%", background: C.surface, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Icon name={icon} size={260} color={C.text} sw={3} />
            </div>
          </div>
          {badge ? (
            <div
              style={{
                position: "absolute", right: -30, top: 10, minWidth: 150, height: 150, padding: "0 26px", borderRadius: 999,
                background: C.accent2, color: C.text, fontFamily: FONT_AR, fontWeight: 1000, fontSize: 74,
                display: "flex", alignItems: "center", justifyContent: "center", border: `10px solid ${C.bg}`,
              }}
            >
              <span dir="ltr">{badge}</span>
            </div>
          ) : null}
        </div>
        <div dir="rtl" style={{ marginTop: 70, textAlign: "center", fontFamily: FONT_AR, fontWeight: 1000, color: C.text }}>
          <div style={{ fontSize: 112, lineHeight: 1.15 }}>
            <Mixed text={headline} />
          </div>
          <div style={{ display: "inline-block", marginTop: 18, background: C.accent, padding: "4px 34px 14px", borderRadius: 22, fontSize: highlight.length > 12 ? Math.max(64, Math.round(1150 / highlight.length)) : 104, lineHeight: 1.2, whiteSpace: "nowrap" }}>
            <Mixed text={highlight} />
          </div>
        </div>
        <div style={{ marginTop: 54 }}>
          <Pill tone="light" size={46}>
            <span dir="rtl"><Mixed text={question} /></span>
          </Pill>
        </div>
        <div style={{ flex: 1 }} />
        <div dir="rtl" style={{ fontFamily: FONT_AR, fontWeight: 800, fontSize: 38, color: C.muted }}>
          <Mixed text="AI بالدارجة" />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------- intro sting (27 frames = 0.9 s) ----------
export const IntroSting: React.FC = () => {
  ensureFonts();
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ring = interpolate(f, [0, 10], [0, 1], { extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  const pop = spring({ frame: f - 3, fps, config: { damping: 11, stiffness: 220, mass: 0.7 } });
  const ai = interpolate(f, [7, 13], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.quad) });
  const word = spring({ frame: f - 11, fps, config: { damping: 14, stiffness: 200 } });
  // whip out upward with blur in the last 5 frames
  const out = interpolate(f, [22, 27], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.in(Easing.cubic) });
  const flash = interpolate(f, [9, 11, 15], [0, 0.5, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill>
      <Ground />
      <AbsoluteFill
        style={{
          alignItems: "center",
          justifyContent: "center",
          transform: `translateY(${-out * 1300}px) scaleY(${1 + out * 0.4})`,
          filter: `blur(${out * 30}px)`,
        }}
      >
        <div style={{ transform: `scale(${0.4 + pop * 0.6}) rotate(${(1 - pop) * -40}deg)` }}>
          <Mark size={560} ring={ring} ai={ai} id="st" />
        </div>
        <div
          style={{
            marginTop: 40,
            fontFamily: FONT_AR,
            fontWeight: 1000,
            fontSize: 120,
            color: C.text,
            opacity: word,
            transform: `translateY(${(1 - word) * 60}px)`,
            filter: `blur(${(1 - word) * 14}px)`,
          }}
        >
          3lach<span style={{ color: C.accent }}>.ai</span>
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ background: C.accent, opacity: flash, mixBlendMode: "screen" }} />
    </AbsoluteFill>
  );
};

// ---------- end card (2.5 s) ----------
// compact (bespoke reels): smaller mark and gaps, so the whole card (FOLLOW included) ends above the caption line 1270
export const EndCard: React.FC<{ line?: string; compact?: boolean }> = ({ line = "تابع باش تفهم AI بالدارجة", compact = false }) => {
  ensureFonts();
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const a = (d: number) => spring({ frame: f - d, fps, config: T.motion.spring });
  const blurIn = (d: number): React.CSSProperties => ({
    opacity: a(d),
    transform: `translateY(${(1 - a(d)) * 50}px)`,
    filter: `blur(${(1 - a(d)) * 12}px)`,
  });
  const tap = interpolate(f, [40, 46, 52], [1, 0.9, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const glow = interpolate(f, [46, 60], [0.8, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill>
      <Ground glow={[50, 42]} seed={11} />
      <AbsoluteFill data-check="block" data-name="endcard" style={{ width: "auto", height: "auto", top: S.top, bottom: compact ? 1920 - 1240 : S.bottom, alignItems: "center", justifyContent: "center", gap: compact ? 34 : 46 }}>
        <div style={blurIn(0)}>
          <Mark size={compact ? 260 : 340} ring={Math.min(1, f / 12)} id="ec" />
        </div>
        <div dir="rtl" style={{ ...blurIn(6), fontFamily: FONT_AR, fontWeight: 1000, fontSize: 150, color: C.text, lineHeight: 1 }}>
          تابع
        </div>
        <div style={{ ...blurIn(10), fontFamily: FONT_AR, fontWeight: 1000, fontSize: 96, color: C.text, lineHeight: 1 }}>
          <span dir="ltr">
            @3lach<span style={{ color: C.accent }}>.ai</span>
          </span>
        </div>
        <div dir="rtl" style={{ ...blurIn(14), fontFamily: FONT_AR, fontWeight: 700, fontSize: 48, color: C.muted, maxWidth: 780, textAlign: "center" }}>
          <Mixed text={line} />
        </div>
        <div style={{ ...blurIn(20), transform: `${blurIn(20).transform} scale(${tap})`, position: "relative" }}>
          <div style={{ position: "absolute", inset: -14, borderRadius: 999, boxShadow: `0 0 0 ${14 * (1 - glow)}px rgba(255,79,26,${glow})` }} />
          <Pill tone="grad" size={48}>
            <span dir="ltr" style={{ letterSpacing: "0.08em" }}>FOLLOW</span>
          </Pill>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------- one sample reel frame (hook + caption), still ----------
export const SampleFrame: React.FC<{ safe?: boolean }> = ({ safe = false }) => {
  ensureFonts();
  const words = "واش AI غادي ياخد ليك الخدمة؟".split(" ");
  return (
    <AbsoluteFill>
      <Ground glow={[55, 36]} seed={5} />
      <AbsoluteFill style={{ width: "auto", height: "auto", top: 300, left: S.left, right: S.right, alignItems: "center" }}>
        <Mono color={C.accent}>01 · السؤال</Mono>
        <div dir="rtl" style={{ marginTop: 40, fontFamily: FONT_AR, fontWeight: 1000, color: C.text, textAlign: "center", lineHeight: 1 }}>
          <div style={{ fontSize: 80, color: C.muted, fontWeight: 800 }}>واش</div>
          <div dir="ltr" style={{ fontSize: 420, lineHeight: 0.95, background: GRAD, WebkitBackgroundClip: "text", color: "transparent", filter: "drop-shadow(0 20px 60px rgba(255,79,26,0.35))" }}>
            AI
          </div>
          <div style={{ fontSize: 120, marginTop: 10 }}>غادي ياخد</div>
          <div style={{ display: "inline-block", fontSize: 120, marginTop: 24, background: C.text, color: C.ink, padding: "0 30px 16px", borderRadius: 24, transform: "rotate(-2deg)" }}>
            ليك الخدمة؟
          </div>
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ width: "auto", height: "auto", top: 1330, left: S.left, right: S.right, alignItems: "center" }}>
        <Caption words={words} active={1} />
      </AbsoluteFill>
      {safe ? <SafeOverlay /> : null}
    </AbsoluteFill>
  );
};

// review overlay: Instagram UI zones
export const SafeOverlay: React.FC = () => (
  <AbsoluteFill style={{ pointerEvents: "none" }}>
    <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: S.top, background: "rgba(0,200,255,0.18)" }} />
    <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: S.bottom, background: "rgba(0,200,255,0.18)" }} />
    <div style={{ position: "absolute", top: 880, bottom: S.bottom, right: 0, width: S.right, background: "rgba(0,200,255,0.18)" }} />
  </AbsoluteFill>
);

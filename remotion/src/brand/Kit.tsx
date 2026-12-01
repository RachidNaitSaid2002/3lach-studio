import React from "react";
import { AbsoluteFill } from "remotion";
import { C, FONT_AR, FONT_MONO, GRAD, T, noTashkeel } from "./tokens";

// ---------- grounds ----------
export const Ground: React.FC<{ tone?: "dark" | "paper"; glow?: [number, number]; seed?: number }> = ({
  tone = "dark",
  glow = [50, 38],
  seed = 3,
}) => {
  const dark = tone === "dark";
  const dot = dark ? "rgba(255,255,255,0.07)" : "rgba(11,11,16,0.09)";
  return (
    <AbsoluteFill style={{ background: dark ? C.bg : C.paper }}>
      <AbsoluteFill
        style={{
          background: dark
            ? `radial-gradient(60% 40% at ${glow[0]}% ${glow[1]}%, rgba(255,79,26,0.22), rgba(255,51,102,0.06) 55%, transparent 75%)`
            : `radial-gradient(70% 50% at ${glow[0]}% ${glow[1]}%, rgba(255,255,255,0.7), transparent 70%)`,
        }}
      />
      <AbsoluteFill
        style={{
          backgroundImage: `radial-gradient(${dot} 2.2px, transparent 2.6px)`,
          backgroundSize: "36px 36px",
          maskImage: "radial-gradient(80% 60% at 50% 45%, black, transparent 85%)",
        }}
      />
      {/* film grain: seeded SVG noise, deterministic */}
      <svg width="100%" height="100%" style={{ position: "absolute", opacity: dark ? 0.09 : 0.07, mixBlendMode: "overlay" }}>
        <filter id={`grain${seed}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={seed} stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter={`url(#grain${seed})`} />
      </svg>
      <AbsoluteFill
        style={{ background: "radial-gradient(120% 90% at 50% 50%, transparent 55%, rgba(0,0,0,0.45))", opacity: dark ? 1 : 0.25 }}
      />
    </AbsoluteFill>
  );
};

// ---------- small UI ----------
export const Pill: React.FC<{ children: React.ReactNode; tone?: "accent" | "ghost" | "light" | "grad"; size?: number; style?: React.CSSProperties }> = ({
  children,
  tone = "ghost",
  size = 34,
  style,
}) => {
  const bg = { accent: C.accent, ghost: "rgba(255,255,255,0.08)", light: C.text, grad: GRAD }[tone];
  const fg = tone === "light" ? C.ink : C.text;
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 12,
        padding: `${size * 0.32}px ${size * 0.75}px`,
        borderRadius: 999,
        background: bg,
        color: fg,
        fontFamily: FONT_AR,
        fontWeight: 800,
        fontSize: size,
        lineHeight: 1.2,
        border: tone === "ghost" ? "2px solid rgba(255,255,255,0.14)" : "none",
        ...style,
      }}
    >
      {children}
    </div>
  );
};

export const Mono: React.FC<{ children: React.ReactNode; color?: string; size?: number; style?: React.CSSProperties }> = ({
  children,
  color = C.muted,
  size = T.type.label,
  style,
}) => (
  <div
    style={{
      fontFamily: FONT_MONO,
      fontWeight: 600,
      fontSize: size,
      letterSpacing: "0.12em",
      textTransform: "uppercase",
      color,
      direction: "ltr",
      ...style,
    }}
  >
    {children}
  </div>
);

// Bidi rules for mixed Darija + Latin:
// - consecutive Latin words form ONE isolated LTR run ("password manager", "pCloud Pass")
// - trailing punctuation of a Latin word (؟ . ، …) is moved OUT of the LTR run, so in the RTL line it lands
//   at the sentence end (left side), e.g. "واش كتستعمل password manager؟"
// - a Latin word carrying punctuation ends its run.
const LATIN = /[A-Za-z0-9$%]/;
const TRAIL = /[؟?!.,،…:;]+$/;
export const isLatin = (w: string) => LATIN.test(w.replace(/^[^A-Za-z0-9\u0600-\u06FF]+/, "")[0] ?? "");

type Tok = { core: string; punct: string; latin: boolean; i: number; prefix: string };
const PREFIX = /^([\u0600-\u06FF\u0640]{1,3})([A-Za-z0-9$%].*)$/;
const toks = (words: string[]): Tok[] =>
  words.map((w, i) => {
    const pm = w.match(PREFIX);
    const prefix = pm ? pm[1] : "";
    const rest = pm ? pm[2] : w;
    const latin = isLatin(rest);
    const m = latin ? rest.match(TRAIL) : null;
    return { core: m ? rest.slice(0, -m[0].length) : rest, punct: m ? m[0] : "", latin, i, prefix };
  });

export const runs = (words: string[]) => {
  const out: { latin: boolean; items: Tok[] }[] = [];
  for (const t of toks(words)) {
    const last = out[out.length - 1];
    const lastTok = last?.items[last.items.length - 1];
    if (last && last.latin && t.latin && !lastTok!.punct && !t.prefix) last.items.push(t);
    else if (last && !last.latin && !t.latin) last.items.push(t);
    else out.push({ latin: t.latin, items: [t] });
  }
  return out;
};

// Renders a word list; style(i) gives the style of word i (same style is applied to its moved punctuation).
// a lone/prefixed و ف ل ب next to Latin is drawn with Noto Sans Arabic: unmistakably Arabic (owner review)
const CLITIC: React.CSSProperties = { fontFamily: '"Noto Sans Arabic", sans-serif', fontWeight: 700 };

const BidiWords: React.FC<{ words: string[]; style: (i: number) => React.CSSProperties; punctStyle?: (i: number) => React.CSSProperties }> = ({ words, style, punctStyle }) => {
  const rs = runs(words);
  return (
    <>
      {rs.map((r, k) => {
        const tail = r.latin ? r.items[r.items.length - 1] : null;
        const nextLatin = rs[k + 1]?.latin;
        const inner = r.items.map((t, j) => (
          <React.Fragment key={t.i}>
            <span
              data-bidi={r.latin ? "latin" : "ar"}
              data-i={t.i}
              style={{ display: "inline-block", ...style(t.i), ...(!r.latin && nextLatin && j === r.items.length - 1 && /^[وفلب]ـ?$/.test(t.core) ? CLITIC : {}) }}
            >
              {r.latin ? t.core : t.core + t.punct}
            </span>
            {j < r.items.length - 1 ? " " : null}
          </React.Fragment>
        ));
        const head = r.latin ? r.items[0] : null;
        return (
          <React.Fragment key={k}>
            {/* Arabic prefix of a Latin word ("وMeta"): its own RTL piece, visibly separated so the isolated و
                never reads as a Latin letter ("Metag") */}
            {head && head.prefix ? (
              <span data-bidi="prefix" data-i={head.i} style={{ display: "inline-block", marginInlineEnd: "0.22em", ...style(head.i), ...CLITIC }}>
                {head.prefix}
              </span>
            ) : null}
            {r.latin ? (
              <span dir="ltr" style={{ unicodeBidi: "isolate" }}>
                {inner}
              </span>
            ) : (
              inner
            )}
            {tail && tail.punct ? (
              <span data-bidi="punct" data-i={tail.i} style={{ ...(punctStyle ?? style)(tail.i) }}>
                {tail.punct}
              </span>
            ) : null}
            {k < rs.length - 1 ? " " : null}
          </React.Fragment>
        );
      })}
    </>
  );
};

export const Mixed: React.FC<{ text: string; hi?: string[]; hiStyle?: React.CSSProperties; styleOf?: (i: number) => React.CSSProperties }> = ({
  text,
  hi = [],
  hiStyle,
  styleOf,
}) => {
  const words = noTashkeel(text).split(/\s+/).filter(Boolean);
  const isHi = (w: string) => hi.includes(w) || hi.includes(w.replace(TRAIL, ""));
  if (!/[\u0600-\u06FF]/.test(text)) {
    // no Arabic at all (e.g. owner text "pCloud Pass: hjoum, 12 juin"): a plain LTR line, punctuation stays in place
    return (
      <span dir="ltr" style={{ unicodeBidi: "isolate" }}>
        {words.map((w, i) => (
          <React.Fragment key={i}>
            <span data-bidi="latin" data-i={i} style={{ display: "inline-block", ...(styleOf ? styleOf(i) : {}), ...(isHi(w) ? hiStyle ?? {} : {}) }}>{w}</span>
            {i < words.length - 1 ? " " : null}
          </React.Fragment>
        ))}
      </span>
    );
  }
  return <BidiWords words={words} style={(i) => ({ ...(styleOf ? styleOf(i) : {}), ...(isHi(words[i]) ? hiStyle ?? {} : {}) })} />;
};

// ---------- word-by-word caption ----------
export const Caption: React.FC<{ words: string[]; active: number; width?: number; size?: number; tone?: "dark" | "paper" }> = ({
  words,
  active,
  width = 780,
  size = T.type.caption,
  tone = "dark",
}) => {
  const paper = tone === "paper";
  const clean = words.map(noTashkeel);
  const st = (i: number): React.CSSProperties =>
    i === active
      ? { background: C.accent, color: C.text, borderRadius: 14, padding: "0 14px", textShadow: "none" }
      : i < active
        ? {}
        : { opacity: paper ? 0.4 : 0.35 };
  const pst = (i: number): React.CSSProperties => (i > active ? { opacity: paper ? 0.4 : 0.35 } : {});
  return (
    <div
      data-check="caption"
      dir="rtl"
      style={{
        width,
        textAlign: "center",
        fontFamily: FONT_AR,
        fontWeight: 900,
        fontSize: size,
        lineHeight: 1.45,
        color: paper ? C.ink : C.text,
        textShadow: paper ? "none" : "0 4px 18px rgba(0,0,0,0.55)",
      }}
    >
      <BidiWords words={clean} style={st} punctStyle={pst} />
    </div>
  );
};

// ---------- generic line icons (own drawings, no licence needed) ----------
export const ICONS = ["chip", "phone", "lock", "alert", "bot", "money", "chart", "globe", "user", "server", "mail", "eye", "brain", "clock", "car", "shield", "cloud", "camera", "code", "battery"] as const;
export type IconName = (typeof ICONS)[number];
export const Icon: React.FC<{ name: IconName | string; size: number; color?: string; sw?: number }> = ({
  name,
  size,
  color = C.text,
  sw = 3.2,
}) => {
  const p = { fill: "none", stroke: color, strokeWidth: sw, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const body = {
    chip: (
      <>
        <rect x="16" y="16" width="32" height="32" rx="5" {...p} />
        <rect x="25" y="25" width="14" height="14" rx="2" {...p} />
        {[24, 32, 40].map((v) => (
          <g key={v}>
            <path d={`M${v} 8v8M${v} 48v8M8 ${v}h8M48 ${v}h8`} {...p} />
          </g>
        ))}
      </>
    ),
    phone: (
      <>
        <rect x="18" y="6" width="28" height="52" rx="6" {...p} />
        <path d="M28 50h8" {...p} />
      </>
    ),
    lock: (
      <>
        <rect x="14" y="28" width="36" height="28" rx="5" {...p} />
        <path d="M22 28v-8a10 10 0 0 1 20 0v8M32 40v6" {...p} />
      </>
    ),
    alert: (
      <>
        <path d="M32 8L58 54H6Z" {...p} />
        <path d="M32 26v14M32 47v1" {...p} />
      </>
    ),
    bot: (
      <>
        <rect x="12" y="20" width="40" height="30" rx="8" {...p} />
        <path d="M32 20v-8M32 10v1M24 34v2M40 34v2M26 43h12" {...p} />
      </>
    ),
    money: (
      <>
        <rect x="6" y="16" width="52" height="32" rx="5" {...p} />
        <circle cx="32" cy="32" r="8" {...p} />
        <path d="M14 24v1M50 39v1" {...p} />
      </>
    ),
    chart: <path d="M8 56h48M14 48V34M26 48V24M38 48V30M50 48V12" {...p} />,
    globe: (
      <>
        <circle cx="32" cy="32" r="24" {...p} />
        <path d="M8 32h48M32 8c-8 8-8 40 0 48M32 8c8 8 8 40 0 48" {...p} />
      </>
    ),
    user: (
      <>
        <circle cx="32" cy="22" r="11" {...p} />
        <path d="M12 56c2-12 10-18 20-18s18 6 20 18" {...p} />
      </>
    ),
    server: (
      <>
        <rect x="10" y="8" width="44" height="20" rx="4" {...p} />
        <rect x="10" y="36" width="44" height="20" rx="4" {...p} />
        <path d="M18 18h1M18 46h1M30 18h16M30 46h16" {...p} />
      </>
    ),
    mail: (
      <>
        <rect x="6" y="14" width="52" height="36" rx="5" {...p} />
        <path d="M8 18l24 18 24-18" {...p} />
      </>
    ),
    eye: (
      <>
        <path d="M4 32s10-18 28-18 28 18 28 18-10 18-28 18S4 32 4 32Z" {...p} />
        <circle cx="32" cy="32" r="8" {...p} />
      </>
    ),
    brain: (
      <>
        <path d="M30 10c-8-2-16 4-15 11-6 2-8 10-4 15-3 6 2 14 9 14 2 4 7 5 10 3V10Z" {...p} />
        <path d="M34 10c8-2 16 4 15 11 6 2 8 10 4 15 3 6-2 14-9 14-2 4-7 5-10 3V10Z" {...p} />
        <path d="M22 26h6M36 34h6M22 40h6" {...p} />
      </>
    ),
    clock: (
      <>
        <circle cx="32" cy="32" r="24" {...p} />
        <path d="M32 18v15l10 6" {...p} />
      </>
    ),
    car: (
      <>
        <path d="M8 42V32l6-14h36l6 14v10H8Z" {...p} />
        <path d="M8 32h48" {...p} />
        <circle cx="18" cy="46" r="5" {...p} />
        <circle cx="46" cy="46" r="5" {...p} />
      </>
    ),
    shield: <path d="M32 6l22 8v16c0 14-10 24-22 28C20 54 10 44 10 30V14Z" {...p} />,
    cloud: <path d="M18 48h30a10 10 0 0 0 0-20 14 14 0 0 0-27-3 11 11 0 0 0-3 23Z" {...p} />,
    camera: (
      <>
        <rect x="6" y="18" width="52" height="36" rx="6" {...p} />
        <path d="M22 18l4-8h12l4 8" {...p} />
        <circle cx="32" cy="36" r="10" {...p} />
      </>
    ),
    code: <path d="M24 18L10 32l14 14M40 18l14 14-14 14M36 12l-8 40" {...p} />,
    battery: (
      <>
        <rect x="6" y="20" width="46" height="24" rx="5" {...p} />
        <path d="M56 28v8M14 28v8M22 28v8" {...p} />
      </>
    ),
  }[name as IconName] ?? null;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64">
      {body}
    </svg>
  );
};

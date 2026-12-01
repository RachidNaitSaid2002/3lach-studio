import React, { useLayoutEffect } from "react";
import { AbsoluteFill, continueRender, delayRender } from "remotion";
import { Caption, Mixed } from "../brand/Kit";
import { FitText } from "../brand/Fit";
import { C, FONT_AR, ensureFonts } from "../brand/tokens";

// Mixed Darija + Latin cases from real scripts. Rendered by scripts/test-bidi.mjs, which checks the measured
// visual order of every word: RTL between words, LTR inside a Latin run, prefix "و" right of its Latin word
// with a visible gap, trailing punctuation of a Latin word on the LEFT of the run.
export const BIDI_CASES = [
  "وMeta، S&P حطات عليها تحذير",
  "الـ password manager ديالك معرض للخطر؟",
  "بزاف، وOpenAI باقية من أغلى الشركات",
  "واش كتستعمل شي password manager؟",
  "سميتها Yangwang U9 Xtreme، من عند BYD.",
  "وBugatti؟ آخر رقم ديالها",
  "شوف شنو وقع لـ pCloud Pass.",
  "فـChatGPT ولا فـGemini؟",
  "Harvey: الكود مجاني و open source",
  "pCloud Pass: hjoum, 12 juin (test owner)",
];

const Probe: React.FC = () => {
  useLayoutEffect(() => {
    const h = delayRender("bidi-probe");
    (ensureFonts() ?? Promise.resolve()).then(() => document.fonts.ready).then(() =>
      requestAnimationFrame(() => {
        const out = Array.from(document.querySelectorAll<HTMLElement>("[data-case]")).map((row) => {
          const spans = Array.from(row.querySelectorAll<HTMLElement>("[data-bidi]")).map((s) => {
            const r = s.getBoundingClientRect();
            return { kind: s.dataset.bidi, i: Number(s.dataset.i), text: s.textContent, l: r.left, r: r.right, top: r.top };
          });
          return { id: row.dataset.case, text: row.dataset.text, spans };
        });
        console.log("BIDI_TEST " + JSON.stringify(out));
        continueRender(h);
      }),
    );
  }, []);
  return null;
};

export const BidiTest: React.FC = () => {
  ensureFonts();
  return (
    <AbsoluteFill style={{ background: C.bg, padding: 60, gap: 26, display: "flex", flexDirection: "column" }}>
      {BIDI_CASES.map((t, k) => (
        <React.Fragment key={k}>
          <div data-case={`mixed-${k}`} data-text={t} dir="rtl" style={{ fontFamily: FONT_AR, fontWeight: 900, fontSize: 44, color: C.text, whiteSpace: "nowrap" }}>
            <Mixed text={t} hi={["Meta"]} hiStyle={{ color: C.accent }} />
          </div>
          <div data-case={`caption-${k}`} data-text={t} style={{ whiteSpace: "nowrap" }}>
            <Caption words={t.split(" ")} active={1} width={1000} size={40} />
          </div>
        </React.Fragment>
      ))}
      <div data-case="fit-0" data-text={BIDI_CASES[0]}>
        <FitText text={BIDI_CASES[0]} maxSize={60} maxLines={1} maxWidth={960} />
      </div>
      <Probe />
    </AbsoluteFill>
  );
};

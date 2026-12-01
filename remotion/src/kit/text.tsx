// Visible text in bespoke scenes comes ONLY from the approved dictionary (screen.txt fields, script entities,
// checked short script spans) given by the harness. T("key") returns it; an unknown key throws -> the check fails.
import React, { createContext, useContext } from "react";
import { Mixed } from "../brand/Kit";
import { C, FONT_AR } from "../brand/tokens";

export type BespokeData = { texts: Record<string, string>; words: Record<string, number>; sceneStart: number };
export const BespokeCtx = createContext<BespokeData>({ texts: {}, words: {}, sceneStart: 0 });

export const useTexts = () => {
  const d = useContext(BespokeCtx);
  return (key: string): string => {
    if (!(key in d.texts)) throw new Error(`T(): unknown text key "${key}" (only keys from brief.json texts are allowed)`);
    return d.texts[key];
  };
};

// <Txt k="s06.headline" size={80} /> : the approved text, RTL with Latin runs isolated, tagged for the probe.
export const Txt: React.FC<{ k: string; size?: number; color?: string; weight?: number; dir?: "rtl" | "ltr"; style?: React.CSSProperties; hi?: string[]; hiColor?: string }> = ({
  k, size = 72, color = C.text, weight = 1000, dir, style, hi, hiColor = C.accent,
}) => {
  const T = useTexts();
  const text = T(k);
  const rtl = dir ?? (/[؀-ۿ]/.test(text) ? "rtl" : "ltr");
  return (
    <div data-proto-text="1" dir={rtl} style={{ fontFamily: FONT_AR, fontWeight: weight, fontSize: size, lineHeight: 1.25, color, textShadow: "0 8px 30px rgba(0,0,0,0.6)", ...style }}>
      <Mixed text={text} hi={hi} hiStyle={{ color: hiColor }} />
    </div>
  );
};

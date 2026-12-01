import React from "react";
import { AbsoluteFill, Sequence } from "remotion";
import { EndCard } from "../brand/BrandComps";
import { Ground } from "../brand/Kit";
import { ensureFonts } from "../brand/tokens";
import { Camera, Whip } from "./Camera";
import { Captions } from "./Captions";
import { SceneCtx } from "./anim";
import { AlertCard, BigNumber, Checklist, FlowDiagram, HookTitle, KeywordCard, PhoneMockup, QuestionCard, QuoteEvidence, Timeline } from "./library";
import { LayoutProbe } from "./Probe";
import { Advice, CaptionOnly, Flow2, Honesty, NumberCard, Statement, Steps } from "./auto";
import { Plan, refTime, sceneWindows } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const LIB: Record<string, React.FC<any>> = { HookTitle, PhoneMockup, QuoteEvidence, FlowDiagram, AlertCard, Checklist, QuestionCard, EndCard, KeywordCard, BigNumber, Timeline, Statement, CaptionOnly, NumberCard, Flow2, Steps, Honesty, Advice };
const OVERLAP = 6; // frames of whip overlap between scenes
const PAPER = new Set(["AlertCard", "Honesty"]); // scenes on light ground -> dark captions

export const Reel: React.FC<{ plan: Plan & { check?: boolean } }> = ({ plan }) => {
  ensureFonts();
  const fps = plan.fps;
  const wins = sceneWindows(plan);
  const endWin = wins.find((w) => w.sc.type === "EndCard");
  const shakes = plan.cues.filter((c) => c.shake).map((c) => ({ t: refTime(plan.lines, c.at), amp: c.shake! }));
  return (
    <AbsoluteFill>
      <Ground />
      {wins.map(({ sc, s, e }, k) => {
        const from = Math.round(s * fps);
        const last = k === wins.length - 1;
        const dur = Math.round(e * fps) - from + (last ? 0 : OVERLAP);
        const Comp = LIB[sc.type] ?? LIB.KeywordCard;
        return (
          <Sequence key={k} from={from} durationInFrames={dur} name={`${k} ${sc.type}`}>
            <SceneCtx.Provider value={{ t0: s, lines: plan.lines, dur }}>
              <Whip dur={dur} first={k === 0} outF={last ? 0 : OVERLAP}>
                <Camera move={sc.camera ?? "drift"} dur={dur} shakes={shakes.filter((x) => x.t >= s && x.t < e).map((x) => ({ t: x.t - s, amp: x.amp }))}>
                  <Comp {...sc.props} />
                </Camera>
              </Whip>
            </SceneCtx.Provider>
          </Sequence>
        );
      })}
      <Captions
        lines={plan.lines}
        hideFrom={endWin ? endWin.s : Infinity}
        paper={wins.filter((w) => PAPER.has(w.sc.type) || (w.sc.props as { tone?: string; variant?: string }).tone === "paper" || (w.sc.props as { variant?: string }).variant === "paper").map((w) => [w.s, w.e])}
        big={wins.filter((w) => w.sc.type === "CaptionOnly").map((w) => [w.s, w.e])}
      />
      {plan.check ? <LayoutProbe /> : null}
    </AbsoluteFill>
  );
};

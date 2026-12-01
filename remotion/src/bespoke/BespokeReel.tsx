// Harness for bespoke reels: places each generated scene in its segment window (from words.json), linked by a short
// match dissolve with motion blur, captions on top, layout probe in check mode. Scenes get only { dur } and read
// texts / word times through the kit (Txt, useTexts, useWord) from this harness's context.
import React from "react";
import { AbsoluteFill, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { CameraMotionBlur } from "@remotion/motion-blur";
import { ensureFonts } from "../brand/tokens";
import { Captions } from "../reel/Captions";
import { Match } from "../kit/transitions";
import { BespokeCtx } from "../kit/text";
import { Probe } from "../kit/probe";
import { SCENES } from "./gen/scenes";
import { Brief } from "./types";

const OVERLAP = 0.12;

const Missing: React.FC<{ id: string }> = ({ id }) => {
  throw new Error(`scene ${id} missing in scenes.ts`);
};

const Stack: React.FC<{ b: Brief }> = ({ b }) => {
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill style={{ background: "#0B0B10" }}>
      {b.segments.map((g, k) => {
        const s = k === 0 ? 0 : g.s - OVERLAP;
        const e = k === b.segments.length - 1 ? b.duration : b.segments[k + 1].s;
        const Comp = SCENES[g.id] ?? (() => <Missing id={g.id} />);
        return (
          <Sequence key={g.id} from={Math.round(s * fps)} durationInFrames={Math.max(1, Math.round((e - s) * fps))} name={g.id}>
            <BespokeCtx.Provider value={{ texts: b.texts, words: b.words, sceneStart: s }}>
              {k === 0 ? <Comp dur={e - s} /> : <Match at={0} dur={OVERLAP}><Comp dur={e - s} /></Match>}
            </BespokeCtx.Provider>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

export const BespokeReel: React.FC<{ brief: Brief }> = ({ brief }) => {
  ensureFonts();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const cuts = brief.segments.slice(1).map((g) => g.s);
  const blur = cuts.some((c) => t >= c - 0.25 && t <= c + 0.1);
  const dive = cuts.some((c) => t >= c - 0.4 && t <= c + 0.4);
  return (
    <AbsoluteFill style={{ background: "#0B0B10" }}>
      {blur ? <CameraMotionBlur samples={6} shutterAngle={180}><Stack b={brief} /></CameraMotionBlur> : <Stack b={brief} />}
      {/* like the classic reel: no captions on the end card (its FOLLOW button sits where captions are) */}
      <Captions lines={brief.lines} hideFrom={brief.segments.find((g) => g.type === "EndCard")?.s ?? Infinity} />
      {brief.check ? <Probe dive={dive} /> : null}
    </AbsoluteFill>
  );
};

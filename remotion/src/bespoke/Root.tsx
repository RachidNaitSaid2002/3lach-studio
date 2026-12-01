import React from "react";
import { Composition, Still } from "remotion";
import { BespokeReel } from "./BespokeReel";
import { ReelCover } from "./Cover";
import { Brief } from "./types";

const EMPTY: Brief = { job: "", duration: 1, lines: [], segments: [], texts: {}, words: {} };
export const BespokeRoot: React.FC = () => (
  <>
    <Composition id="BespokeReel" component={BespokeReel} width={1080} height={1920} fps={30} durationInFrames={30}
      defaultProps={{ brief: EMPTY }} calculateMetadata={({ props }) => ({ durationInFrames: Math.ceil(props.brief.duration * 30) })} />
    <Still id="ReelCover" component={ReelCover} width={1080} height={1920}
      defaultProps={{ brief: EMPTY, title: "", scene: "S01", at: 1, hi: [] as string[], handle: "@3lach.ai", check: false }} />
  </>
);

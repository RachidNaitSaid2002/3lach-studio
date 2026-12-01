import React from "react";
import { Composition } from "remotion";
import { BespokeReel } from "./BespokeReel";
import { Brief } from "./types";

const EMPTY: Brief = { job: "", duration: 1, lines: [], segments: [], texts: {}, words: {} };
export const BespokeRoot: React.FC = () => (
  <Composition id="BespokeReel" component={BespokeReel} width={1080} height={1920} fps={30} durationInFrames={30}
    defaultProps={{ brief: EMPTY }} calculateMetadata={({ props }) => ({ durationInFrames: Math.ceil(props.brief.duration * 30) })} />
);

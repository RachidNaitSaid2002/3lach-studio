import React from "react";
import { AbsoluteFill, Composition, Still } from "remotion";
import { Character } from "../kit/art";
import { ProtoReel } from "./ProtoReel";
import { ProtoTimeline } from "./types";

const EMPTY: ProtoTimeline = {
  duration: 1, lines: [], cues: [],
  scenes: { s1: [0, 1], devices: [1, 2], attack: [2, 3], users: [3, 4], alerts: [4, 5] },
  ev: { risk: 0, name: 0, devPhone: 0, dev1: 0, dev2: 0, dev3: 0, attackSay: 0, hit: 0, users: 0, look: 0, notif: [] },
};

const CharacterSheet: React.FC = () => (
  <AbsoluteFill style={{ background: "#0B0B10", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 40 }}>
    <Character id="a" w={330} skin="#E0AC8A" hair="#5A3A22" shirt="#5B4A8C" lit={0} />
    <Character id="b" w={330} skin="#B97A5A" hair="#22181A" shirt="#7A3F45" lit={1} look={1} />
    <Character id="c" w={330} skin="#8D5B3E" hair="#141012" shirt="#2F6E73" lit={0.6} look={0.5} />
  </AbsoluteFill>
);

export const ProtoRoot: React.FC = () => (
  <>
  <Still id="CharacterSheet" component={CharacterSheet} width={1200} height={600} />
  <Composition id="ProtoReel" component={ProtoReel} width={1080} height={1920} fps={30} durationInFrames={30}
    defaultProps={{ tl: EMPTY }} calculateMetadata={({ props }) => ({ durationInFrames: Math.ceil(props.tl.duration * 30) })} />
  </>
);

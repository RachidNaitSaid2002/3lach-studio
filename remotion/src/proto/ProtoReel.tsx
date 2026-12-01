// 15 s motion-graphics prototype (job 7994050999-83). Separate composition + entry point: nothing used by the
// service is changed. Times come from words.json through props (scripts/proto-render.mjs).
import React, { useLayoutEffect } from "react";
import { AbsoluteFill, Sequence, continueRender, delayRender, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { CameraMotionBlur } from "@remotion/motion-blur";
import { ensureFonts } from "../brand/tokens";
import { Probe } from "../kit/probe";
import { Captions } from "../reel/Captions";
import { AlertsScene, AttackScene, DevicesScene, UsersScene, VaultScene } from "./scenes";
import { ProtoTimeline } from "./types";

const cl = { extrapolateLeft: "clamp" as const, extrapolateRight: "clamp" as const };

// a scene that enters through a circle opening at the screen centre (the keyhole of the previous scene)
const Iris: React.FC<{ from: number; dur: number; children: React.ReactNode }> = ({ from, dur, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const r = interpolate(frame / fps, [from, from + dur], [0, 1250], { ...cl });
  return <AbsoluteFill style={{ clipPath: `circle(${r}px at 540px 960px)` }}>{children}</AbsoluteFill>;
};

// cross-dissolve of a few frames on a matched element (both scenes show the same thing at the same place)
const Match: React.FC<{ at: number; dur: number; children: React.ReactNode }> = ({ at, dur, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return <AbsoluteFill style={{ opacity: interpolate(frame / fps, [at, at + dur], [0, 1], cl) }}>{children}</AbsoluteFill>;
};

const Stack: React.FC<{ tl: ProtoTimeline }> = ({ tl }) => {
  const { fps } = useVideoConfig();
  const S = tl.scenes, E = tl.ev;
  const seq = (w: [number, number]) => ({ from: Math.round(w[0] * fps), durationInFrames: Math.round((w[1] - w[0]) * fps) });
  const loc = (x: number, w: [number, number]) => x - w[0];
  return (
    <AbsoluteFill style={{ background: "#0B0B10" }}>
      <Sequence {...seq(S.s1)} name="1 vault">
        <VaultScene dur={S.s1[1] - S.s1[0]} risk={loc(E.risk, S.s1)} />
      </Sequence>
      <Sequence {...seq(S.devices)} name="2-3 devices">
        <Iris from={0} dur={S.s1[1] - S.devices[0]}>
          <DevicesScene dur={S.devices[1] - S.devices[0]} name={loc(E.name, S.devices)} devPhone={loc(E.devPhone, S.devices)}
            dev1={loc(E.dev1, S.devices)} dev2={loc(E.dev2, S.devices)} dev3={loc(E.dev3, S.devices)} appName="pCloud Pass" />
        </Iris>
      </Sequence>
      <Sequence {...seq(S.attack)} name="4 attack">
        <Match at={0} dur={S.devices[1] - S.attack[0]}>
          <AttackScene dur={S.attack[1] - S.attack[0]} say={loc(E.attackSay, S.attack)} hit={loc(E.hit, S.attack)} />
        </Match>
      </Sequence>
      <Sequence {...seq(S.users)} name="5 users">
        <Match at={0} dur={S.attack[1] - S.users[0]}>
          <UsersScene dur={S.users[1] - S.users[0]} users={loc(E.users, S.users)} look={loc(E.look, S.users)} />
        </Match>
      </Sequence>
      <Sequence {...seq(S.alerts)} name="6 alerts">
        <Match at={0} dur={S.users[1] - S.alerts[0]}>
          <AlertsScene dur={S.alerts[1] - S.alerts[0]} notif={E.notif.map((n) => loc(n, S.alerts))} />
        </Match>
      </Sequence>
    </AbsoluteFill>
  );
};

export const ProtoReel: React.FC<{ tl: ProtoTimeline }> = ({ tl }) => {
  ensureFonts();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const S = tl.scenes;
  // motion blur only around the transitions (it renders several sub-frames, too costly everywhere)
  const blurWins: [number, number][] = [[S.devices[0] - 0.12, S.s1[1] + 0.05], [S.attack[0] - 0.3, S.devices[1] + 0.05], [S.users[0] - 0.3, S.attack[1] + 0.05], [S.alerts[0] - 0.25, S.users[1] + 0.05]];
  const blur = blurWins.some(([a, b]) => t >= a && t <= b);
  // camera dives / pull-backs around each scene change: the screen-space mask handles them (reported as "masked")
  const diveWins: [number, number][] = [S.devices[0], S.attack[0], S.users[0], S.alerts[0]].map((b) => [b - 0.4, b + 0.4]);
  return (
    <AbsoluteFill style={{ background: "#0B0B10" }}>
      {blur ? (
        <CameraMotionBlur samples={6} shutterAngle={180}>
          <Stack tl={tl} />
        </CameraMotionBlur>
      ) : (
        <Stack tl={tl} />
      )}
      <Captions lines={tl.lines} />
      {tl.check ? <Probe dive={diveWins.some(([a, b]) => t >= a && t <= b)} /> : null}
    </AbsoluteFill>
  );
};

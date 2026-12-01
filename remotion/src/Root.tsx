import React from "react";
import { Composition, Still } from "remotion";
import { Reel } from "./reel/Reel";
import { BidiTest } from "./test/BidiTest";
import { Plan } from "./reel/types";
import { Avatar, BrandBoard, Cover, EndCard, IntroSting, MarkPng, SampleFrame, Wordmark } from "./brand/BrandComps";

const V = { width: 1080, height: 1920 };

export const RemotionRoot: React.FC = () => (
  <>
    <Still id="MarkPng" component={MarkPng} width={1080} height={1080} />
    <Still id="WordmarkDark" component={Wordmark} width={1600} height={480} defaultProps={{ tone: "dark" as const, bg: true }} />
    <Still id="WordmarkLight" component={Wordmark} width={1600} height={480} defaultProps={{ tone: "light" as const, bg: true }} />
    <Still id="WordmarkDarkT" component={Wordmark} width={1600} height={480} defaultProps={{ tone: "dark" as const, bg: false }} />
    <Still id="WordmarkLightT" component={Wordmark} width={1600} height={480} defaultProps={{ tone: "light" as const, bg: false }} />
    <Still id="Avatar" component={Avatar} width={1080} height={1080} />
    <Still id="BrandBoard" component={BrandBoard} {...V} />
    <Still
      id="Cover"
      component={Cover}
      {...V}
      defaultProps={{
        tag: "AI · خدمة",
        headline: "واش AI",
        highlight: "غادي ياخد خدمتك؟",
        question: "نتا شنو بان ليك؟",
        icon: "bot" as const,
        badge: undefined as string | undefined,
      }}
    />
    <Still id="SampleFrame" component={SampleFrame} {...V} defaultProps={{ safe: false }} />
    <Still id="SampleFrameSafe" component={SampleFrame} {...V} defaultProps={{ safe: true }} />
    <Composition id="IntroSting" component={IntroSting} durationInFrames={27} fps={30} {...V} />
    <Still id="BidiTest" component={BidiTest} width={1080} height={1920} />
    <Composition
      id="Reel"
      component={Reel}
      fps={30}
      {...V}
      durationInFrames={60}
      defaultProps={{ plan: { id: "empty", fps: 30, duration: 2, lines: [], scenes: [], cues: [] } as Plan }}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.ceil(props.plan.duration * props.plan.fps), fps: props.plan.fps })}
    />
    <Composition id="EndCard" component={EndCard} durationInFrames={75} fps={30} {...V} defaultProps={{ line: "تابع باش تفهم AI بالدارجة" }} />
  </>
);

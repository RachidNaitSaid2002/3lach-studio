import React from "react";
import { AbsoluteFill, interpolate } from "remotion";
import { Txt, useTexts, useWord, Car, World, Layer, FarLayer, C, useT } from "@kit";

export const S01: React.FC<{ dur: number }> = ({ dur }) => {
  const t = useT();
  const w = useWord();
  const T = useTexts();
  const hit = w("l0w3");
  const x = interpolate(t, [0, dur], [0, 300], { extrapolateRight: "clamp" });
  const items = ["S01.headline", "S01.ent1"];
  return (
    <AbsoluteFill style={{ background: C.bg, justifyContent: "center", alignItems: "center" }}>
      <World keys={[{ t: 0, x: 540, y: 960, z: 1 }]} hits={[hit]}>
        <Layer depth={0.25}><FarLayer /></Layer>
        <Layer depth={1}>
          <div style={{ position: "absolute", left: 140 + x, top: 700, translate: "-50% -50%", boxShadow: "0 20px 40px rgba(0,0,0,0.5)" }}><Car w={640} /></div>
          <Txt k="S01.headline" size={90} />
          {items.map((k) => <Txt key={k} k={k} size={40} />)}
          <div style={{ fontSize: 40 }}>{T("S01.ent1")}</div>
          {t > hit ? <Txt k="S01.ent1" /> : null}
        </Layer>
      </World>
    </AbsoluteFill>
  );
};

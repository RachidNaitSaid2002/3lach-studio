import React from "react";
import { AbsoluteFill } from "remotion";
import { C } from "../../src/kit";
import fs from "fs";

const LABEL = "Bugatti 490 km/h";
const AR = "أسرع طوموبيل";
export const S02: React.FC<{ dur: number }> = ({ dur }) => {
  const n = 490;
  const r = Math.random();
  const now = Date.now();
  const s = `${n} km/h`;
  fetch("http://x");
  return (
    <AbsoluteFill style={{ background: "url(http://evil/x.png)" }}>
      <div>سرعة</div>
      <div>{LABEL}</div>
      <div>{n}</div>
      <div>{s}</div>
      <div>{"2019"}</div>
      <div>{`${dur}`}</div>
      <div dangerouslySetInnerHTML={{ __html: AR }} />
    </AbsoluteFill>
  );
};

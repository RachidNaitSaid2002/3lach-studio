// Proto timeline: every time comes from words.json (line index + word index), resolved in scripts/proto-render.mjs.
export type Word = { w: string; s: number; e: number };
export type Line = { i: number; text: string; s: number; e: number; words: Word[] };
export type ProtoTimeline = {
  duration: number;
  lines: Line[];
  // scene windows (seconds, absolute)
  scenes: { s1: [number, number]; devices: [number, number]; attack: [number, number]; users: [number, number]; alerts: [number, number] };
  // events (seconds, absolute) — all from spoken words
  ev: {
    risk: number; name: number; devPhone: number; dev1: number; dev2: number; dev3: number;
    attackSay: number; hit: number; users: number; look: number; notif: number[];
  };
  cues: { t: number; sfx: string; gain?: number }[];
  check?: boolean; // layout probe (scripts/proto-check.mjs)
};

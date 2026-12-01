import type { Line } from "../reel/types";
// brief.json, built by renderer/bespoke.py from words.json + the APPROVED screen.txt
export type BriefSegment = { id: string; s: number; e: number; type: string; said: string; words: string[]; texts: string[] };
export type Brief = {
  job: string;
  duration: number;
  lines: Line[];
  segments: BriefSegment[];
  texts: Record<string, string>;   // the only visible texts allowed (T keys)
  words: Record<string, number>;   // word id "l1w13" -> absolute seconds
  check?: boolean;
};
export type SceneProps = { dur: number };

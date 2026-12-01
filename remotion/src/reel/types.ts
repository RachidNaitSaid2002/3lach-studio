export type Word = { w: string; s: number; e: number };
export type Line = { i: number; text: string; s: number; e: number; words: Word[] };
export type Ref = { line: number; word?: string; wi?: number }; // wi = word index in the line (exact), word = substring match

export type SceneSpec = {
  type: string;
  lines: number[];
  camera?: "pushIn" | "pullOut" | "panUp" | "panDown" | "drift" | "none";
  start?: Ref; // optional override of start (default: first line start)
  props: Record<string, unknown>;
};

export type Cue = { at: Ref; sfx?: string; shake?: number; offset?: number }; // offset: seconds after the word (sfx only)

export type Plan = {
  id: string;
  fps: number;
  duration: number; // seconds, voice + tail
  lines: Line[];
  scenes: SceneSpec[];
  cues: Cue[];
};

export const refTime = (lines: Line[], r: Ref): number => {
  const l = lines[r.line];
  if (!l) return 0;
  if (r.wi !== undefined && l.words[r.wi]) return l.words[r.wi].s;
  if (!r.word) return l.s;
  const w = l.words.find((x) => x.w.includes(r.word!));
  return w ? w.s : l.s;
};

// scene windows in seconds; scene 0 starts at 0, each scene ends where the next begins
export const sceneWindows = (plan: Plan) => {
  const starts = plan.scenes.map((sc, k) => (k === 0 ? 0 : sc.start ? refTime(plan.lines, sc.start) : plan.lines[sc.lines[0]].s - 0.12));
  return plan.scenes.map((sc, k) => ({ sc, s: starts[k], e: k + 1 < starts.length ? starts[k + 1] : plan.duration }));
};

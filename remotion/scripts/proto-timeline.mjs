// Prototype timeline from words.json: every event is a (line, word index, expected word); fails loudly on mismatch.
import fs from "node:fs";
import path from "node:path";

export function buildTimeline(jobDir) {
  const W = JSON.parse(fs.readFileSync(path.join(jobDir, "words.json"), "utf8"));
  const norm = (s) => s.replace(/[ً-ْٰـ]/g, "").replace(/[؟?!.,،…:;]/g, "");
  // every event = (line, word index, expected word): fails loudly if words.json does not match the script
  const word = (li, wi, expect) => {
    const w = W.lines[li].words[wi];
    if (!w || norm(w.w) !== norm(expect)) throw new Error(`word ${li}/${wi} is "${w?.w}", expected "${expect}"`);
    return w;
  };
  const at = (li, wi, e) => word(li, wi, e).s;
  const ev = {
    risk: at(0, 5, "للخطر"), name: at(0, 10, "pCloud"), devPhone: at(1, 0, "pCloud"),
    dev1: at(1, 6, "كيخدم"), dev2: at(1, 7, "فبزاف"), dev3: at(1, 9, "الأنظمة"),
    attackSay: at(1, 12, "تعرض"), hit: at(1, 13, "لهجوم"), users: at(1, 20, "المستخدمين"), look: at(1, 22, "كيشوفو"),
    notif: [at(1, 23, "أجهزة"), at(1, 24, "مجهولة"), at(1, 25, "كاتوصل"), at(1, 26, "للحسابات")],
  };
  const end = word(1, 27, "ديالهم").e + 0.5;
  const s1End = at(0, 6, "شوف");
  const devEnd = at(1, 10, "تأكد") - 0.1;
  const attEnd = at(1, 15, "هادشي") - 0.15;
  const usersEnd = ev.notif[0] - 0.05;
  const scenes = { s1: [0, s1End], devices: [s1End - 0.3, devEnd], attack: [devEnd - 0.12, attEnd], users: [attEnd - 0.12, usersEnd], alerts: [usersEnd - 0.12, end] };
  // sound on every important movement (gains are low; the mix also ducks them under the voice)
  const cues = [
    { t: 0, sfx: "whoosh.wav", gain: -12 },
    { t: ev.risk, sfx: "impact.wav", gain: -8 }, { t: ev.risk + 0.05, sfx: "alert.wav", gain: -18 },
    { t: s1End - 0.35, sfx: "whoosh.wav", gain: -10 },
    { t: ev.name, sfx: "pop.wav", gain: -14 },
    { t: ev.devPhone, sfx: "whip.wav", gain: -14 },
    { t: ev.dev1, sfx: "pop.wav", gain: -14 }, { t: ev.dev2, sfx: "pop.wav", gain: -14 }, { t: ev.dev3, sfx: "pop.wav", gain: -13 },
    { t: ev.dev3 + 0.15, sfx: "tick.wav", gain: -18 },
    { t: devEnd - 0.45, sfx: "whoosh.wav", gain: -11 },
    { t: ev.attackSay - 0.6, sfx: "riser.wav", gain: -16 },
    { t: ev.hit, sfx: "impact.wav", gain: -7 }, { t: ev.hit, sfx: "glitch.wav", gain: -14 },
    { t: attEnd - 0.4, sfx: "whip.wav", gain: -12 },
    { t: ev.look, sfx: "pop.wav", gain: -14 },
    { t: usersEnd - 0.35, sfx: "whoosh.wav", gain: -11 },
    ...ev.notif.map((t, i) => ({ t, sfx: i === 0 ? "alert.wav" : "pop.wav", gain: i === 0 ? -16 : -14 })),
  ];
  // captions: the first chunk is already fully visible on frame 0 (no fade from black)
  const lines = W.lines.filter((l) => l.s < end);
  if (lines[0]?.words[0]) { lines[0] = { ...lines[0], s: -0.3, words: [{ ...lines[0].words[0], s: -0.3 }, ...lines[0].words.slice(1)] }; }
  return { duration: end, lines, scenes, ev, cues };

}

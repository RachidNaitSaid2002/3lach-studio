// The new Parse must give EXACTLY the same TTS jobs + offset as the current Parse for script traffic.
import fs from "node:fs";
import assert from "node:assert/strict";
const oldWf = JSON.parse(fs.readFileSync(new URL("../3lach-all-in-one.export.json", import.meta.url)));
const newWf = JSON.parse(fs.readFileSync(new URL(process.env.WF || "../3lach-all-in-one-reel.json", import.meta.url)));
const get = (wf) => wf.nodes.find((n) => n.name === "Parse").parameters.jsCode;
const run = (code, json) => new Function("$json", code)(json);
const ME = 7994050999;
const script = (id, t) => ({ message_id: id, chat: { id: ME }, text: `STYLE (Voice: Puck): calm\n\nTEXT:\n${t}` });
const cases = [
  { result: [] },
  { result: [{ update_id: 1, callback_query: { id: "a", from: { id: ME }, data: "voice", message: script(10, "واحد.") } }] },
  { result: [{ update_id: 2, message: { message_id: 3, from: { id: ME }, chat: { id: ME }, text: "TEXT:\nجديد.", reply_to_message: script(10, "قديم.") } }] },
  { result: [{ update_id: 3, message: { message_id: 4, from: { id: ME }, chat: { id: ME }, text: "نص بلا TEXT", reply_to_message: script(11, "x") } }] },
  { result: [{ update_id: 4, callback_query: { id: "b", from: { id: 5 }, data: "voice", message: script(12, "y") } }] },
  { result: [{ update_id: 5, callback_query: { id: "c", from: { id: ME }, data: "voice", message: script(13, "z") } },
             { update_id: 6, callback_query: { id: "d", from: { id: ME }, data: "voice", message: script(13, "z") } }] },
  { result: [{ update_id: 7, message: { message_id: 5, from: { id: ME }, chat: { id: ME }, text: "hi" } }] },
];
let n = 0;
for (const c of cases) {
  const a = run(get(oldWf), c), b = run(get(newWf), c);
  if (!a.length) { assert.equal(b.length, 0); n++; continue; }
  assert.deepEqual({ offset: b[0].json.offset, jobs: b[0].json.jobs }, a[0].json);
  assert.equal(b[0].json.reel.length, 0);
  n++;
}
console.log(`parse compat: ${n}/${cases.length} cases identical to the current workflow`);

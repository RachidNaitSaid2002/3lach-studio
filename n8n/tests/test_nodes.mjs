// Run the Code nodes of the NEW workflow (read from the built JSON) with pinned Telegram payloads.
// node n8n/tests/test_nodes.mjs  -> exit 1 on any failure
import fs from "node:fs";
import assert from "node:assert/strict";

const wf = JSON.parse(fs.readFileSync(new URL(process.env.WF || "../3lach-all-in-one-reel.json", import.meta.url)));
const code = (name) => wf.nodes.find((n) => n.name === name).parameters.jsCode;
// minimal n8n Code-node sandbox
function run(name, { json = {}, items = [], nodes = {} }) {
  const $ = (n) => ({
    all: () => (nodes[n] || []).map((x) => (x.json ? x : { json: x })),
    first: () => { const a = nodes[n] || []; return a[0]?.json ? a[0] : { json: a[0] }; },
    itemMatching: (i) => { const a = nodes[n] || []; return a[i]?.json ? a[i] : { json: a[i] }; },
  });
  const $input = { all: () => items.map((x) => (x.json ? x : { json: x })) };
  return new Function("$json", "$input", "$", code(name))(json, $input, $);
}
let pass = 0, fail = 0;
const t = (title, fn) => { try { fn(); pass++; console.log("ok  ", title); } catch (e) { fail++; console.log("FAIL", title, "\n     ", e.message); } };

const ME = 7994050999, OTHER = 123456789;
const scriptMsg = { message_id: 50, chat: { id: ME }, text: "STYLE (Voice: Puck): x\n\nTEXT:\nالسطر اللول.\nالسطر التاني.",
  reply_markup: { inline_keyboard: [[{ text: "✅ Approve", callback_data: "voice" }]] } };
const audioMsg = { message_id: 51, chat: { id: ME }, audio: { file_id: "f" }, reply_markup: { inline_keyboard: [[{ text: "🎬 Reel", callback_data: "rl" }]] } };
const job = `${ME}-51`;
const reviewMsg = { message_id: 60, chat: { id: ME }, text: `🎬 Reel · ${job} · rev 3\nReply b ...\n\n06 headline: x`,
  reply_markup: { inline_keyboard: [[{ text: "✅ Approve", callback_data: `ap:${job}:3` }, { text: "❌ Cancel", callback_data: `cx:${job}:3` }]] } };
const reviewDoc = { message_id: 61, chat: { id: ME }, document: { file_id: "d" }, caption: `🎬 Reel · ${job} · rev 3 · screen.txt`,
  reply_markup: { inline_keyboard: [[{ text: "✅ Approve", callback_data: `ap:${job}:3` }]] } };
const upd = (...us) => ({ result: us.map((u, i) => ({ update_id: 900 + i, ...u })) });
const parse = (payload) => run("Parse", { json: payload })[0].json;

t("reply to a REVIEW message -> edits for that job + rev, never TTS", () => {
  const r = parse(upd({ message: { message_id: 70, from: { id: ME }, chat: { id: ME }, text: "06 headline: Bugatti: 490 km/h", reply_to_message: reviewMsg } }));
  assert.equal(r.jobs.length, 0);
  assert.deepEqual(r.reel, [{ action: "edit", method: "POST", path: `/jobs/${job}/edits`, body: { rev: 3, text: "06 headline: Bugatti: 490 km/h" }, job }]);
});
t("reply to the screen.txt DOCUMENT of a review -> edits too", () => {
  const r = parse(upd({ message: { message_id: 71, from: { id: ME }, chat: { id: ME }, text: "03 item2: -", reply_to_message: reviewDoc } }));
  assert.equal(r.jobs.length, 0);
  assert.equal(r.reel[0].action, "edit"); assert.equal(r.reel[0].body.rev, 3);
});
t("reply to a review whose buttons were removed -> job/rev from its first line", () => {
  const old = { ...reviewMsg, reply_markup: undefined };
  const r = parse(upd({ message: { message_id: 72, from: { id: ME }, chat: { id: ME }, text: "06 headline: y", reply_to_message: old } }));
  assert.equal(r.reel[0].path, `/jobs/${job}/edits`); assert.equal(r.jobs.length, 0);
});
t("reply to a SCRIPT message -> TTS job (unchanged), no reel action", () => {
  const r = parse(upd({ message: { message_id: 73, from: { id: ME }, chat: { id: ME }, text: "TEXT:\nنص جديد.", reply_to_message: scriptMsg } }));
  assert.equal(r.reel.length, 0);
  assert.equal(r.jobs.length, 1); assert.equal(r.jobs[0].text, "نص جديد. <short pause>"); assert.equal(r.jobs[0].edited, true);
});
t("✅ Approve on a script (callback 'voice') -> TTS job as before", () => {
  const r = parse(upd({ callback_query: { id: "c1", from: { id: ME }, data: "voice", message: scriptMsg } }));
  assert.equal(r.jobs.length, 1); assert.equal(r.reel.length, 0); assert.equal(r.jobs[0].callback_id, "c1");
});
t("🎬 Reel button under the audio -> create job with chat + audio message ids", () => {
  const r = parse(upd({ callback_query: { id: "c2", from: { id: ME }, data: "rl", message: audioMsg } }));
  assert.deepEqual(r.reel[0].body, { chat_id: ME, audio_message_id: 51 }); assert.equal(r.reel[0].path, "/jobs"); assert.equal(r.jobs.length, 0);
});
t("Approve / Cancel / Redo / Retry buttons carry job + rev", () => {
  for (const [p, a] of [["ap", "approve"], ["cx", "cancel"], ["rd", "redo"], ["rt", "retry"]]) {
    const r = parse(upd({ callback_query: { id: "c3", from: { id: ME }, data: `${p}:${job}:7`, message: reviewMsg } }));
    assert.equal(r.reel[0].path, `/jobs/${job}/${a}`); assert.deepEqual(r.reel[0].body, { rev: 7 });
  }
});
t("someone else: buttons, replies and /reels are all ignored", () => {
  const r = parse(upd(
    { callback_query: { id: "x", from: { id: OTHER }, data: `ap:${job}:3`, message: reviewMsg } },
    { callback_query: { id: "y", from: { id: OTHER }, data: "rl", message: audioMsg } },
    { message: { message_id: 80, from: { id: OTHER }, chat: { id: OTHER }, text: "06 headline: hack", reply_to_message: reviewMsg } },
    { message: { message_id: 81, from: { id: OTHER }, chat: { id: OTHER }, text: "TEXT:\nhack", reply_to_message: scriptMsg } },
    { message: { message_id: 82, from: { id: OTHER }, chat: { id: OTHER }, text: "/reels" } }));
  assert.equal(r.reel.length, 0); assert.equal(r.jobs.length, 0); assert.equal(r.offset, 905);
});
t("/reels -> list", () => {
  const r = parse(upd({ message: { message_id: 83, from: { id: ME }, chat: { id: ME }, text: "/reels" } }));
  assert.deepEqual(r.reel, [{ action: "list", method: "GET", path: "/jobs" }]);
});
t("mixed batch: TTS and reel actions in the same getUpdates", () => {
  const r = parse(upd(
    { callback_query: { id: "c1", from: { id: ME }, data: "voice", message: scriptMsg } },
    { message: { message_id: 84, from: { id: ME }, chat: { id: ME }, text: "06 headline: z", reply_to_message: reviewMsg } }));
  assert.equal(r.jobs.length, 1); assert.equal(r.reel.length, 1); assert.equal(r.reel[0].action, "edit");
});

// ---- events -> Telegram (one event per poll, already shaped by the service)
const tgEv = (seq, telegram) => ({ event: { seq, job, rev: 4, type: "x", telegram } });
t("one event -> exactly one Telegram message, seq kept for the ack", () => {
  const out = run("Events", { json: tgEv(7, { method: "sendMessage", text: "🎬 Reel · ...", reply_markup: { inline_keyboard: [[{ callback_data: `ap:${job}:4` }]] }, reply_parameters: { message_id: 51 } }) });
  assert.equal(out.length, 1); assert.equal(out[0].json.seq, 7); assert.equal(out[0].json.method, "sendMessage"); assert.ok(!out[0].json.file);
  const doc = run("Events", { json: tgEv(8, { method: "sendDocument", field: "document", file: `/jobs/${job}/screen`, caption: `🎬 Reel · ${job} · rev 4 · screen.txt` }) });
  assert.equal(doc.length, 1); assert.equal(doc[0].json.file, `/jobs/${job}/screen`); assert.ok(!doc[0].json.text);
  // the document caption is recognised by Parse as a review (reply to it = edits for rev 4)
  const r = parse(upd({ message: { message_id: 90, from: { id: ME }, chat: { id: ME }, text: "06 headline: q", reply_to_message: { message_id: 91, caption: doc[0].json.caption } } }));
  assert.equal(r.reel[0].body.rev, 4);
});
t("no event, or service down (error item) -> nothing, no failure", () => {
  assert.deepEqual(run("Events", { json: { event: null } }), []);
  assert.deepEqual(run("Events", { json: { error: { message: "connect ECONNREFUSED 127.0.0.1:8787" } } }), []);
});
t("defensive clamp: text <= 4096 and caption <= 1024 UTF-16 units even if the service sent more", () => {
  const big = "🎬".repeat(5000);
  const a = run("Events", { json: tgEv(1, { method: "sendMessage", text: big }) })[0].json;
  const b = run("Events", { json: tgEv(2, { method: "sendVideo", field: "video", file: "/v", caption: big }) })[0].json;
  const u16 = (x) => [...x].reduce((n, ch) => n + (ch.codePointAt(0) > 0xffff ? 2 : 1), 0);
  assert.ok(u16(a.text) <= 4096 && u16(b.caption) <= 1024);
});

// ---- wiring of the new workflow
const nodeBy = (n) => wf.nodes.find((x) => x.name === n);
const next = (n, o = 0) => (wf.connections[n]?.main?.[o] || []).map((c) => c.node);
t("after Send audio: Remove button first and always; then store; 🎬 Reel only if stored, else a message", () => {
  assert.deepEqual(next("Send audio"), ["Remove button"]);
  assert.deepEqual(next("Remove button"), ["Reel input"]);
  assert.deepEqual(next("Reel input"), ["Store script"]);
  assert.deepEqual(next("Store script"), ["Stored?"]);
  assert.deepEqual(next("Stored?", 0), ["Reel button"]);
  assert.deepEqual(next("Stored?", 1), ["Store failed"]);
  assert.ok(nodeBy("Stored?").parameters.conditions.conditions[0].leftValue.includes("statusCode === 200"));
});
t("service calls never stop the execution (service down = continue)", () => {
  for (const n of ["Store script", "Get events", "Call service"]) assert.equal(nodeBy(n).onError, "continueRegularOutput", n);
  for (const n of ["Store script", "Call service"]) assert.equal(nodeBy(n).parameters.options.response.response.neverError, true, n);
  for (const n of ["Store script", "Get events", "Call service", "Fetch file", "Ack event"])
    assert.ok(JSON.stringify(nodeBy(n).parameters.headerParameters).includes('"X-3lach"'), n);
});
t("no HTTP node has sendBody / sendHeaders / sendQuery as an expression (n8n then sends an empty body)", () => {
  for (const n of wf.nodes.filter((x) => x.type.endsWith("httpRequest"))) {
    for (const k of ["sendBody", "sendHeaders", "sendQuery"]) {
      const v = n.parameters[k];
      assert.ok(v === undefined || typeof v === "boolean", `${n.name}.${k} = ${JSON.stringify(v)}`);
    }
    if (n.parameters.sendBody === true && n.parameters.specifyBody === "json") assert.ok(String(n.parameters.jsonBody || "").length > 0, `${n.name}: JSON body missing`);
  }
});
t("Call service: always a JSON body; /reels stays a GET with method from the action", () => {
  const p = nodeBy("Call service").parameters;
  assert.equal(p.sendBody, true); assert.equal(p.specifyBody, "json");
  assert.ok(p.method.includes("$('Reel actions').item.json.method"));
  assert.ok(p.jsonBody.includes("$('Reel actions').item.json.body || {}"));
  const list = parse(upd({ message: { message_id: 83, from: { id: ME }, chat: { id: ME }, text: "/reels" } })).reel[0];
  assert.equal(list.method, "GET"); assert.equal(list.path, "/jobs");
});
t("ack after the Telegram send, by that event's own seq", () => {
  assert.deepEqual(next("Send text"), ["Ack event"]); assert.deepEqual(next("Send file"), ["Ack event"]);
  assert.ok(nodeBy("Ack event").parameters.jsonBody.includes("seq: $('Events').item.json.seq"));
  assert.ok(!nodeBy("Ack event").parameters.jsonBody.includes("upto"));
});
t("the current TTS path is unchanged (Confirm -> Jobs -> Ack -> Notify -> Mark busy -> Gemini TTS)", () => {
  const old = JSON.parse(fs.readFileSync(new URL("../3lach-all-in-one.export.json", import.meta.url)));
  for (const n of ["Jobs", "Ack", "Notify", "Mark busy", "Gemini TTS", "To audio", "Audio ok?", "Send audio", "Remove button", "Telegram", "Message"])
    assert.deepEqual(nodeBy(n).parameters, old.nodes.find((x) => x.name === n).parameters, n);
  assert.ok(next("Confirm").includes("Jobs"));
});

// ---- service replies
t("service reply: 409 on an old button -> warning text; 200 -> nothing; list -> rows", () => {
  const acts = [{ action: "approve" }, { action: "approve" }, { action: "list" }];
  const items = [{ statusCode: 409, body: { detail: "old message (rev 3); current rev is 4" } }, { statusCode: 200, body: {} }, { statusCode: 200, body: { jobs: [{ id: job, state: "review", rev: 4 }] } }];
  const out = run("Service reply", { items, nodes: { "Reel actions": acts } }).map((x) => x.json.text);
  assert.equal(out.length, 2); assert.ok(out[0].includes("current rev is 4")); assert.ok(out[1].includes(`${job} · review · rev 4`));
});
t("reel input: audio message id + exact script (no <short pause>) + binary from 'Audio ok?'", () => {
  const out = run("Reel input", {
    items: [{ json: { ok: true } }],
    nodes: { "Send audio": [{ json: { result: { message_id: 51 } } }], "Audio ok?": [{ json: { message_id: 50 }, binary: { data: { fileName: "3lach-50.wav" } } }], Jobs: [{ message_id: 50, text: "السطر اللول. <short pause>" }] },
  });
  assert.deepEqual(out[0].json, { chat_id: ME, audio_message_id: 51, script: "السطر اللول." });
  assert.equal(out[0].binary.data.fileName, "3lach-50.wav");
});
t("service down on a button -> one clear message", () => {
  const out = run("Service reply", { items: [{ json: { error: { message: "ECONNREFUSED" } } }], nodes: { "Reel actions": [{ action: "approve" }] } });
  assert.equal(out.length, 1); assert.ok(out[0].json.text.includes("ma jawbch"));
});
// ---- Phase 5 (v5 workflow): contact-sheet buttons, classic engine, reply to a sheet = redo with a note
if (code("Parse").includes("sheetOf")) {
  const sheetMsg = { message_id: 90, chat: { id: ME }, text: `🎨 Visuals · ${job} · rev 5 · bespoke\nS01 …`,
    reply_markup: { inline_keyboard: [[{ text: "✅ Render", callback_data: `vr:${job}:5` }, { text: "🔁 Redo", callback_data: `vd:${job}:5` }, { text: "📚 Library", callback_data: `vl:${job}:5` }]] } };
  const sheetPhoto = { message_id: 91, chat: { id: ME }, photo: [{ file_id: "p" }], caption: `🎨 Visuals · ${job} · rev 5 · 2/7` };
  t("v5: Render / Redo / Library buttons carry job + rev", () => {
    for (const [p, a] of [["vr", "visuals/render"], ["vd", "visuals/redo"], ["vl", "visuals/library"], ["vb", "visuals/bespoke"], ["vc", "visuals/classic"]]) {
      const r = parse(upd({ callback_query: { id: "v", from: { id: ME }, data: `${p}:${job}:5`, message: sheetMsg } }));
      assert.equal(r.reel[0].path, `/jobs/${job}/${a}`); assert.deepEqual(r.reel[0].body, { rev: 5 }); assert.equal(r.jobs.length, 0);
    }
  });
  t("v5: 🎞️ Classic -> approve with engine classic", () => {
    const r = parse(upd({ callback_query: { id: "a", from: { id: ME }, data: `ac:${job}:3`, message: reviewMsg } }));
    assert.equal(r.reel[0].path, `/jobs/${job}/approve`); assert.deepEqual(r.reel[0].body, { rev: 3, engine: "classic" });
  });
  t("v5: reply to a contact sheet (text or photo) -> redo with the note, never edits, never TTS", () => {
    for (const msg of [sheetMsg, sheetPhoto, { ...sheetMsg, reply_markup: undefined }]) {
      const r = parse(upd({ message: { message_id: 92, from: { id: ME }, chat: { id: ME }, text: "S06: bla tomobil", reply_to_message: msg } }));
      assert.deepEqual(r.reel, [{ action: "visuals/redo", method: "POST", path: `/jobs/${job}/visuals/redo`, body: { rev: 5, note: "S06: bla tomobil" }, job }]);
      assert.equal(r.jobs.length, 0);
    }
  });
  t("v5: reply to a ⏸️ blocked message -> bespoke again with that note (never TTS)", () => {
    const blocked = { message_id: 94, chat: { id: ME }, text: `⏸️ Visuals · ${job} · rev 6 · bespoke ma mmkench\nSabab: …`,
      reply_markup: { inline_keyboard: [[{ text: "⏳ 3awd bespoke", callback_data: `vb:${job}:6` }, { text: "📚 Library", callback_data: `vl:${job}:6` }, { text: "🎞️ Classic", callback_data: `vc:${job}:6` }]] } };
    const r = parse(upd({ message: { message_id: 95, from: { id: ME }, chat: { id: ME }, text: "S02: bla nas", reply_to_message: blocked } }));
    assert.equal(r.jobs.length, 0); assert.equal(r.reel[0].body.rev, 6); assert.equal(r.reel[0].job, job);
  });
  t("v5: someone else's sheet buttons / replies are ignored", () => {
    const r = parse(upd({ callback_query: { id: "x", from: { id: OTHER }, data: `vr:${job}:5`, message: sheetMsg } },
      { message: { message_id: 93, from: { id: OTHER }, chat: { id: OTHER }, text: "x", reply_to_message: sheetMsg } }));
    assert.equal(r.reel.length, 0); assert.equal(r.jobs.length, 0);
  });
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

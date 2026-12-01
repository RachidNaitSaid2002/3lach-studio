// Offline run of the v6 script source (no n8n, no TTS, no Telegram, no bespoke): real RSS -> Collect -> Score (Gemini
// Flash-Lite) -> Top -> Pick -> Sources/Fetch/Extract -> Writer (Gemini Flash) -> Check (+1 repair) -> Done -> Message.
// The same Code nodes as the built workflow are executed. The API key is read from a file by this process only, never
// printed, and removed from any error text.
// Usage: GEMINI_KEY_FILE=~/.config/3lach/gemini.env node n8n/tests/run_v6_offline.mjs <out_dir> [scripts=3]
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const OUT = process.argv[2] || "jobs/writer-test-v6";
const N_SCRIPTS = Number(process.argv[3] || 3);
const FORCE = process.env.FORCE_WRITER;   // "claude": skip Gemini, test the Claude fallback writer (renderer/writer.py)
const keyFile = (process.env.GEMINI_KEY_FILE || "").replace(/^~/, process.env.HOME);
const KEY = keyFile ? (fs.readFileSync(keyFile, "utf8").match(/^\s*GEMINI_API_KEY\s*=\s*"?([^"\s]+)"?/m) || [])[1] : "no-gemini-key";
if (!KEY) { console.error("no GEMINI_API_KEY=... line in the key file"); process.exit(2); }
const redact = (s) => String(s).split(KEY).join("[key]");
fs.mkdirSync(OUT, { recursive: true });

const wf = JSON.parse(fs.readFileSync(new URL("../3lach-all-in-one-reel-v6.json", import.meta.url)));
const node = (name) => wf.nodes.find((n) => n.name === name);
const wrap = (x) => (x && x.json ? x : { json: x });
const mem = {};                       // staticData (quota + Pick memory) for this offline run
const outputs = {};                   // node name -> items of its last run
function run(name, { json, items = [] } = {}) {
  const $ = (n) => ({ all: () => (outputs[n] || []).map(wrap), first: () => wrap((outputs[n] || [])[0]), get item() { return wrap((outputs[n] || [])[0]); } });
  const $input = { all: () => items.map(wrap), first: () => wrap(items[0]) };
  const $now = { setZone: () => ({ toFormat: () => new Date().toISOString().slice(0, 10) }) };
  const r = new Function("$json", "$input", "$", "$getWorkflowStaticData", "$now", node(name).parameters.jsCode)(json, $input, $, () => mem, $now);
  const out = (Array.isArray(r) ? r : [r]).map(wrap);
  outputs[name] = out.map((x) => x.json);
  return out.map((x) => x.json);
}
const log = (...a) => console.log(redact(a.join(" ")));
const UA = { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36" };
let calls = 0;
const claude = [];
const errors = [];
async function gemini(url, body, tries = 2) {   // Score node: maxTries 2; Write node: 1 (Check handles waits)
  for (let i = 0; i < tries; i++) {
    calls++;
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": KEY }, body: JSON.stringify(body), signal: AbortSignal.timeout(180000) });
      const j = await r.json();
      if (r.ok) return j;
      errors.push({ model: url.split("/models/")[1], status: r.status, error: JSON.parse(redact(JSON.stringify(j.error || j))) });
      if (i === tries - 1) return { error: { message: redact(`${r.status} ${JSON.stringify(j.error || j)}`) } };
    } catch (e) { errors.push({ model: url.split("/models/")[1], error: redact(e.message) }); if (i === tries - 1) return { error: { message: redact(e.message) } }; }
    await new Promise((s) => setTimeout(s, 5000));
  }
}
const decode = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const tag = (x, t) => { const m = x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)); return m ? decode(m[1]).trim() : ""; };
async function rss(url) {
  try {
    const xml = await (await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) })).text();
    return [...xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/g)].map((m) => {
      const x = m[0];
      const link = tag(x, "link") || (x.match(/<link[^>]*href="([^"]+)"/) || [])[1] || "";
      const date = tag(x, "pubDate") || tag(x, "published") || tag(x, "updated");
      const snippet = (tag(x, "description") || tag(x, "summary") || tag(x, "content")).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      return { title: tag(x, "title"), link, isoDate: date ? new Date(date).toISOString() : "", contentSnippet: snippet };
    });
  } catch (e) { return [{ error: e.message }]; }
}

const PICKED = path.join(OUT, "picked.json");
let pick;
if (process.env.RESUME === "1" && fs.existsSync(PICKED)) {   // same stories as the last run, no RSS / Score requests
  ({ top: outputs.Top, pick } = JSON.parse(fs.readFileSync(PICKED, "utf8")));
  if (process.env.ONLY) { const keep = process.env.ONLY.split(",").map(Number); pick = pick.map((p, i) => ({ ...p, _n: i + 1 })).filter((p) => keep.includes(p._n)); }
  log(`resume: ${pick.length} stories from ${PICKED}`);
} else {
  // 1. news (the 9 RSS nodes of the workflow)
  for (const n of wf.nodes.filter((n) => n.type.endsWith("rssFeedRead"))) outputs[n.name] = await rss(n.parameters.url);
  const batches = run("Collect");
  log(`collect: ${batches.length} batches`);
  // 2. score
  const sb = run("Score body", { items: batches });
  const scored = [];
  for (const b of sb) scored.push(b.engine === "gemini" ? await gemini(b.url, b.gemini_body) : { response: "{}" });
  run("Score out", { items: scored });
  const chk = run("Score check", { items: outputs["Score out"] });          // id + title of every result checked
  const again = [];
  if (!chk[0].skip) for (const r of chk) again.push(await gemini(r.url, r.gemini_body));
  const merged = run("Score merge", { items: chk[0].skip ? chk : again });
  const top = run("Top", { items: merged });
  pick = run("Pick", { items: top }).slice(0, N_SCRIPTS);
  fs.writeFileSync(PICKED, JSON.stringify({ top, pick }));
  log(`score: ${top.length} kept, picked ${pick.length}`);
}
// 3. scripts
const done = [];
for (const story of pick) {
  const reqs = run("Sources", { items: [story] });
  const fetched = [];
  for (const r of reqs) {
    try { fetched.push({ html: await (await fetch(r.url, { headers: UA, signal: AbortSignal.timeout(20000) })).text() }); }
    catch (e) { fetched.push({ error: e.message }); }
  }
  const ex = run("Extract", { items: fetched });
  const srcWords = ex[0].sources.map((s) => s.text).join(" ").split(/\s+/).filter(Boolean).length;
  log(`  sources: ${ex[0].sources.map((s) => `${s.id} ${s.kind} ${s.text.split(/\s+/).length}w`).join(", ")} (total ${srcWords} words)`);
  if (process.env.DRY === "1") continue;
  let item = FORCE ? { ...ex[0], story: ex[0], writer: FORCE, fallback_reason: "offline test asked by the owner (Gemini not called)" } : ex[0], result;
  for (let k = 0; k < 6; k++) {       // bounded: 2 content attempts + 2 waits at most (the code stops before)
    const p = run("Prompt", { items: [item] })[0];
    if (!p.call) { result = run("Done", { json: p })[0]; break; }
    let ans;
    if (p.writer === "claude") {
      const r = spawnSync("python3", ["renderer/writer.py"], { input: JSON.stringify(p.claude_req), encoding: "utf8", cwd: path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..") , timeout: 400000 });
      let res; try { res = JSON.parse(r.stdout.trim().split("\n").pop()); } catch (e) { res = { error: { message: redact((r.stderr || r.stdout || "").slice(-300)) } }; }
      calls++; claude.push({ ok: res.ok, reason: res.reason, model: res.model, cost_usd: res.cost_usd, wall_s: res.wall_s, used: res.used, limit: res.limit });
      ans = run("Claude out", { json: res })[0];
    } else ans = await gemini(p.url, p.body, 1);
    const c = run("Check", { json: ans })[0];
    log(`  ${story.title.slice(0, 60)} · ${p.model} · attempt ${c.attempt} · ${c.status} · ${c.words} words · ${c.problems.length} problems${c.wait_s ? ` · wait ${c.wait_s}s` : ""}`);
    if (!c.retry) { result = run("Done", { json: c })[0]; break; }
    if (c.wait_s) await new Promise((s) => setTimeout(s, c.wait_s * 1000));   // the n8n "Wait retry" node
    item = c;
  }
  done.push(result);
}
outputs.Done = done;
const msgs = run("Message", { items: done });
// 4. files to read
done.forEach((d, i) => {
  const f = path.join(OUT, `script-${d._n || i + 1}.txt`);
  fs.writeFileSync(f, [`# ${d.title}`, `status: ${d.status} · ${d.words} words · ~${d.seconds}s · attempts ${d.attempts}`,
    d.problems.length ? "problems:\n- " + d.problems.join("\n- ") : "", "sources:", ...(d.sources || []).map((s) => `  ${s.id} ${s.publisher} (${s.kind}) ${s.url}`),
    "numbers:", ...(d.numbers || []).map((n) => `  ${n.digits} = ${n.spoken}  <- ${n.source}: "${n.quote}"`),
    "evidence:", ...(d.evidence || []).map((e) => `  ${e.source}: "${e.quote}"`), "", d.tts || d.draft_tts || "(no script)", ""].filter((x) => x !== "").join("\n"));
});
fs.writeFileSync(path.join(OUT, "telegram-messages.txt"), msgs.map((m) => (m.approve ? "[✅ Approve button]\n" : "") + m.text).join("\n\n────────\n\n"));
fs.writeFileSync(path.join(OUT, "run.json"), redact(JSON.stringify({ requests: calls, claude_calls: claude, errors, quota: mem.quota, results: done.map((d) => ({ title: d.title, status: d.status, words: d.words, attempts: d.attempts, problems: d.problems, tokens: d.tokens })) }, null, 1)));
log(`done: ${done.filter((d) => d.status === "ok").length}/${done.length} ok · ${calls} Gemini requests · files in ${OUT}`);

"""Build "3lach - All in one (reel v6)" from the v5 JSON: the script source becomes the Gemini API (free tier), the TTS
stays as it is. v5 is never modified: this writes n8n/3lach-all-in-one-reel-v6.json (new id, inactive).
Changes vs v5: Score = Gemini Flash-Lite (gemma = option / fallback), Sources+Fetch+Extract = article + "also" links,
Writer = Gemini Flash structured JSON with harakat in ONE request (Harakat? / Harakat / Verify removed), Check on the
text without harakat, quota per day (Pacific), Message with sources. Usage: python3 n8n/build_v6.py"""
import copy, json, pathlib, re, uuid

HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE / "3lach-all-in-one-reel-v5.json"
OUT = HERE / "3lach-all-in-one-reel-v6.json"
CODE = HERE / "code" / "v6"
REFS = HERE.parent / "refs" / "scripts"
CRED = {"httpHeaderAuth": {"id": "18XGUaAd3AHDaVSE", "name": "Header Auth account"}}  # same credential as Gemini TTS

w = json.loads(SRC.read_text())
new = copy.deepcopy(w)
new["id"] = uuid.uuid5(uuid.NAMESPACE_URL, "3lach-reel-v6/" + w["id"]).hex[:16]
new["name"] = "3lach - All in one (reel v6)"
new["active"] = False
new["versionId"] = str(uuid.uuid5(uuid.NAMESPACE_URL, "3lach-reel-v6-version/" + w["id"]))
N = {n["name"]: n for n in new["nodes"]}
C = new["connections"]
quota = (CODE / "quota.js").read_text()


scorelib = (CODE / "score_lib.js").read_text()


def code(name):
    return (CODE / name).read_text().replace("//__QUOTA__", quota).replace("//__SCORELIB__", scorelib)


def node(name, type_, params, pos, version, extra=None):
    n = {"parameters": params, "id": str(uuid.uuid5(uuid.NAMESPACE_URL, "3lach-v6-node/" + name)), "name": name,
         "type": "n8n-nodes-base." + type_, "typeVersion": version, "position": pos}
    n.update(extra or {})
    new["nodes"].append(n)
    N[name] = n
    return n


def remove(name):
    new["nodes"][:] = [n for n in new["nodes"] if n["name"] != name]
    N.pop(name, None)
    C.pop(name, None)
    for src in C.values():
        for outs in src.get("main", []):
            outs[:] = [x for x in outs if x["node"] != name]


def link(a, b, out=0):
    m = C.setdefault(a, {"main": []})["main"]
    while len(m) <= out:
        m.append([])
    m[out].append({"node": b, "type": "main", "index": 0})


def unlink(a):
    C.pop(a, None)


def patch(name, pairs):
    js = N[name]["parameters"]["jsCode"]
    for a, b in pairs:
        assert a in js, f"{name}: anchor not found: {a[:60]}"
        js = js.replace(a, b, 1)
    N[name]["parameters"]["jsCode"] = js


def if_true(name, expr, pos):
    return node(name, "if", {"conditions": {"options": {"caseSensitive": True, "leftValue": "", "typeValidation": "strict", "version": 2},
        "conditions": [{"id": str(uuid.uuid5(uuid.NAMESPACE_URL, "3lach-v6-if/" + name)), "leftValue": expr, "rightValue": "",
                        "operator": {"type": "boolean", "operation": "true", "singleValue": True}}], "combinator": "and"}, "options": {}}, pos, 2.2)


def gemini_http(name, pos, batch_ms):
    return node(name, "httpRequest", {"method": "POST", "url": "={{ $json.url }}", "authentication": "genericCredentialType",
        "genericAuthType": "httpHeaderAuth", "sendBody": True, "specifyBody": "json",
        "jsonBody": "={{ JSON.stringify($json.body || $json.gemini_body) }}",
        "options": {"timeout": 180000, **({"batching": {"batch": {"batchSize": 1, "batchInterval": batch_ms}}} if batch_ms else {})}},
        pos, 4.2, {"credentials": CRED, "onError": "continueRegularOutput", "retryOnFail": True, "maxTries": 2, "waitBetweenTries": 5000})


# ---------------------------------------------------------------- Score: Gemini Flash-Lite, gemma = option / fallback
jb = N["Score"]["parameters"]["jsonBody"]
score_system = json.loads(re.search(r'system: (".*?(?<!\\)")', jb, re.S).group(1))
x, y = N["Score"]["position"]
unlink("Collect"); unlink("Score")
node("Score body", "code", {"jsCode": code("score_body.js").replace("__SCORE_SYSTEM__", json.dumps(score_system, ensure_ascii=False))}, [x - 200, y - 200], 2)
if_true("Score engine?", "={{ $json.engine === 'gemini' }}", [x, y - 200])
gemini_http("Score Gemini", [x + 200, y - 300], 4000)
N["Score"]["parameters"]["jsonBody"] = "={{ JSON.stringify($json.gemma_body) }}"
N["Score"]["position"] = [x + 200, y - 100]
node("Score out", "code", {"jsCode": code("score_out.js")}, [x + 400, y - 200], 2)
link("Collect", "Score body"); link("Score body", "Score engine?")
link("Score engine?", "Score Gemini", 0); link("Score engine?", "Score", 1)
link("Score Gemini", "Score out"); link("Score", "Score out")
# every result is checked (global id + title of its news); a batch with a mismatch gets ONE more request, else rejected
node("Score check", "code", {"jsCode": code("score_check.js")}, [x + 600, y - 200], 2)
if_true("Score retry?", "={{ $json.skip !== true }}", [x + 800, y - 200])
gemini_http("Score Gemini retry", [x + 1000, y - 300], 4000)
node("Score merge", "code", {"jsCode": code("score_merge.js")}, [x + 1200, y - 200], 2)
link("Score out", "Score check"); link("Score check", "Score retry?")
link("Score retry?", "Score Gemini retry", 0); link("Score retry?", "Score merge", 1)
link("Score Gemini retry", "Score merge"); link("Score merge", "Top")
patch("Collect", [("out.push({ json: { items, failed, list: items.map((n, id) => id + '. ' + n.title",
                   "out.push({ json: { items, failed, base: i, list: items.map((n, id) => (i + id) + '. ' + n.title")])

# ---------------------------------------------------------------- writer chain
for name in ("Harakat?", "Harakat", "Verify"):
    remove(name)
x, y = N["Fetch"]["position"]
for name in ("Loop", "Fetch", "Extract", "Prompt", "Write", "Check", "Retry?"):
    unlink(name)
node("Sources", "code", {"jsCode": code("sources.js")}, [x - 100, y - 160], 2)
N["Fetch"]["parameters"]["url"] = "={{ $json.url }}"
N["Fetch"]["onError"] = "continueRegularOutput"
N["Extract"]["parameters"] = {"jsCode": code("extract.js")}           # all items of this story at once
N["Prompt"]["parameters"] = {"jsCode": code("prompt.js").replace("__EXAMPLES__", json.dumps([p.read_text().strip() for p in sorted(REFS.glob("*.txt"))], ensure_ascii=False))}
if_true("Write?", "={{ $json.call }}", [N["Write"]["position"][0], y - 160])
remove("Write")
gemini_http("Write", [x + 820, y], 0)
N["Write"].update(retryOnFail=False, maxTries=1)  # the writer retries itself (Check: wait on 429-minute / 503, fallback model)
# Claude fallback writer: renderer service (local, header X-3lach), only after a Gemini API failure
if_true("Gemini?", "={{ $json.writer !== 'claude' }}", [x + 700, y - 160])
node("Write Claude", "httpRequest", {"method": "POST", "url": "http://127.0.0.1:8787/writer/claude", "sendHeaders": True,
     "headerParameters": {"parameters": [{"name": "X-3lach", "value": "reel"}]}, "sendBody": True, "specifyBody": "json",
     "jsonBody": "={{ JSON.stringify($json.claude_req) }}",
     "options": {"timeout": 360000, "response": {"response": {"fullResponse": False, "neverError": True}}}},
     [x + 820, y + 160], 4.2, {"onError": "continueRegularOutput"})
node("Claude out", "code", {"jsCode": code("claude_out.js")}, [x + 1000, y + 160], 2)
N["Check"]["parameters"] = {"mode": "runOnceForEachItem", "jsCode": code("check.js")}
N["Done"]["parameters"] = {"mode": "runOnceForEachItem", "jsCode": code("done.js")}
N["Message"]["parameters"] = {"jsCode": code("message.js")}
link("Loop", "Message", 0); link("Loop", "Sources", 1)
link("Sources", "Fetch"); link("Fetch", "Extract"); link("Extract", "Prompt"); link("Prompt", "Write?")
link("Write?", "Gemini?", 0); link("Write?", "Done", 1)
link("Gemini?", "Write", 0); link("Gemini?", "Write Claude", 1)
link("Write Claude", "Claude out"); link("Claude out", "Check")
link("Write", "Check"); link("Check", "Retry?")
node("Wait retry", "wait", {"amount": "={{ $json.wait_s || 0 }}"}, [N["Retry?"]["position"][0] + 100, y - 300], 1.1)
link("Retry?", "Wait retry", 0); link("Wait retry", "Prompt"); link("Retry?", "Done", 1)

# ---------------------------------------------------------------- cover + caption + sources (after the MP4)
patch("Parse", [
    ("for (const u of updates) {", """// a cover is recognised by its first line "🖼️ Cover · <job> · rev <n>" (photo caption or text)
function coverOf(msg) {
  if (!msg) return null;
  const h = /^🖼️ Cover · (-?\\d+-\\d+) · rev (\\d+)/.exec(String(msg.caption || msg.text || ''));
  return h ? { job: h[1], rev: Number(h[2]) } : null;
}
// the approved script message ends with "🖼️ Cover: …" and "🔖 kit <id>": never read by the TTS
const cutKit = (s) => String(s || '').split(/\\n+🖼️ Cover:|\\n+🔖 kit /)[0];
for (const u of updates) {"""),
    ("    const sh = sheetOf(m.reply_to_message);", """    const cv = coverOf(m.reply_to_message);
    if (cv) {                         // reply to a cover: its new title (checked by the service), NEVER a TTS job
      reel.push({ action: 'cover', method: 'POST', path: `/jobs/${cv.job}/cover`, body: { rev: cv.rev, title: m.text }, job: cv.job });
      continue;
    }
    const sh = sheetOf(m.reply_to_message);"""),
    ("const text = custom.includes('TEXT:') ? custom.split('TEXT:')[1].trim() : (custom || parts[1]).trim();",
     "const text = cutKit(custom.includes('TEXT:') ? custom.split('TEXT:')[1] : (custom || parts[1])).trim();\n"
     "  const kit = (/🔖 kit ([0-9a-f]{6,16})/.exec(String(source?.text || '')) || [])[1] || '';\n"
     "  const cover_title = ((/🖼️ Cover: (.*)/.exec(String(source?.text || '')) || [])[1] || '').trim().replace(/^-$/, '');"),
    ("jobs.push({ callback_id, message_id: source.message_id, style, text: text + ' <short pause>', edited: !!custom });",
     "jobs.push({ callback_id, message_id: source.message_id, style, text: text + ' <short pause>', edited: !!custom, kit, cover_title });"),
])
patch("Reel input", [
    ("const jobs = $('Jobs').all().map(i => i.json);", "const jobs = $('Jobs').all().map(i => i.json);\nconst kits = $getWorkflowStaticData('global').kits || {};"),
    ("script: String(job.text || '').replace(' <short pause>', '') }",
     "script: String(job.text || '').replace(' <short pause>', ''),\n"
     "    extra: JSON.stringify({ cover_title: job.cover_title || (kits[job.kit] || {}).cover_title || '', sources: (kits[job.kit] || {}).sources || [], numbers: (kits[job.kit] || {}).numbers || [] }) }"),
])
N["Store script"]["parameters"]["bodyParameters"]["parameters"].insert(3, {"name": "extra", "value": "={{ $json.extra || '' }}"})
patch("Events", [("const out = { seq: ev.seq, method: m.method, reply_markup: m.reply_markup || null, reply_parameters: m.reply_parameters || null };",
                  "const out = { seq: ev.seq, method: m.method, reply_markup: m.reply_markup || null, reply_parameters: m.reply_parameters || null,\n"
                  "  entities: m.entities || null, link_preview_options: m.link_preview_options || null };")])
jb = N["Send text"]["parameters"]["jsonBody"]
a = "reply_parameters: $('Events').item.json.reply_parameters }"
assert a in jb
N["Send text"]["parameters"]["jsonBody"] = jb.replace(a, "reply_parameters: $('Events').item.json.reply_parameters, entities: $('Events').item.json.entities, link_preview_options: $('Events').item.json.link_preview_options }")

patch("Pick", [
    ("const pick = [...safe, ...pool.filter(r => !safe.includes(r))].slice(0, SCRIPTS);\nmem.sent.push(...pick.map(r => ({ url: r.url, title: norm(r.title), at: Date.now() })));\nreturn pick.map(r => ({ json: { ...r, repeat: !fresh.length } }));",
     "// v6: up to RESERVE more stories, used ONLY while fewer than SCRIPTS scripts were written (a too-thin source or a\n"
     "// failed writer); bounded list, no loop. Memory is written by Done (stories that got a script or were too thin).\n"
     "const RESERVE = 3;\n"
     "const run = Date.now().toString(36);\n"
     "// sites that answer bots with a challenge page (and Google News links) only give the RSS snippet: such a story\n"
     "// is too thin unless another publisher has it ('also'). Stories with a readable article come first.\n"
     "const SNIPPET_ONLY = /(^|\\.)(thehackernews\\.com|news\\.google\\.com)$/i;\n"
     "const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\\./, ''); } catch (e) { return ''; } };\n"
     "const readable = (r) => !SNIPPET_ONLY.test(hostOf(r.url)) || (r.also || []).some(u => !SNIPPET_ONLY.test(hostOf(u)));\n"
     "const order = [...pool.filter(r => safe.includes(r) && readable(r)), ...pool.filter(r => !safe.includes(r) && readable(r)),\n"
     "  ...pool.filter(r => safe.includes(r) && !readable(r)), ...pool.filter(r => !safe.includes(r) && !readable(r))];\n"
     "const pick = order.slice(0, SCRIPTS + RESERVE);\n"
     "return pick.map((r, i) => ({ json: { ...r, repeat: !fresh.length, run, want: SCRIPTS, reserve: i >= SCRIPTS, readable: readable(r) } }));"),
])
# Top: after the best of each category, more stories (score >= 5, up to 8) so Pick has reserves and the owner ideas
patch("Top", [("return (good.length ? good : unique.slice(0, 5)).map(r =>",
               "const base = good.length ? good : unique.slice(0, 5);\n"
               "const more = unique.filter(r => !base.includes(r) && r.score >= 5).slice(0, Math.max(0, 8 - base.length));\n"
               "return [...base, ...more].map(r =>")])

# no secret in the file: Gemini auth only through the credential reference
blob = json.dumps(new)
assert not re.search(r"AIza[0-9A-Za-z_\-]{30,}|x-goog-api-key", blob), "API key in the workflow"
OUT.write_text(json.dumps(new, ensure_ascii=False, indent=2))
print(f"wrote {OUT.name}: {len(new['nodes'])} nodes (v5 {len(w['nodes'])}), id {new['id']}, active={new['active']}")

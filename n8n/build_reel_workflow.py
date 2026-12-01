"""Build the NEW workflow "3lach - All in one (reel)" from the export of the current one.
The current workflow is never modified: this writes n8n/3lach-all-in-one-reel.json (new id, inactive).
Usage: python3 n8n/build_reel_workflow.py          -> 3lach-all-in-one-reel.json     (Phase 4, the live one)
       python3 n8n/build_reel_workflow.py --v5     -> 3lach-all-in-one-reel-v5.json  (Phase 5: visuals buttons, new id)
"""
import copy, json, pathlib, sys, uuid

HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE / "3lach-all-in-one.export.json"
V5 = "--v5" in sys.argv
OUT = HERE / ("3lach-all-in-one-reel-v5.json" if V5 else "3lach-all-in-one-reel.json")
TAG = "3lach-reel-v5" if V5 else "3lach-reel"
SVC = "http://127.0.0.1:8787"
TG = "=https://api.telegram.org/bot{{ $env.TELEGRAM_BOT_TOKEN }}/"
OWNER = 7994050999  # same constant as the current workflow (Parse: const ME)

w = json.loads(SRC.read_text())
new = copy.deepcopy(w)
new["id"] = uuid.uuid5(uuid.NAMESPACE_URL, TAG + "/" + w["id"]).hex[:16]  # stable across rebuilds
new["name"] = "3lach - All in one (reel v5)" if V5 else "3lach - All in one (reel)"
new["active"] = False
new["versionId"] = str(uuid.uuid5(uuid.NAMESPACE_URL, TAG + "-version/" + w["id"]))
for k in ("shared", "tags", "pinData", "triggerCount"):
    new.pop(k, None)
N = {n["name"]: n for n in new["nodes"]}
C = new["connections"]


def node(name, type_, params, pos, version=None, extra=None):
    v = {"code": 2, "httpRequest": 4.2, "if": 2.2, "scheduleTrigger": 1.2}[type_] if version is None else version
    n = {"parameters": params, "id": str(uuid.uuid4()), "name": name, "type": f"n8n-nodes-base.{type_}", "typeVersion": v, "position": pos}
    n.update(extra or {})
    new["nodes"].append(n)
    N[name] = n
    return n


def link(a, b, out=0):
    C.setdefault(a, {"main": []})
    while len(C[a]["main"]) <= out:
        C[a]["main"].append([])
    C[a]["main"][out].append({"node": b, "type": "main", "index": 0})


SVC_HEADERS = {"sendHeaders": True, "headerParameters": {"parameters": [{"name": "X-3lach", "value": "reel"}]}}


def if_true(name, expr, pos):
    return node(name, "if", {"conditions": {"options": {"caseSensitive": True, "leftValue": "", "typeValidation": "strict", "version": 2},
                                            "conditions": [{"id": str(uuid.uuid4()), "leftValue": "=" + expr, "rightValue": "",
                                                            "operator": {"type": "boolean", "operation": "true", "singleValue": True}}],
                                            "combinator": "and"}, "options": {}}, pos)


# ---------------------------------------------------------------- 1. Parse: route TTS (unchanged) + reel actions
PARSE = (HERE / "code" / "parse.js").read_text()
N["Parse"]["parameters"]["jsCode"] = PARSE

x, y = N["Confirm"]["position"]
node("Reel actions", "code", {"jsCode": "return ($('Parse').first().json.reel || []).map(json => ({ json }));"}, [x + 220, y + 260])
link("Confirm", "Reel actions")
if_true("Has callback?", "{{ !!$json.callback_id }}", [x + 440, y + 260])
link("Reel actions", "Has callback?")
node("Ack reel", "httpRequest", {"method": "POST", "url": TG + "answerCallbackQuery", "sendBody": True, "specifyBody": "json",
                                 "jsonBody": "={{ JSON.stringify({ callback_query_id: $json.callback_id, text: $json.ack || '👌' }) }}", "options": {}}, [x + 660, y + 200])
link("Has callback?", "Ack reel", 0)
node("Call service", "httpRequest", {"method": "={{ $('Reel actions').item.json.method }}",
                                     "url": "={{ '" + SVC + "' + $('Reel actions').item.json.path }}", **SVC_HEADERS,
                                     # sendBody must be a plain boolean: as an expression n8n sent an EMPTY body (POST /jobs -> 500).
                                     # GET /jobs (/reels) gets "{}" as body, which the service ignores.
                                     "sendBody": True, "specifyBody": "json",
                                     "jsonBody": "={{ JSON.stringify($('Reel actions').item.json.body || {}) }}",
                                     "options": {"response": {"response": {"fullResponse": True, "neverError": True}}, "timeout": 15000}}, [x + 880, y + 260],
     extra={"onError": "continueRegularOutput"})
link("Ack reel", "Call service")
link("Has callback?", "Call service", 1)
node("Service reply", "code", {"jsCode": (HERE / "code" / "service_reply.js").read_text()}, [x + 1100, y + 260])
link("Call service", "Service reply")
node("Tell owner", "httpRequest", {"method": "POST", "url": TG + "sendMessage", "sendBody": True, "specifyBody": "json",
                                   "jsonBody": "={{ JSON.stringify({ chat_id: '" + str(OWNER) + "', text: $json.text }) }}", "options": {}}, [x + 1320, y + 260])
link("Service reply", "Tell owner")

# ---------------------------------------------------------------- 2. after Send audio
# Remove button (existing) runs first and always; then store script+audio; 🎬 Reel only if the service stored it.
x, y = N["Send audio"]["position"]
C["Send audio"]["main"] = [[{"node": "Remove button", "type": "main", "index": 0}]]
node("Reel input", "code", {"jsCode": (HERE / "code" / "reel_input.js").read_text()}, [x + 440, y + 200])
link("Remove button", "Reel input")
CONTINUE = {"onError": "continueRegularOutput"}  # service down: no failed execution, the voice flow is untouched
node("Store script", "httpRequest", {"method": "POST", "url": SVC + "/scripts", **SVC_HEADERS, "sendBody": True, "contentType": "multipart-form-data",
                                     "bodyParameters": {"parameters": [
                                         {"name": "chat_id", "value": "={{ $json.chat_id }}"},
                                         {"name": "audio_message_id", "value": "={{ $json.audio_message_id }}"},
                                         {"name": "script", "value": "={{ $json.script }}"},
                                         {"parameterType": "formBinaryData", "name": "audio", "inputDataFieldName": "data"}]},
                                     "options": {"response": {"response": {"fullResponse": True, "neverError": True}}, "timeout": 15000}},
     [x + 660, y + 200], extra=CONTINUE)
link("Reel input", "Store script")
if_true("Stored?", "{{ $json.statusCode === 200 }}", [x + 880, y + 200])
link("Store script", "Stored?")
node("Reel button", "httpRequest", {"method": "POST", "url": TG + "editMessageReplyMarkup", "sendBody": True, "specifyBody": "json",
                                    "jsonBody": "={{ JSON.stringify({ chat_id: '" + str(OWNER) + "', message_id: $('Reel input').item.json.audio_message_id, reply_markup: { inline_keyboard: [[{ text: '🎬 Reel', callback_data: 'rl' }]] } }) }}",
                                    "options": {}}, [x + 1100, y + 100])
link("Stored?", "Reel button", 0)
node("Store failed", "httpRequest", {"method": "POST", "url": TG + "sendMessage", "sendBody": True, "specifyBody": "json",
                                     "jsonBody": "={{ JSON.stringify({ chat_id: '" + str(OWNER) + "', text: '⚠️ script ma t-stockach f service (' + ($json.statusCode || 'tafi') + '): ma kaynch 🎬 Reel l had l-voice.', reply_parameters: { message_id: $('Reel input').item.json.audio_message_id, allow_sending_without_reply: true } }) }}",
                                     "options": {}}, [x + 1100, y + 300])
link("Stored?", "Store failed", 1)

# ---------------------------------------------------------------- 3. events: poll /events every 10 s, send to Telegram, ack
x, y = N["Check clicks"]["position"]
y += 700
node("Reel events", "scheduleTrigger", {"rule": {"interval": [{"field": "seconds", "secondsInterval": 10}]}}, [x, y])
node("Get events", "httpRequest", {"url": SVC + "/events", **SVC_HEADERS, "options": {"timeout": 10000}}, [x + 220, y],
     extra={"onError": "continueRegularOutput"})
link("Reel events", "Get events")
node("Events", "code", {"jsCode": (HERE / "code" / "events.js").read_text()}, [x + 440, y])
link("Get events", "Events")
if_true("Needs file?", "{{ !!$json.file }}", [x + 660, y])
link("Events", "Needs file?")
node("Fetch file", "httpRequest", {"url": "={{ '" + SVC + "' + $json.file }}", **SVC_HEADERS,
                                   "options": {"response": {"response": {"responseFormat": "file", "outputPropertyName": "data"}}}}, [x + 880, y - 100])
link("Needs file?", "Fetch file", 0)
node("Send file", "httpRequest", {"method": "POST", "url": "={{ '" + TG[1:] + "' + $('Events').item.json.method }}".replace("{{ '=", "{{ '"),
                                  "sendBody": True, "contentType": "multipart-form-data",
                                  "bodyParameters": {"parameters": [
                                      {"name": "chat_id", "value": str(OWNER)},
                                      {"name": "caption", "value": "={{ $('Events').item.json.caption }}"},
                                      {"name": "reply_markup", "value": "={{ JSON.stringify($('Events').item.json.reply_markup || {}) }}"},
                                      {"name": "reply_parameters", "value": "={{ JSON.stringify($('Events').item.json.reply_parameters || {}) }}"},
                                      {"parameterType": "formBinaryData", "name": "={{ $('Events').item.json.field }}", "inputDataFieldName": "data"}]},
                                  "options": {}}, [x + 1100, y - 100])
link("Fetch file", "Send file")
node("Send text", "httpRequest", {"method": "POST", "url": TG + "sendMessage", "sendBody": True, "specifyBody": "json",
                                  "jsonBody": "={{ JSON.stringify(Object.fromEntries(Object.entries({ chat_id: '" + str(OWNER) + "', text: $('Events').item.json.text, reply_markup: $('Events').item.json.reply_markup, reply_parameters: $('Events').item.json.reply_parameters }).filter(([k, v]) => v !== null && v !== undefined))) }}",
                                  "options": {}}, [x + 880, y + 100])
link("Needs file?", "Send text", 1)
node("Ack event", "httpRequest", {"method": "POST", "url": SVC + "/events/ack", **SVC_HEADERS, "sendBody": True, "specifyBody": "json",
                                  "jsonBody": "={{ JSON.stringify({ seq: $('Events').item.json.seq }) }}", "options": {}}, [x + 1320, y])
link("Send file", "Ack event")
link("Send text", "Ack event")

# the Send-file URL must be a plain expression: https://api.telegram.org/bot<token>/<method>
N["Send file"]["parameters"]["url"] = "={{ 'https://api.telegram.org/bot' + $env.TELEGRAM_BOT_TOKEN + '/' + $('Events').item.json.method }}"

OUT.write_text(json.dumps(new, ensure_ascii=False, indent=2))
print(f"wrote {OUT.name}: {len(new['nodes'])} nodes (was {len(w['nodes'])}), id {new['id']}, active={new['active']}")

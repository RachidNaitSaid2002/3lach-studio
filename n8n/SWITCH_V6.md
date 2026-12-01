# Switch v5 -> v6 (script source: Gemini, Claude fallback) — fish, in order

Rule: "(reel v5)" and "(reel v6)" are NEVER active together (one Telegram getUpdates consumer, one 10:00 run).
Nothing here is run by Claude: the owner runs each step.

## 0. Nothing running
```fish
cd ~/3lach-studio
set H 'X-3lach: reel'
curl -s -H $H http://127.0.0.1:8787/health; echo
curl -s -H $H 'http://127.0.0.1:8787/jobs?limit=30' | python3 -c 'import json,sys; b=[(j["id"],j["state"]) for j in json.load(sys.stdin)["jobs"] if j["state"] in ("queued","planning","approved","rendering","waiting_gpu","visuals")]; print("BUSY", b) if b else print("idle")'
```
Go on only with `idle` and `"queue":0,"visuals_queue":0`.

## 1. Service restart (adds POST /writer/claude)
```fish
systemctl --user restart 3lach-renderer; sleep 4
curl -s -H $H http://127.0.0.1:8787/health; echo
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H $H -H 'Content-Type: application/json' -d '{}' http://127.0.0.1:8787/writer/claude
```
Expected: `"engine":"bespoke"` and `400` (endpoint present, empty request refused; no Claude call).

## 2. Build v6
```fish
python3 n8n/build_v6.py
node n8n/tests/test_v6.mjs | tail -1
```

## 3. n8n UI: deactivate "3lach - All in one (reel v5)"
(From now on no workflow polls Telegram: do steps 4–6 without a pause.)

## 4. Memory of v5 into v6, then import (v6 arrives inactive)
```fish
python3 n8n/refresh_v5_static.py --v6
docker cp n8n/3lach-all-in-one-reel-v6.json ai-workspace-n8n-1:/tmp/v6.json
docker exec ai-workspace-n8n-1 n8n import:workflow --input=/tmp/v6.json
docker exec ai-workspace-n8n-1 rm /tmp/v6.json
```
`refresh` prints `merged = N`: N must be ≥ the `sent` of v5.

## 5. n8n UI: activate "3lach - All in one (reel v6)"

## 6. Check: only v6 active, memory there
```fish
docker exec ai-workspace-n8n-1 n8n export:workflow --all --output=/tmp/w.json >/dev/null
docker exec ai-workspace-n8n-1 cat /tmp/w.json | python3 -c 'import json,sys; [print(w["active"], w["name"], "sent", len(((json.loads(w["staticData"]) if isinstance(w.get("staticData"), str) else (w.get("staticData") or {})).get("global") or {}).get("sent") or [])) for w in json.load(sys.stdin) if w["name"].startswith("3lach - All in one")]'
docker exec ai-workspace-n8n-1 rm /tmp/w.json
```
Expected: `True … (reel v6)` and every other `3lach - All in one…` line `False`.

Test: the 10:00 run, or "Execute workflow" in the v6 editor (a manual run does not save the memory nor the quota counters).

## Rollback to v5
```fish
# 1. n8n UI: deactivate "(reel v6)"
# 2. v6's news into v5's memory (so nothing is repeated), re-import v5, then activate "(reel v5)" in the UI
python3 n8n/refresh_v5_static.py
docker cp n8n/3lach-all-in-one-reel-v5.json ai-workspace-n8n-1:/tmp/v5.json
docker exec ai-workspace-n8n-1 n8n import:workflow --input=/tmp/v5.json
docker exec ai-workspace-n8n-1 rm /tmp/v5.json
```
The service needs nothing for the rollback (v5 never calls /writer/claude). Code: `git log` / `git checkout <commit> -- <file>`.

## Update 2026-12-01: cover + caption + sources (v6 rebuilt, service already restarted)
The service (restarted while idle) sends, after the MP4: 🖼️ cover (document, no compression), 💬 caption (one code
block), 📚 sources. A reply to the cover = new title (checked). The new v6 carries cover_title + sources with the script.
Whichever reel workflow is active now (v5 or the old v6), do these steps without a pause:
```fish
# 1. n8n UI: deactivate the active "3lach - All in one (reel v5)" or "(reel v6)"
cd ~/3lach-studio
python3 n8n/refresh_v5_static.py --v6          # merged = N  (N >= sent of the workflow that was active)
docker cp n8n/3lach-all-in-one-reel-v6.json ai-workspace-n8n-1:/tmp/v6.json
docker exec ai-workspace-n8n-1 n8n import:workflow --input=/tmp/v6.json
docker exec ai-workspace-n8n-1 rm /tmp/v6.json
# 2. n8n UI: activate "3lach - All in one (reel v6)"
# 3. check: only v6 True (same command as step 6 above)
```
Rollback: same as "Rollback to v5" above. The service needs nothing: with v5 the cover and the sources still arrive,
the caption arrives as plain text (no code block), a reply to the cover does nothing.

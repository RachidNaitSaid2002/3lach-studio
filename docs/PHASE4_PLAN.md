# Phase 4 — Plan (for approval, no code yet)

Goal: voice approved in Telegram → button **Reel** → plan → `screen.txt` reviewed in Telegram (approve or fix by reply)
→ render → MP4 (< 49 MB) back in Telegram. Fully local, one job at a time, nothing published anywhere.

## Hard constraints (from the owner)
- **Only n8n talks to Telegram.** getUpdates has one consumer: the n8n workflow. The render service never calls Telegram,
  has no bot token, and never reads `telegram.env`.
- Service listens on **127.0.0.1:8787 only**, no auth token (local only), no outbound network.
- **Only the owner's chat ID** is served; everything else is ignored.
- **One job at a time** (GPU shared with Ollama). Status and errors go to Telegram.
- **No automatic Instagram publishing.** Postiz (running on this machine) is not touched.
- **n8n: a new copy of the workflow.** The current one is not edited.

## Architecture
```
Telegram ⇄ n8n (only consumer of getUpdates, holds the bot credential)
             │  HTTP to 127.0.0.1:8787 (no token)            ▲ events (POST to a local n8n webhook)
             ▼                                                │
        render service (FastAPI, systemd --user, 1 worker) ───┘
             └─ jobs/<id>/  (voice.wav, script.txt, screen.txt, logs, reel.mp4)
                 pipeline.py --stage plan  /  --stage render   (Phase 3 code, unchanged)
```
The service pushes every state change to a **local n8n webhook** (`127.0.0.1:5678/webhook/3lach-reel-events`), and n8n
turns it into a Telegram message. If n8n is down, events wait in an outbox (`jobs/<id>/events.jsonl`) and are retried.

## Service API (127.0.0.1:8787)
| method | path | does |
|---|---|---|
| POST | `/scripts` | n8n stores the exact TTS script when it sends a voice: `{chat_id, audio_message_id, title, url, script}` |
| POST | `/jobs` | multipart: `chat_id, audio_message_id, audio` → creates/returns job `<chat_id>-<audio_message_id>`. Same click again → current state, never a second run |
| GET | `/jobs/{id}` | state, current step, errors, rev |
| GET | `/jobs/{id}/screen` | screen.txt text (+ compact Telegram version) |
| POST | `/jobs/{id}/edits` | owner reply text (`03 headline: ...`, `03 headline: -`, `item: ...`) → applied to screen.txt, re-validated, new review event |
| POST | `/jobs/{id}/approve` | owner pressed ✅ → sets `status: approved` → render queued |
| POST | `/jobs/{id}/cancel` | stops waiting job / cancels queued render |
| POST | `/jobs/{id}/redo` | back to review with the last screen.txt (rev+1) |
| GET | `/jobs/{id}/reel.mp4` | final file, for n8n `sendVideo` |
| GET | `/health` | queue, GPU wait state |

States: `queued → planning → review → approved → rendering → done` (+ `failed`, `cancelled`, `waiting_gpu`).
Input checks: job id regex, audio ≤ 25 MB, decoded with ffmpeg to WAV; script must exist (from `/scripts`).

## Telegram flow (n8n copy)
1. **Voice sent** (existing step): the audio message gets an extra inline button **🎬 Reel** (`callback_data: reel`,
   distinct from `voice`). Right after sending, n8n POSTs the exact TTS text to `/scripts` (keyed by the audio message id),
   so edited-by-reply scripts are the source of truth.
2. **🎬 Reel clicked** → owner check → `answerCallbackQuery` → `getFile` (audio of that message) → POST `/jobs`.
   Message: "🎬 Reel queued (n in queue)".
3. **Plan done** (~30–40 s) → review message: one line per scene (`03 · headline: …`), long ones attached as
   `screen.txt` document, buttons **✅ Approve** / **❌ Cancel**.
4. **Fix by reply**: owner replies to the review message with only the lines to change, e.g.
   `06 headline: Bugatti: 490 km/h فـ2019` → POST `/edits` → new review message (the old one is marked outdated).
5. **✅ Approve** → render (~2–3 min) → status messages "rendering…", then **sendVideo** (< 49 MB) with buttons
   **🔁 Redo** (back to step 3) and the reminder to add Instagram's AI label. Publishing stays manual.
6. **Errors** at any step → message with the step, a short error and the log path, + **🔁 Retry**.
7. `/reels` command → list of recent jobs and states.

Every Telegram input (message or callback) first goes through an **IF from.id == owner chat id** node; anything else
is dropped without reply. The id is stored as an n8n variable that you set (I never read it from a file).

## One job at a time, GPU with Ollama
- The service has a single worker; new jobs wait in a FIFO queue (state + position sent to Telegram).
- Before a GPU step (whisper, gemma) it checks Ollama `/api/ps`; if another model is loaded (e.g. n8n using gemma
  for scripts), the job waits (`waiting_gpu`, message to Telegram) up to 10 min, then retries.
- whisper runs in its own process (VRAM freed at exit); gemma with `keep_alive: 0`; render is CPU only.
- If whisper still hits CUDA OOM → automatic retry on CPU (int8), slower but safe.

## n8n changes, safely
1. Get the current workflow: either you put the export in `n8n/`, or I run a **read-only**
   `docker exec ai-workspace-n8n-1 n8n export:workflow` (exports hold credential *references*, not secrets; I check before saving).
2. I build `n8n/3lach-all-in-one-reel.json`: a copy with a new name/id, the changes above, and `n8n/CHANGES.md`
   (node by node). Imported as a **new, inactive** workflow. The current workflow is never modified.
3. Because getUpdates has one consumer, **both cannot be active together**: switching = you deactivate the old one and
   activate the copy; rollback = the reverse (one click each). I write these steps in CHANGES.md.

## Files
`renderer/service.py` (FastAPI), `renderer/worker.py` (queue + pipeline stages + GPU wait), `renderer/events.py`
(outbox → n8n webhook), `renderer/tests/` (API + queue tests with a fake pipeline, no GPU), `systemd/3lach-renderer.service`,
`n8n/3lach-all-in-one-reel.json`, `n8n/CHANGES.md`, docs/PIPELINE.md update.

## Tests before you touch Telegram
1. pytest: API contract, idempotency (same click twice), queue order, edit parsing, failure → event.
2. curl end-to-end on the sample job with a fake n8n webhook (local listener) → screen → edits → approve → MP4.
3. n8n copy executed manually with pinned test payloads (callback, reply, approve) while still inactive.
4. Then you switch workflows and test with one real voice.

## Risks
- Two pollers on getUpdates → lost updates: only one workflow active at a time (documented switch/rollback).
- Owner edit lines with a wrong format → service answers with the line it could not parse, nothing applied.
- n8n down while a job runs → events kept in the outbox, sent when it is back.
- Long screen text > 4096 chars → compact message + `screen.txt` document.
- systemd user service only runs while you are logged in unless "linger" is enabled.

## Open questions
1. Export: will you put the current workflow export in `n8n/`, or may I run the read-only `n8n export:workflow` in the container?
2. Is the button for the reel OK under the audio message itself (with the existing buttons), labelled "🎬 Reel"?
3. Review format: one line per scene + `screen.txt` attached when long — OK? Edits by reply with `NN field: text`?
4. 🔁 Redo after the MP4: back to review with the same text (my proposal), or a full new plan?
5. Should the service run when you are logged out (`loginctl enable-linger rachid`, you run it)?

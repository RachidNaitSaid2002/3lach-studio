# Phase 0 — Plan (2026-11-29)

## Machine check
| item | state |
|---|---|
| node / npm | v24.21.0 / 11.19.0 OK |
| ffmpeg / ffprobe | 8.0.1 OK |
| uv / python | uv 0.12.23, system py 3.14 (ML -> uv venv py3.12) |
| GPU | RTX 3070 Laptop 8 GB, idle |
| disk | **32 GB free (93% used)** — tight, budget below |
| ollama | up on 127.0.0.1:11434, gemma4:e4b present (6.6 GB) |
| n8n | up on 127.0.0.1:5678 |
| whisper model | faster-whisper-large-v3-turbo (ct2) already in HF cache (1.6 GB) |
| Chrome | google-chrome + playwright chromium present |
| systemd --user | 259 OK |
| fonts | only system Noto Arabic; nothing in brand/fonts |

### Missing (nothing installed yet)
1. Remotion project + deps (`npm i`, ~400–500 MB node_modules + Remotion headless shell ~120 MB).
2. Python venv (py3.12) with faster-whisper + CUDA libs (cublas/cudnn wheels, ~1.5 GB) + fastapi/uvicorn/httpx.
3. Brand fonts as local files (OFL): Arabic+Latin display + mono (~2 MB).
4. SFX: none. Plan: synthesize our own (numpy) -> no licence risk, listed as "original".
5. Music bed: none. Optional; synthesized pad or skip.
6. Logo SVG: only a 1080 PNG exists -> rebuild as SVG exactly (ring gradient #FF4F1A->#FF3660, dark disc, "AI"), not a redesign.
7. **From owner:** n8n export in n8n/, sample WAV + its script for phase 2, 3 real scripts for phase 3.

Disk budget: ~2.5 GB total. OK with 32 GB, but no new models.

## Architecture
```
Telegram "Approve voice -> Reel" (callback reel:<audio_msg_id>)
  -> n8n: getFile -> POST 127.0.0.1:8787/jobs {id,title,url,script_lines[],audio}
  -> renderer (FastAPI, 127.0.0.1 only, 1 worker, systemd --user)
       1 align    faster-whisper turbo (GPU) word timestamps -> map onto script words
                  fallback: ffmpeg silencedetect -> line spans, words spread by length
       2 plan     gemma4:e4b (ollama, format=json schema, temperature 0, seed) -> scene per line
                  validator: words must come from that line; else caption-only scene
       3 render   npx remotion render (props = plan.json) -> ffmpeg mix voice+sfx, loudnorm -14 LUFS
                  size check < 50 MB (re-encode with higher CRF if needed)
       4 send     Telegram sendVideo + "Redo" button; on error sendMessage with step + error
```
GPU steps sequential: whisper loads, runs, is freed; then gemma with `keep_alive: 0`. Remotion renders on CPU.

## Folders
```
brand/tokens.json, logo/*.svg|png, fonts/
remotion/            Remotion project
  src/scenes/        HookTitle, BigNumber, Timeline, FlowDiagram, PhoneMockup, AlertCard,
                     Checklist, QuoteEvidence, QuestionCard, EndCard, CaptionOnly
  src/camera/        virtual camera (push/pull/pan/whip/shake/parallax)
  src/captions/      word-by-word RTL captions
  src/Reel.tsx       composition driven by plan.json
renderer/            Python service (pyproject, uv)
  app.py  queue.py  align.py  plan.py  render.py  telegram.py
assets/sfx/          *.wav + map.json + make_sfx.py
jobs/<id>/           input.json voice.wav words.json plan.json reel.mp4 log.txt status
n8n/                 owner export + patched workflow + CHANGES.md
systemd/             3lach-renderer.service
```

## Script recovery (n8n)
At TTS time n8n already has the final text (incl. owner's reply edits). After sending the audio it POSTs
`{audio_message_id, chat_id, title, url, script_lines}` to `127.0.0.1:8787/scripts`. The approve click then only
needs the audio message_id; the renderer joins script + audio. Fallback: n8n Data Table keyed by message_id.

## Idempotency
job id = `<chat_id>-<audio_message_id>`. Same click again: if running -> ignore, if done -> resend file.
"Redo" = same id, rev+1 (new folder jobs/<id>/r2), never automatic.

## Risks
- Darija ASR weak -> test early in phase 2 on the sample WAV; fallback already designed.
- gemma JSON / invented words -> strict schema + word-membership validator + caption-only fallback.
- Bidi (Arabic + Latin in one line) -> render as one RTL span with `unicode-bidi: isolate` on Latin words; check on stills.
- 50 MB limit -> CRF + 2nd pass if over.
- Determinism -> no Math.random (seeded), local fonts only, no network at render.
- Remotion licence: free for individuals / companies <= 3 people; confirm that fits you.
- Disk 93% used.

## Open questions
1. REEL_SPEC lists Checklist / AlertCard, but past feedback called generic text cards + checklists "AI slop". Keep them but styled as real UI props (notes app, system alert), OK?
2. Brand: logo exists, so I extract one direction (dark #0F0F12 / cream, orange #FF4F1A -> pink #FF3660, Cairo Black + mono) instead of 3 directions. OK, or still want 3?
3. The ANALYSE*.md files in brand/references are for the CAFEINO film, not 3lach. Use their grammar (one idea per shot, blur-to-sharp words, whip) for 3lach too?
4. Music bed: none, or a quiet synthesized pad?
5. Telegram: renderer reads the bot token from ~/ai-workspace/telegram.env via systemd EnvironmentFile (I never open it). Same bot as n8n?

# 3lach Studio
Workspace for ONE Instagram page: 3lach.ai (AI and tech news explained in Moroccan Darija).
Goal: owner approves a voice in Telegram -> a vertical reel is rendered locally -> sent back to Telegram for final review.

## Owner
AI engineer. Reply in Moroccan Darija with English technical terms, short. His shell is fish.

## Machine
Linux, RTX 3070 8GB, Docker, Python 3.14 (use uv with 3.12 for ML packages), Ollama on 127.0.0.1:11434 (gemma4:e4b),
n8n in Docker with network_mode: host (~/ai-workspace). Disk space is limited: check `df -h` before downloading models.

## Rules
- Rendering (Remotion -> MP4) stays fully local, deterministic and offline. Claude may be called only before rendering, in two cases:
  (1) Bespoke mode: after the owner approved script, voice and screen.txt, sandboxed to the job folder; its code must pass every check and the owner's contact-sheet approval.
  (2) Script fallback writer: only when the Gemini API is unavailable (503 or 429 after the waits, our daily cap, timeout or API error), never because the checks refused a script. `claude -p` runs in the same sandbox with no tools and no project files, sources passed as data, with the same prompt, schema and checks as Gemini, at most 6 scripts a day (one request + one repair each). The owner approves the script in Telegram before any voice.
  Library mode needs no Claude. (Approved by the owner 2026-11-29; script fallback approved 2026-12-01.)
- Run GPU steps one after another (8GB VRAM).
- Never invent facts: on-screen text and numbers come only from the approved script and its source.
- Never read, print or commit secrets (telegram.env, API keys, tokens).
- No article photos, third-party footage or company logos without a licence. Prefer original motion graphics.
- Every sound, music track and font is listed in assets/LICENSES.md with its source and licence.
- Never publish to Instagram automatically.
- Work in phases (PROMPT.md). Stop after each phase and show the result.

## Read
brand/BRAND.md, docs/REEL_SPEC.md, docs/PIPELINE.md

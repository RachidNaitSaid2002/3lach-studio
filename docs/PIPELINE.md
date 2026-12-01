# Pipeline
Existing (n8n "3lach - All in one"): news -> scripts -> Telegram Approve -> Gemini TTS (WAV, 24 kHz) -> Telegram audio.
The owner puts a fresh export of that workflow in n8n/ (exports contain credential references, not secrets; still check).

New:
1. Under each audio add a button "Approve voice -> Reel" (callback_data distinct from 'voice').
2. On that click n8n downloads that exact audio (Telegram getFile) and POSTs to http://127.0.0.1:8787/jobs:
   { id, title, url, script_lines[], audio (wav) }.
   The current workflow only keeps the script inside Telegram message text: the audio replies to the script message,
   so design how the script is recovered (e.g. save it as job data when the voice is generated).
3. Renderer: small local service on 127.0.0.1 only, one job at a time, systemd user service.
   a. word timings from the audio (faster-whisper or forced alignment), mapped onto the known script words.
      Darija transcription may be weak: test early, fall back to line-level timing from silences.
   b. scene plan: gemma4:e4b picks a scene type per line and fills it with words from that line only; validate the JSON,
      fall back to a caption-only scene.
   c. Remotion render, free assets only.
   d. send the MP4 to Telegram, with "Redo" button. On failure send the error.
Idempotent: the same click never renders twice. Jobs and outputs live in jobs/<id>/.
If the owner edited the script by reply, the edited text is the source of truth.

# n8n: "3lach - All in one (reel)" — changes and switch

Source: read-only export of the active workflow "3lach - All in one" (`3lach-all-in-one.export.json`,
checked: no token/key inside; the bot token comes from `$env.TELEGRAM_BOT_TOKEN`).
Built by `python3 n8n/build_reel_workflow.py` -> `3lach-all-in-one-reel.json` (new id, `active: false`).
The current workflow is NOT modified.

## Changed node (1)
- **Parse**: same TTS behaviour (tested identical on 7 cases, `tests/test_parse_compat.mjs`) + reel routing:
  - callback `rl` (🎬 Reel under a voice) -> create job `<chat>-<audio message id>`
  - callbacks `ap|cx|rd|rt:<job>:<rev>` -> approve / cancel / redo / retry with that rev
  - a reply to a review message (or its screen.txt document) -> on-screen text edits for that job + rev, never a TTS job.
    A review is recognised by its own buttons, or by its first line `🎬 Reel · <job> · rev <n>`.
  - `/reels` -> list of jobs. Anyone except the owner id is ignored (same constant as before).

## New nodes (19)
- after **Send audio**: `Remove button` (existing) runs FIRST and always -> `Reel input` -> `Store script`
  (POST /scripts: exact TTS text + audio; service down = no failed execution) -> `Stored?` ->
  `Reel button` (🎬 Reel under the audio) only if stored, else `Store failed` (short message, no Reel button).
- after **Confirm**: `Reel actions` -> `Has callback?` -> `Ack reel` -> `Call service` (continue on error) -> `Service reply` -> `Tell owner`
- `Reel events` (every 10 s) -> `Get events` (continue on error) -> `Events` -> `Needs file?` -> `Fetch file` -> `Send file`
  or `Send text` -> `Ack event`.
  GET /events gives ONE event, leased 3 min (no double send). One event = one Telegram message (review text and
  screen.txt are two events). Ack = that event's own seq, after the send. Not acked 5 times -> dead letter + one short message.
  Every text <= 4000 and caption <= 1000 UTF-16 units (Telegram limits 4096 / 1024), checked again in `Events`.
All service calls go to http://127.0.0.1:8787 with header `X-3lach: reel`.

## Switch (you do it)
getUpdates has ONE consumer: the two workflows must never be active together.
1. Start the service: `cp systemd/3lach-renderer.service ~/.config/systemd/user/ && systemctl --user daemon-reload && systemctl --user enable --now 3lach-renderer`
   check: `curl -s -H 'X-3lach: reel' http://127.0.0.1:8787/health`
2. n8n: Import from file `n8n/3lach-all-in-one-reel.json` (stays inactive).
3. Deactivate "3lach - All in one", then activate "3lach - All in one (reel)".
4. Test with one voice: 🎬 Reel -> screen.txt -> reply an edit -> ✅ -> MP4.

## Rollback
Deactivate "3lach - All in one (reel)", activate "3lach - All in one". Optionally `systemctl --user stop 3lach-renderer`.
Voices sent before the switch have no stored script: their 🎬 Reel answers "no script stored".

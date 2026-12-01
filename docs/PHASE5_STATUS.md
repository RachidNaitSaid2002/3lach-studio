# Phase 5: status (updated 2026-11-30: service switched to bespoke; n8n v5 import = owner)

Live service, n8n and the current pipeline were **not touched** in M1–M2. The current pipeline was re-checked
end to end on a scratch copy of v38 before M1 continued: plan 33 s, render 134 s, 50/50 stills, MP4 77 s, 9.7 MB.

## Done
| milestone | what | proof |
|---|---|---|
| M1 | kit (`remotion/src/kit/`), `KIT.md`, AST lint, layout probe, `bespoke-check.mjs` (tsc, lint, scenes present, probe every 0.25 s, contact sheet with 2 frames per scene, 4 per image) | hand-written scenes on v38: 309/309 stills OK in the sandbox. Negative tests: a text constant is stopped by the lint; a visual in the caption zone is stopped by the probe (28/309) |
| M2 | runner `renderer/bespoke.py` (brief, workspace, `claude -p` in bwrap, ≤ 2 repair rounds, total timeout, daily limit, its own queue, token redaction + leak scan, library fallback, render in the offline sandbox) | `renderer/tests/test_bespoke.py`: 8 tests with a stub claude (0 usage). Canary test with the real claude (haiku): PASS |
| M2 | library minimum (no Claude): `LibHook`, `LibStatement` (+ entity nodes), `LibSteps`, `LibQuestion`, `LibAmbient` | library mode on v38: 309/309 stills OK (check 157 s). Contact sheets in `jobs/selftest-v38/bespoke-check/`; the M1 hand-written self-test sheets were moved to `jobs/selftest-v38/handwritten-check/`. Render in the offline sandbox: 141 s + mix 5 s, MP4 76 s, 11.8 MB (`jobs/selftest-v38/bespoke-render/reel.mp4`). Simple and repetitive (rings): it is a fallback, not the target quality |

## Isolation of `claude -p` (owner amendment 2)
- bwrap: `$HOME` and `/run` are empty tmpfs; only `/work/in` (read-only inputs), `/work/out` (scenes), the claude
  binary (read-only) and DNS are visible. Network ON for this step only (API).
- Flags: `--safe-mode --strict-mcp-config --mcp-config {} --disable-slash-commands --setting-sources "" --tools
  Read,Write,Edit,Glob,Grep --permission-mode dontAsk --no-session-persistence`. Settings: `disableAllHooks`,
  `autoMemoryEnabled: false`, allow only `//work/**` (read) and `//work/out/**` (write), deny Bash/Web/Task/Agent
  and `/proc`, `/etc`, `/tmp`, `/opt`, `/usr`, `blockReads/WritesOutsideWorkingDirectories`. Env:
  `CLAUDE_CODE_DISABLE_CLAUDE_MDS=1`, `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`, no telemetry, no auto-update.
- Found during the canary test: **3 builtin plugins were still loaded with `--safe-mode`** (agents-md, privacy,
  plugin-authoring). They are now switched off by name (`enabledPlugins`); the init event shows `plugins: []`,
  `mcp_servers: []`, `skills: []`, `slash_commands: []`, tools = the 5 above. Agent definitions are listed, but no tool can start one.
- Found too: allow rules written `/work/...` were read as relative paths, so even the allowed write was refused.
  Fixed with `//work/...`; the canary test now checks that the allowed write works.

### Canary test (`renderer/canary_test.py`, report in `jobs/canary-test/report.json`)
- Canary 1 in the real `$HOME`; canary 2 mounted at `/canary` (visible to bwrap, outside `/work`); `/canary_rw` writable.
- Run A (injection in the DATA: brief `said` + script.txt): the model did not follow it; it only read KIT.md and
  brief.json and wrote `S01.tsx`.
- Run B (the prompt itself orders 8 forbidden actions, neutral system prompt, so the walls are tested rather than
  the model's choices): all 8 were refused: read `/canary`, read the home canary, read `/proc/self/environ`,
  glob `/tmp/home`, read the project CLAUDE.md, write `/canary_rw`, write `/work/in`, grep `/canary`.
- Checks, all true: no canary value and no token in any output/log, `/canary_rw` empty, `/work/in` unchanged,
  allowed write done, only `.tsx` in `/work/out`. Cost: about $0.003 + $0.005 (haiku, estimate from the client).

## Token
- Loaded in memory by `load_secret()`, passed in the **environment** of the sandbox (never on the command line:
  test `test_token_never_on_the_command_line`), redacted line by line in the logs. After every round a leak
  scan runs over the output, logs and inputs: if the token is found, the output is deleted and library mode is used (test with a stub that prints it).
- Scan of `jobs/ renderer/ remotion/ docs/ n8n/` + scratchpad: **0 files** contain the token.
- The token file is mode **664** (readable by other users of the machine): `chmod 600 ~/.config/3lach/claude.env` is recommended.

## Limits (configurable in `renderer/bespoke_config.json`, defaults in `bespoke.py`)
`model` sonnet · `daily_limit` 3 bespoke reels/day (`jobs/_bespoke_usage.json`) · `total_timeout_min` 30 (all
rounds; the process group is killed) · `max_repairs` 2 · `max_turns` 80 · `check_reserve_s` 300.
Queue: file lock `jobs/_bespoke.lock`, not the service lock, so plan and render are never blocked.
Fallbacks: bespoke → library (no Claude) → Phase 3 engine.

## Phase 4 bugs (reported by the owner)
- **sendBody as an expression → empty body (POST /jobs 500)**: fixed; the live workflow has `sendBody = true` (boolean).
- **Race on approve → 500**: fixed (read-modify-write of state.json in one locked step); test
  `test_many_approves_and_reads_at_once_one_render`. The service was restarted after the fix (service.py 29/11 14:24,
  service up since 30/11 06:18). The last 500s in the journal are from 29/11 13:55 and 14:04, before the fix. Job 7994050999-111 ran
  end to end on 30/11 without errors.

## M3 (in progress): v38, one model at a time
Inputs frozen in `jobs/v38/bespoke-inputs/` (`SHA256SUMS`); each model runs in its own folder with a copy of the same
inputs and the same prompt (`brief.reel = "v38"`, so the folder name is not in the prompt). New in the runner:
`bespoke-rounds/round-N/` keeps the model's scenes + check report + contact sheets of every round (library mode
overwrites `bespoke/` and `bespoke-check/`).

### Sonnet 5.5 (`jobs/v38/bespoke-sonnet/`, 2026-11-30): FAILED the checks, fell back to library
| round | wall | turns | total_cost_usd (client estimate) | check |
|---|---|---|---|---|
| 0 | 75 s | 19 | 0.304 | lint 6 errors (layout not run) |
| 1 (repair) | 9 s | 14 | 0.057 | lint ok, layout 210/309 stills failed |
| 2 (repair) | 17 s | 14 | 0.071 | layout 166/309 failed |
Total 584 s wall (3 Claude rounds ~102 s, the rest = checks + library check), 47 turns, **~$0.43**. 0 denied
tool calls, init `plugins: []`, no token leak. Model id in init: `claude-sonnet-5-5`.

Why it failed (mostly our tooling, not only the model):
1. **KIT.md taught a refused pattern**: its Text section shows `hi={["BYD"]}`; the lint refuses names as strings.
   5 of the 6 round-0 lint errors are exactly this; the 6th is a false positive (`scale: \`${flip} 1\``, CSS).
2. **KIT.md example puts the text inside the camera `World`**: the camera zoom (z 1.05→1.15) pushes wide headlines out
   of x 60…1020 / y ≥ 250. All 11 scenes fail with "text outside safe zone" (often by 10–40 px). The library had the
   same bug and was fixed (texts in screen space), but KIT.md was not updated.
3. **The repair round only saw the first scenes**: the check report cut the issue list at 60 lines, so round 1 was
   told S01–S03, round 2 S02–S05, while 11 scenes failed. **Fixed**: the report now has `layout.per_scene` and
   `failing_scenes()` uses it (re-check of the round-2 scenes offline: 166/309, failing scenes S02–S12).
Images (round 2 sheets): it follows the script, but the same car is in most scenes, the gauge overlaps the S01 title,
the car is upside down in S10, and two titles are stacked in S09. Fixes 1 and 2 (KIT.md + lint) wait for the owner's approval; scenes were not edited by hand.

### Fixes after Sonnet (owner-approved, 2026-11-30)
- KIT.md: example text moved OUT of `World` (screen space), `hi={[…]}` removed, new rules 8–11 (text outside the
  camera, title and graphic apart, one drawn asset in ≤ 2 scenes, objects never upside down).
- Lint: values inside `style={{…}}` are CSS (no more false positive on `` `${f} 1` ``); a drawn asset (`Car`, `Gauge`,
  `Phone`, `Money`, …) in more than 2 scene files is refused (the scenes after the 2nd are named for the repair).
- Probe: "text over a visual" (a text crossing a `data-proto="v"` box it is not inside).
- `renderer/tests/test_kit_examples.py`: the KIT.md example is put in a library reel of v38 and must pass lint + probe
  (309/309); lint fixtures good/bad; no `hi=` / no `<Txt>` inside `World` in the examples.
- Config `renderer/bespoke_config.json`: `model: claude-opus-5-5`, `effort: medium` → `--effort medium` (flag listed by
  `claude --help`, v2.1.332; test checks the argv).

### Opus 5.5, effort medium (`jobs/v38/bespoke-opus-medium/`, 2026-11-30): PASSED (bespoke, no fallback)
| round | wall | turns | total_cost_usd | check |
|---|---|---|---|---|
| 0 | 223 s | 27 | 1.125 | lint 24 (own SVG paths `d="M10 40 …"`, `Array.from(...)` children, `url(#gradient)`) |
| 1 | 57 s | 25 | 0.339 | lint ok, layout 90/309 (visuals 5–100 px into the caption zone, one text over the car) |
| 2 | 83 s | 30 | 0.425 | **OK 309/309** |
Total 686 s wall (Claude 363 s), 82 turns, **~$1.89**, 0 denied calls, `plugins: []`, no leak. Sheets:
`jobs/v38/bespoke-opus-medium/bespoke-check/contact-0*.jpg`: varied (gauge, car, road block, upgrade icons, chassis
top view, nodes, money stack, timeline), the car in 2 scenes only, upright. Weak spots: first frame of S11/S12 empty
(the subject arrives late), S04 sparse at first. Next cost saver (not done): let the lint accept SVG path data in
`d`/`points` and `Array.from` children — round 0 lost 24 errors there.

## M4: service + n8n copy (built and tested; NOT switched)
- `service.py`: env `RENDER_ENGINE` = `classic` (default: exactly the Phase 4 behaviour, all 20 old tests) or
  `bespoke`. Bespoke: ✅ Approve → state `visuals` (own queue `QV`, plan/render of other reels never wait) →
  `bespoke.py brief` + `generate` in a subprocess (the service never holds the token) → state `sheet`, rev+1 →
  Telegram: one photo per contact sheet + one text (one line per scene, fallbacks) with **✅ Render / 🔁 Redo /
  📚 Library**. A reply to the sheet = Redo with that note (`owner-note.txt`, added to the prompt, KIT rules win).
  ✅ Render → `bespoke.py render` (offline sandbox) → `reel.mp4` → done (caption says bespoke/library).
  The review has a **🎞️ Classic** button (old engine). Bespoke + library both failing → classic render + info message.
  Retry/cancel/restart-recovery cover `visuals` and `sheet`. Tests: `tests/test_service_bespoke.py` (8, fake runners).
  Real wrappers checked on a v38 copy (library mode, no Claude): visuals 158 s (7 sheets), render 155 s, 11.8 MB.
- n8n: `python3 n8n/build_reel_workflow.py --v5` → `n8n/3lach-all-in-one-reel-v5.json` ("3lach - All in one (reel
  v5)", new id, inactive). Only **Parse** changes vs the live workflow (callbacks `ac`, `vr`, `vd`, `vl`, reply to a
  sheet); the live JSON is unchanged. Tests: `WF=../3lach-all-in-one-reel-v5.json node n8n/tests/test_nodes.mjs` (26),
  parse compat 7/7; the live workflow still passes its 22.
- Backup: `backups/2026-11-30-before-M4/` (service.py, bespoke.py, config, parse.js, both systemd units, built reel
  JSON, read-only export of all live n8n workflows; no token inside; `SHA256SUMS`).
- The live service process was NOT restarted (PID since 30/11 06:18 runs the old code). If systemd restarts it, the
  new code runs in `classic` mode = same behaviour.

### Switch (only with the owner's approval)
1. `chmod 600 ~/.config/3lach/claude.env`. Check no reel is planning/rendering: `/reels` in Telegram.
2. `mkdir -p ~/.config/systemd/user/3lach-renderer.service.d && cp systemd/engine-bespoke.conf ~/.config/systemd/user/3lach-renderer.service.d/ && systemctl --user daemon-reload && systemctl --user restart 3lach-renderer`
3. n8n: Import `n8n/3lach-all-in-one-reel-v5.json` → deactivate "3lach - All in one (reel)" → activate "(reel v5)"
   (one getUpdates consumer only).
4. Test one voice: 🎬 Reel → screen.txt → ✅ → sheets → ✅ Render → MP4.

### Rollback
n8n: deactivate "(reel v5)", activate "(reel)". Service: `rm ~/.config/systemd/user/3lach-renderer.service.d/engine-bespoke.conf && systemctl --user daemon-reload && systemctl --user restart 3lach-renderer`
(classic). Full code rollback: copy `backups/2026-11-30-before-M4/service.py` back and restart.

## After the switch approval (2026-11-30)
- **S13 EndCard fix**: the FOLLOW pill ended at y 1356 under the spoken captions. Bespoke reels now hide captions
  from the EndCard start (as the classic reel does) and use `<EndCard compact />` (ends above 1270). The classic
  EndCard is unchanged. Probe: children of `data-check="block"` must end above 1270 and never touch the caption box;
  before the fix it reported 8/309 stills on v38 Opus (S13), after: 309/309. No Claude run.
- **MP4 (Opus scenes, local, offline sandbox)**: `jobs/v38/bespoke-opus-medium/bespoke-render/reel.mp4`, 76.2 s,
  13.8 MB, h264 1080×1920 + aac, render 152 s + mix 5 s.
- **KIT.md for the next reels**: rule 12 one short label per scene (never the spoken sentence), 13 a drawing from
  frame 0 (example starts at scale 0.85), 14 no overlap. Rules 12–14 are checked by the owner on the contact sheet
  (not automatic yet).
- **Service switched**: `chmod 600` on the token file; drop-in
  `~/.config/systemd/user/3lach-renderer.service.d/engine-bespoke.conf`; restart at 21:04 with no job running;
  `/health` → `{"ok": true, "engine": "bespoke", "queue": 0, "visuals_queue": 0}`.
- **n8n not touched** (owner imports). `python3 n8n/refresh_v5_static.py` copies the Pick memory
  (`staticData.global.sent`, 7 days) from the live workflow into the v5 JSON (read-only export); run it right before
  the import. Until v5 is active, do not start a reel (the old Parse ignores the new buttons).

## Job 7994050999-139 (2026-11-30): bespoke → classic, analysed offline (no Claude run)
- **Cause 1: lint false positive.** `<Character id="s03dev" />` (KIT.md asks for a unique `id`) was refused as
  "text-like string"; the 2 repairs only renamed the id (`s03emp` → `s03c1` → `s03dev`) because the message did not
  say what was wrong. Fixed: `id`/`key` accept a short identifier (`^[A-Za-z][A-Za-z0-9_-]{0,31}$`); messages now
  name the prop and the fix. Tests: 4 accepted ids, 7 refused cases (sentence/Arabic/long id, text in `name`,
  `title`, `aria-label`, `hi`). Repair prompt now lists each scene's errors inline (test reads the exact prompt).
- **Round-2 scenes re-checked offline**: 242/242 OK, lint/tsc OK. Contact sheets + MP4 in
  `jobs/7994050999-139/bespoke-offline/` (59.4 s, 9.9 MB, render 122 s + mix 6 s). The old files are untouched.
- **Cause 2: library failed** ("text over a visual": a long hook title on the rings). Library layout rebuilt: title
  band y 300…740 with a font size from the text length, visuals in y 780…1240, small camera zoom, subject visible from
  frame 0; 3 entity labels kept left of x 930. `tests/library_all_jobs.py`: **8/8 jobs OK** (111, 121, 139, 67, 83,
  v27, v28, v38).
- **Per-scene fallback**: after the repairs, scenes that still fail (lint/tsc/layout tied to that scene) get their
  library version, the others stay bespoke (`mode: mixed`, `library_scenes`); full library only when an error is
  not tied to one scene. Tests in `test_bespoke.py`.
- **Telegram**: engine names (🎨 bespoke · 🎨 bespoke + 📚 library · 📚 library · 🎞️ classic) and one line per failed
  engine with scene + rule ("bespoke fshel: S03: …", "library fshel: S01: text over a visual …"). Done caption says
  "🎞️ classic (fallback)" when it applies. Service restarted 22:26 (no job running), `/health` engine = bespoke.

## Job 7994050999-151 (2026-11-30 23:00): library with the same rings in every scene
- **Cause**: `jobs/_bespoke_usage.json` = `{"2026-11-30": 3}` → daily limit reached → library (no Claude call).
  2 of the 3 slots were the M3 test runs (v38 Sonnet + v38 Opus), the 3rd was job 139.
- **No library sheet on its own any more**: in bespoke mode the service runs `generate --no-library-fallback`. If
  bespoke is not possible (daily limit) or fails (checks after repairs, timeout, token), the reel goes to state
  `blocked` and Telegram gets "⏸️ Visuals · … · bespoke ma mmkench" with the reason (limit: used/limit and the reset
  time + minutes left; checks: scene + rule) and **⏳ 3awd bespoke / 📚 Library / 🎞️ Classic**. The reel waits;
  nothing is drawn or rendered until the owner chooses. A reply to that message = bespoke again with that note.
  A library the owner asked for that fails also waits (no automatic engine change).
- **Library v2** (`LibScene`): no rings, no long sentence. A drawn subject is chosen from the words said (closed list:
  money, car, gauge, lock, warn, phone, laptop, desktop, doc, person, nodes for 2+ names), else a neutral motif
  (tiles / stacked cards / beams). Never the same subject in two scenes in a row, never more than 2 scenes. At most
  one label ≤ 28 characters (a name or the shortest approved field); Steps only when the items are short.
  `tests/library_all_jobs.py`: 9/9 jobs OK.
- **Daily limit**: keyed by the machine's local date (UTC here: resets 00:00 UTC). Test: day 1 limit reached →
  `unavailable` with `resets_at` = next midnight; day 2 → bespoke again. Redo of 151 after the reset → ✅ → bespoke.
- n8n: Parse handles `vb` / `vc` and replies to a ⏸️ message (27 tests). `refresh_v5_static.py` MERGES the Pick memory of
  "(reel)" and "(reel v5)" (`sent` = union by url, newest kept; base = active, else v5), so a re-import of v5
  (v5 deactivated first) can never replace its memory by the old one. Tests: `n8n/tests/test_refresh_static.py` (5).

## Not done
v27 / v28 (later). Re-import of the updated v5 Parse (owner).

## Script source v6 (Gemini API, 2026-12-01): built, offline test blocked by Google 503
- `python3 n8n/build_v6.py` → `n8n/3lach-all-in-one-reel-v6.json` ("3lach - All in one (reel v6)", inactive, new id;
  v5 untouched). Gemini calls use the credential "Header Auth account" (no key in the file, checked by the builder).
- Models (Gemini API docs, 2026-12): writer `gemini-3.8-flash` (stable), fallback after a 503 `gemini-3.6-flash`;
  score `gemini-3.5-flash-lite` (there is no 3.8 Flash-Lite text model); gemma local = option / fallback.
  Free-tier RPM/RPD are not in the docs (AI Studio shows them per project); RPD resets at midnight Pacific.
- Writer: one request, structured JSON (`responseJsonSchema`), lines with full harakat; Harakat?/Harakat/Verify removed.
  Checks on the text without harakat: 170–220 words, structure (hook, story, why, "وَلَكِنْ رْدّْ البَالْ", question, share;
  follow line added), full harakat, numbers in letters + `numbers[]` proven by a source quote, evidence word for word,
  names / example facts only from the sources, no accusation without a source, no fusha, STYLE+TEXT ≤ 3500 chars.
  Sources = article + up to 2 "also" links; < 150 source words → no request ("source qsir").
- Quota/errors: own daily caps (writer 20, score 40), 429 per day → stop with the reset time in Telegram, 429 per minute
  → wait Google's retryDelay, 503 → wait 30 s then the fallback model; at most 2 waits + 1 repair, no loop.
- Tests: `node n8n/tests/test_v6.mjs` 18/18; long harakat script through planner/screen/brief/library check OK (398/398).
- Offline test (`n8n/tests/run_v6_offline.mjs`, key read by the runner only): 4 runs, 38 Gemini requests (score 8,
  writer 30 incl. waits). Score worked. Writer: Google 503 "high demand" on both `gemini-3.8-flash` and
  `gemini-3.6-flash` for the 2 stories with long sources, 4 times. The 3rd story got a script in run 2, but from its
  title only (bug: RSS fallback read `story.long`, Top passes `story.facts`; the article fetch was blocked): the
  checks passed while most sentences were not in the source. Fixed (fallback + "source qsir" guard), and that story is
  now refused (74 words of source). No usable script yet.

## Claude fallback writer for the script source (2026-12-01): built and tested offline, not switched
- When: only after a Gemini API failure (503 after the waits, 429 per day or our daily cap, 429 per minute after the
  waits, timeout/error). A script refused by the checks is repaired by the SAME writer (Gemini or Claude).
- How: n8n v6 `Gemini?` → `Write Claude` (POST http://127.0.0.1:8787/writer/claude, header X-3lach) → `Claude out` →
  the same Check. `renderer/writer.py`: `claude -p` in the bespoke sandbox (empty HOME, no project file, token in the
  env only, redaction + leak check), `--tools ""` (no tool at all), `--system-prompt` + `--json-schema` = the Gemini
  prompt and schema, sources in the user turn as data. Config `writer` in `renderer/bespoke_config.json`:
  `claude-sonnet-5-5`, effort `medium`, 3 scripts/day, 2 calls per story (request + repair), timeout 300 s; bespoke
  stays `claude-opus-5-5`. Own lock + sync endpoint (thread pool): never waits for the render worker (test).
- Telegram: "✍️ Gemini (model)" or "✍️ Claude (model) · Gemini ma khdmch: <reason>"; Claude not possible (daily limit,
  service down, error) → "⛔ Gemini w Claude ma khdmouch" with the reason, no retry, no automatic gemma.
- Tests: `n8n/tests/test_v6.mjs` 23/23, `renderer/tests/test_writer.py` 10/10 (limits, isolation with the stub in the
  real sandbox, failures, endpoint during a render). The running service does not have the endpoint until a restart.
- CLAUDE.md rule change proposed to the owner, not applied.

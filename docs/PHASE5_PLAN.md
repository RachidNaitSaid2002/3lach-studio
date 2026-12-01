# Phase 5 — Plan: bespoke motion graphics for every reel (for approval, no code yet)

Goal: every new reel at the level of the approved 15 s prototype (`remotion/src/proto/`), with visuals made for
that news. Two modes:
- **bespoke** (default): after the owner approved script, voice and screen.txt, Claude Code (headless) writes the
  Remotion scenes of THIS reel, using shared components. Render stays local.
- **library** (fallback): pre-built scenes with props, chosen per segment (closed list). Used when bespoke fails,
  times out, or the usage limit is reached.
The live service, n8n and the current pipeline are not touched until the owner approves the tests (v27, v28, v38).

## 1. Flow
```
voice approved -> 🎬 Reel -> plan (asr, align, segments, screen.txt)          [as today]
-> owner approves screen.txt in Telegram                                       [as today]
-> bespoke: Claude Code writes jobs/<id>/bespoke/*.tsx  (sandboxed, ≤ 15 min)
-> automatic checks (TypeScript, lint, caption zone, safe zone, clipping/overlap, timing)
   failing -> up to 2 repair rounds with the check report -> still failing -> library mode
-> contact sheet (frame every 0.5 s) to Telegram: ✅ Render / 🔁 Redo visuals (+ note by reply) / 📚 Library
-> local render (Remotion, no network) -> mix -> MP4 (< 49 MB) to Telegram       [as today]
```

## 2. Shared components (the "kit", from the prototype)
`remotion/src/kit/`: virtual camera (keys, shake, 3 depth layers, screen-space caption mask), transitions
(iris / zoom-through, match cut, whip + motion blur), drawn assets (vault, phone, laptop, desktop, tablet, app UI
with opaque header, characters, device glyphs, icons, charts, cars, money, nodes), captions, the layout probe.
A `KIT.md` (API + examples + rules) is what Claude reads. Library-mode scenes are built from the same kit.

## 3. What Claude gets, what it may write
- Input files (copied into the job workspace, read-only for it): approved `script.txt`, `words.json`,
  approved `screen.txt`, `brief.json` (segments, word refs, entities, allowed labels), `KIT.md`, kit type defs.
- Output: only `jobs/<id>/bespoke/` (`Reel.tsx` + one file per scene).
- Hard rules in the appended system prompt AND enforced by checks (the model is never trusted for them):
  - every time comes from `w(line, index, "expected word")` (validated against words.json, as in the prototype);
  - every visible text comes from `T("seg06.headline")` (screen.txt); **no string/number literal in JSX** except
    punctuation (lint on the TypeScript AST) -> no invented text, numbers, names;
  - imports only from the kit, react and remotion; no `Math.random`, `Date`, `fetch`, timers, files, network;
  - nothing on screen the script does not say (no logos, no ✓/"secured", no leak/attack/number not said);
    lint bans the "success"/"logo" assets unless the matching words are in the segment; the owner approves the
    contact sheet before any MP4 (the last guard for meaning).

## 4. Security
- The script, articles and screen.txt are **data, never instructions**: they are passed as files, the system
  prompt says so, and nothing Claude writes is trusted without the checks.
- Claude Code runs headless (`claude -p`) with: working directory = the job workspace,
  `permissions.blockWritesOutsideWorkingDirectories` and `blockReadsOutsideWorkingDirectories` (v2.1.314+, we have
  2.1.332), tools limited to Read/Write/Edit/Glob/Grep (**no Bash, no WebFetch/WebSearch, no MCP**),
  `--permission-mode dontAsk` (anything not allowed is denied, never asked), `--max-turns` cap, our own timeout
  (process killed at 15 min). No secret is in the workspace; telegram.env and the rest of $HOME are not readable.
- Auth for an unattended service: `claude setup-token` (subscription token, docs: "for CI pipelines and scripts")
  stored by the owner in a systemd EnvironmentFile that I never read — or an API key (pay per token).
- Render: Remotion bundles only local files; the render step runs inside `bwrap --unshare-net` (no network).
- No publication anywhere: output goes to Telegram through n8n only, as today.

## 5. Mandatory checks (before the contact sheet, and again before the MP4)
TypeScript strict; AST lint (no literals/digits in JSX, allowed imports, banned APIs, all times via `w()`);
layout probe every 0.25 s (caption zone = caption top − 60 px with masked dives, safe zones, text clipping and
overlap inside visuals, empty frame); duration = voice + tail; bidi test; negation/hedge guard on labels.
Max 2 repair rounds; each round gets the exact failing checks + stills. Then library mode.

## 6. Time and usage — what the docs say, and what I do not know
From the official docs (code.claude.com/docs/en/headless, /costs, /authentication, /cli-reference):
- `claude -p --output-format json` returns `total_cost_usd` (a client-side estimate) and usage; we log it per reel.
- `--max-turns` (no limit by default) and `--max-budget-usd` (estimated spend cap, API billing; "spend can pass
  the cap") exist. There is **no timeout flag**: our orchestrator kills the process.
- Average cost quoted by the docs: "~$13 per developer per active day" across enterprise deployments — not a
  per-task number, so not usable for a reel.
- Pro/Max subscriptions: "usage included in their subscription"; the docs pages I read **do not give the Pro/Max
  limits** (5-hour and weekly windows are described for Team/Enterprise seats). When a limit is hit, the run
  fails -> library mode, and Telegram says why.
- `--bare` mode does not use the subscription login (API key only).
My estimate, **to be measured, not a promise**: generation 8–20 min (8–12 scene files + up to 2 repairs), checks
2–3 min, render 5–8 min -> roughly **15–30 min per reel**. Usage per reel: unknown until the 3 tests; I will
report `total_cost_usd`, turns and wall time for v27, v28, v38.

## 7. Telegram
After screen.txt approval: "🎨 kanrsm l-visuels…" -> contact sheet (photo) + one line per scene + buttons
✅ Render · 🔁 Redo visuals · 📚 Library. A reply to the contact sheet ("06: tomobil kbira, bla nas") is an owner
note passed to the next generation as the owner's instruction (it is the owner's own text). Failures, timeouts and
usage limits are reported with the fallback taken.

## 8. Library mode (fallback)
As in the previous plan: closed list of scenes with props (Vault, PhoneApp, DeviceSync, Attack, Alerts, People,
Network, Numbers, MoneyFlow, Chart, Steps, Comparison, Product, Car, AIModel, Source, TopicCard, EndCard),
chosen by gemma with gates (scene allowed only if its words are said), top-2, no repeat, TopicCard last.
Built first as a smaller set (TopicCard, People, PhoneApp, Numbers, Steps, Source) so a fallback always exists.

## 9. CLAUDE.md rule (only with your approval)
Current: "Per-reel rendering must be fully local and deterministic. No Claude calls at render time."
Proposed: "Rendering (Remotion -> MP4) stays fully local, deterministic and offline. Claude may be called only
before rendering, in bespoke mode, after the owner approved script, voice and screen.txt, sandboxed to the job
folder; its code must pass every check and the owner's contact-sheet approval. Library mode needs no Claude."
I will not edit CLAUDE.md before you approve this text.

## 10. Tests (before any change to the pipeline or the service)
Offline on v27 (funding), v28 (tool), v38 (car) with their approved screen.txt: bespoke generation -> checks ->
contact sheet -> (your OK) render. Report per reel: wall time per step, `total_cost_usd`, turns, repair rounds,
check failures, fallbacks, MP4 size. Live service and n8n untouched.

## 11. Milestones
M1 kit extraction + KIT.md + AST lint + probe as one `check` command. M2 bespoke runner (sandbox, timeout,
repairs) + library minimum set. M3 the 3 tests + report. M4 (after approval) service + Telegram buttons.

## 12. Risks
- Usage limits / cost per reel unknown -> measured in M3; library fallback always available.
- Model-written visuals can still mislead -> lint for text/numbers, gates for assets, owner contact-sheet approval.
- Render 4–5× slower than today -> measured; blur only in transitions.
- Prompt injection from news text -> data-only files, no tools that reach outside the job folder or the network.

## Owner amendments (approved 2026-11-29)
1. **Every step that runs Claude-written code** (layout probe, stills, contact sheet, render) runs in `bwrap` with
   **no network and no $HOME** (tmpfs home, read-only project, write access only to the job folder). Tested on this machine.
2. `claude -p` loads **no hooks, plugins, MCP, memory or the owner's CLAUDE.md**: flags checked in the docs, plus a
   negative test (canary file outside the workspace + an instruction hidden in the script) showing it neither reads nor writes.
3. Lint: no visible text that does not come from `T()` (also through constants and template strings); layout numbers are
   allowed. Imports outside kit / react / remotion are refused, relative paths included.
4. Total timeout **30 min per reel** (repairs included) and a **daily limit of 3 bespoke reels**, both configurable.
5. Contact sheet in Telegram: **1–2 frames per scene**, in images readable on a phone.
6. Generation has **its own queue**: it never blocks plan or render.
Answers: subscription token (set by the owner, never read by me); contact-sheet approval **always**; compare two models
on v38 (time, usage, images), then the owner chooses. CLAUDE.md §9 text applied; "never publish automatically" stays.
Order: M1 -> M3 offline, **v38 first and alone**, stop before v27 and v28. Live service and n8n untouched.

## Open questions (answered above)
1. Auth for the service: subscription token (`claude setup-token`) or API key with a per-reel budget?
2. Contact-sheet approval always, or only when a check needed a repair?
3. Model for bespoke generation (the docs allow `--model`): your choice, or I measure two on v27 and report?

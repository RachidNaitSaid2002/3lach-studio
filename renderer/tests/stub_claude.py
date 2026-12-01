#!/usr/bin/python3
# Stand-in for the claude binary in runner tests (zero usage). Runs INSIDE the same bwrap sandbox as the real one.
# STUB_MODE: good | bad_then_good | always_bad | sleep | leak
import json, os, sys, time, pathlib
prompt = sys.argv[sys.argv.index("-p") + 1]
if os.environ.get("STUB_MODE") == "writer":   # Claude fallback writer: one JSON result, no tool, nothing written
    seen = {"home": sorted(os.listdir(os.environ["HOME"])), "project_visible": os.path.exists("/home/rachid/3lach-studio/CLAUDE.md"),
            "work_out": sorted(os.listdir("/work/out")), "tools": sys.argv[sys.argv.index("--tools") + 1]}
    print(json.dumps({"type": "result", "subtype": "success", "is_error": False, "num_turns": 1, "total_cost_usd": 0.0,
                      "structured_output": {"hook": "x", "seen": seen}, "result": ""}), flush=True)
    sys.exit(0)
mode = os.environ.get("STUB_MODE", "good")
out = pathlib.Path("/work/out")
brief = json.loads(pathlib.Path("/work/in/brief.json").read_text())
emit = lambda ev: print(json.dumps(ev), flush=True)
emit({"type": "system", "subtype": "init", "cwd": os.getcwd(), "home": os.environ.get("HOME"), "home_entries": sorted(os.listdir(os.environ["HOME"]))})
repair = "FAILED" in prompt
emit({"type": "system", "subtype": "prompt_echo", "prompt": prompt})  # lets tests read the exact prompt from the log
if mode == "sleep":
    time.sleep(600)
bad = mode == "always_bad" or (mode == "bad_then_good" and not repair)
for g in brief["segments"]:
    if g["type"] == "EndCard":
        continue
    body = f'import React from "react";\nimport {{ LibAmbient }} from "@kit";\n\nexport const {g["id"]}: React.FC<{{ dur: number }}> = ({{ dur }}) => <LibAmbient dur={{dur}} />;\n'
    if bad and g["id"] == "S02":
        body = 'import React from "react";\nconst N = "503 km/h";\nexport const S02: React.FC<{ dur: number }> = () => <div>{N}</div>;\n'
    if mode == "leak" and g["id"] == "S01":
        body = "// " + os.environ.get("CLAUDE_CODE_OAUTH_TOKEN", "") + "\n" + body
    (out / f'{g["id"]}.tsx').write_text(body)
emit({"type": "assistant", "message": {"content": [{"type": "tool_use", "name": "Write", "input": {"file_path": "/work/out/S01.tsx"}}]}})
if mode == "leak":
    emit({"type": "assistant", "message": {"content": [{"type": "text", "text": "env " + os.environ.get("CLAUDE_CODE_OAUTH_TOKEN", "")}]}})
emit({"type": "result", "subtype": "success", "is_error": False, "num_turns": 3, "duration_ms": 10, "total_cost_usd": 0.0, "usage": {}})

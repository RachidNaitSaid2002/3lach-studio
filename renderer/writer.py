"""Claude fallback writer for the script source (v6): used ONLY when the Gemini API failed (503 after the waits, daily
quota, timeout, error), never because the checks refused a script (that is a repair, same writer).

claude -p runs in the same bwrap sandbox as bespoke (empty HOME, no project files, token only in the process env),
with NO tool at all (--tools ""): it can only answer. The prompt, JSON schema and checks are the n8n ones (the sources
arrive as data inside the user turn). Limit: N scripts per day (first request of a story = one slot; its single repair
uses no new slot; a third call for the same story is refused). One Claude writer at a time, own lock: never waits on
the render worker. Config: "writer" in renderer/bespoke_config.json (model, effort, daily_limit, timeout_s)."""
import datetime, fcntl, json, os, pathlib, shutil, signal, subprocess, tempfile, threading, time

import bespoke
import sandbox

DEFAULTS = {"model": "claude-sonnet-5-5", "effort": "medium", "daily_limit": 3, "calls_per_story": 2, "timeout_s": 300, "max_turns": 3}
USAGE = bespoke.JOBS / "_writer_claude_usage.json"
LOCK = bespoke.JOBS / "_writer_claude.lock"


def config():
    c = dict(DEFAULTS)
    c.update(bespoke.config().get("writer", {}))
    c["token_file"] = bespoke.config()["token_file"]
    return c


def resets_at(day):
    nxt = datetime.datetime.combine(datetime.date.fromisoformat(day) + datetime.timedelta(days=1), datetime.time())
    return nxt.strftime("%Y-%m-%d %H:%M"), max(0, round((nxt - datetime.datetime.now()).total_seconds() / 60))


def take_slot(story_key, limit, per_story, day=None):
    """(ok, info). A new story takes a slot; a repair of the same story today does not (max per_story calls)."""
    day = day or bespoke.today()
    u = json.loads(USAGE.read_text()) if USAGE.exists() else {}
    d = u.setdefault(day, {"scripts": 0, "stories": {}})
    calls = d["stories"].get(story_key, 0)
    at, mins = resets_at(day)
    info = {"used": d["scripts"], "limit": limit, "resets_at": at, "minutes_left": mins}
    if calls >= per_story:
        return False, {**info, "reason": "story_limit"}
    if calls == 0 and d["scripts"] >= limit:
        return False, {**info, "reason": "daily_limit"}
    if calls == 0:
        d["scripts"] += 1
    d["stories"][story_key] = calls + 1
    tmp = USAGE.with_suffix(".tmp")
    tmp.write_text(json.dumps(u, ensure_ascii=False, indent=1))
    os.replace(tmp, USAGE)
    return True, {**info, "used": d["scripts"]}


def writer_argv(system, user, schema, model, effort, max_turns):
    # same isolation as the bespoke runner, and no tool at all: the model can only write its answer
    settings = {"disableAllHooks": True, "autoMemoryEnabled": False, "includeCoAuthoredBy": False,
                "enabledPlugins": {p: False for p in ("cc-plugin-agents-md@builtin", "cc-plugin-privacy@builtin", "cc-plugin-plugin-authoring@builtin")},
                "permissions": {"defaultMode": "dontAsk", "allow": [],
                                "deny": ["Read", "Write", "Edit", "Glob", "Grep", "Bash", "WebFetch", "WebSearch", "Task", "Agent", "NotebookEdit"],
                                "blockReadsOutsideWorkingDirectories": True, "blockWritesOutsideWorkingDirectories": True}}
    return ["/opt/claude/claude", "-p", user, "--safe-mode", "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}',
            "--disable-slash-commands", "--setting-sources", "", "--settings", json.dumps(settings), "--tools", "",
            "--permission-mode", "dontAsk", "--system-prompt", system, "--json-schema", json.dumps(schema),
            "--model", model, "--effort", effort, "--max-turns", str(max_turns), "--no-session-persistence", "--output-format", "json"]


def run_claude(argv, timeout, secret_env, claude_bin=None):
    """one call in the sandbox; returns (rc, stdout redacted, timed_out)"""
    work = pathlib.Path(tempfile.mkdtemp(prefix="writer-"))
    try:
        (work / "in").mkdir(); (work / "out").mkdir()
        cmd, env = sandbox.claude_run(argv, work / "in", work / "out", secret_env, claude_bin=claude_bin)
        p = subprocess.Popen(cmd, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, start_new_session=True)
        flag = {"t": False}
        killer = threading.Timer(timeout, lambda: (flag.__setitem__("t", True), os.killpg(p.pid, signal.SIGKILL)))
        killer.start()
        try:
            out, _ = p.communicate()
        finally:
            killer.cancel()
        return p.returncode, bespoke.redact(out or "", list(secret_env.values())), flag["t"]
    finally:
        shutil.rmtree(work, ignore_errors=True)


def write(req, claude_bin=None, extra_env=None, runner=None):
    """req = {story_key, attempt, system, user, schema}. Returns {ok, text, model, ...} or {ok: False, reason, ...}."""
    cfg = config()
    with open(LOCK, "a+") as lk:
        fcntl.flock(lk, fcntl.LOCK_EX)           # one Claude writer at a time (own lock, not the service/render one)
        ok, info = take_slot(str(req["story_key"]), cfg["daily_limit"], cfg["calls_per_story"])
        if not ok:
            return {"ok": False, **info}
        try:
            secret_env = bespoke.load_secret(cfg["token_file"])
        except Exception as e:
            return {"ok": False, "reason": "no_token", "message": str(e)[:200], **info}
        secrets = list(secret_env.values())
        secret_env.update(extra_env or {})
        t0 = time.time()
        argv = writer_argv(req["system"], req["user"], req["schema"], cfg["model"], cfg["effort"], cfg["max_turns"])
        rc, out, timed_out = (runner or run_claude)(argv, cfg["timeout_s"], secret_env, claude_bin=claude_bin)
        base = {"model": cfg["model"], "effort": cfg["effort"], "wall_s": round(time.time() - t0, 1), **info}
        if any(s and s in out for s in secrets) or any(s and s[:24] in out for s in secrets if len(s) > 24):
            return {"ok": False, "reason": "token", "message": "token found in the output: answer dropped", **base}
        if timed_out:
            return {"ok": False, "reason": "timeout", "message": f"claude -p took more than {cfg['timeout_s']} s", **base}
        try:
            res = json.loads(out.strip().splitlines()[-1]) if out.strip() else {}
        except ValueError:
            res = {}
        if rc != 0 or not res or res.get("is_error"):
            msg = res.get("result") or res.get("subtype") or out.strip()[-300:]
            reason = "limit" if any(k in str(msg).lower() for k in ("usage limit", "rate limit", "limit reached", "quota", "429")) else "error"
            return {"ok": False, "reason": reason, "message": str(msg)[:300], **base}
        so = res.get("structured_output")
        text = json.dumps(so, ensure_ascii=False) if so is not None else str(res.get("result") or "")
        return {"ok": True, "text": text, "turns": res.get("num_turns"), "cost_usd": res.get("total_cost_usd"), **base}


if __name__ == "__main__":
    # offline test / manual use: the request JSON on stdin, the result JSON on stdout (never the token)
    import sys
    print(json.dumps(write(json.load(sys.stdin)), ensure_ascii=False))

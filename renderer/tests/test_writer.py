"""Claude fallback writer (script source v6): limits, isolation, failures, service endpoint. No real Claude call."""
import json, pathlib, sys, threading, time
import pytest

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import bespoke, writer  # noqa: E402

FAKE = "sk-ant-oat01-" + "TESTTOKEN" * 9 + "-zz"
STUB = HERE / "stub_claude.py"
REQ = {"story_key": "https://example.com/a", "attempt": 1, "system": "rules", "user": "<source id=\"S1\">text</source>", "schema": {"type": "object"}}


@pytest.fixture
def env(tmp_path, monkeypatch):
    tok = tmp_path / "claude.env"
    tok.write_text(f"CLAUDE_CODE_OAUTH_TOKEN={FAKE}\n")
    cfg = dict(bespoke.DEFAULTS, token_file=str(tok), writer={"model": "claude-sonnet-5-5", "effort": "medium", "daily_limit": 3, "timeout_s": 30})
    monkeypatch.setattr(bespoke, "config", lambda: cfg)
    monkeypatch.setattr(writer, "USAGE", tmp_path / "usage.json")
    monkeypatch.setattr(writer, "LOCK", tmp_path / "writer.lock")
    monkeypatch.setattr(bespoke, "today", lambda: "2026-12-01")
    return {"cfg": cfg, "tmp": tmp_path}


def fake_runner(out, rc=0, timed_out=False, seen=None):
    def run(argv, timeout, secret_env, claude_bin=None):
        if seen is not None:
            seen.update(argv=argv, env=secret_env)
        return rc, out, timed_out
    return run


OK = json.dumps({"type": "result", "is_error": False, "num_turns": 1, "total_cost_usd": 0.01, "structured_output": {"hook": "h"}})


def test_flags_model_no_tool_and_token_only_in_env(env):
    seen = {}
    r = writer.write(REQ, runner=fake_runner(OK, seen=seen))
    assert r["ok"] and json.loads(r["text"]) == {"hook": "h"} and r["model"] == "claude-sonnet-5-5"
    a = seen["argv"]
    assert a[a.index("--tools") + 1] == "" and a[a.index("--model") + 1] == "claude-sonnet-5-5" and a[a.index("--effort") + 1] == "medium"
    assert a[a.index("--system-prompt") + 1] == "rules" and json.loads(a[a.index("--json-schema") + 1]) == {"type": "object"}
    assert a[a.index("-p") + 1] == REQ["user"]                      # the sources: in the user turn only
    s = json.loads(a[a.index("--settings") + 1])
    assert {"Read", "Write", "Bash", "WebFetch", "WebSearch"} <= set(s["permissions"]["deny"]) and s["disableAllHooks"]
    assert "--safe-mode" in a and a[a.index("--setting-sources") + 1] == ""
    assert FAKE not in " ".join(a) and seen["env"]["CLAUDE_CODE_OAUTH_TOKEN"] == FAKE


def test_three_scripts_a_day_repair_free_third_call_refused_new_day_ok(env, monkeypatch):
    run = fake_runner(OK)
    for k in ("a", "b", "c"):
        assert writer.write({**REQ, "story_key": k}, runner=run)["ok"]
    r = writer.write({**REQ, "story_key": "d"}, runner=run)
    assert not r["ok"] and r["reason"] == "daily_limit" and r["used"] == 3 and r["resets_at"] == "2026-12-02 00:00"
    assert writer.write({**REQ, "story_key": "a", "attempt": 2}, runner=run)["ok"]          # the repair: no new slot
    assert writer.write({**REQ, "story_key": "a", "attempt": 3}, runner=run)["reason"] == "story_limit"
    monkeypatch.setattr(bespoke, "today", lambda: "2026-12-02")
    assert writer.write({**REQ, "story_key": "d"}, runner=run)["ok"]


@pytest.mark.parametrize("out,rc,to,reason", [
    ("", -9, True, "timeout"),
    (json.dumps({"type": "result", "is_error": True, "result": "Claude usage limit reached"}), 1, False, "limit"),
    (json.dumps({"type": "result", "is_error": True, "result": "API Error 500"}), 1, False, "error"),
    ("not json", 1, False, "error"),
])
def test_failures_are_named(env, out, rc, to, reason):
    r = writer.write(REQ, runner=fake_runner(out, rc, to))
    assert not r["ok"] and r["reason"] == reason


def test_token_in_the_answer_is_dropped(env):
    r = writer.write(REQ, runner=fake_runner(json.dumps({"type": "result", "is_error": False, "result": "x " + FAKE})))
    assert not r["ok"] and r["reason"] == "token" and FAKE not in json.dumps(r)


def test_real_sandbox_with_stub_no_tool_no_project_files(env):
    r = writer.write(REQ, claude_bin=STUB, extra_env={"STUB_MODE": "writer"})
    assert r["ok"], r
    seen = json.loads(r["text"])["seen"]
    assert seen["tools"] == "" and seen["project_visible"] is False and seen["work_out"] == [] and seen["home"] == [".claude"]


# ---------------------------------------------------------------- service endpoint
from test_service import H, svc, store, wait  # noqa: E402,F401


def test_endpoint_ok_limit_bad_request(svc):
    svc.svc.WRITER["fn"] = lambda req: {"ok": True, "text": "{}", "model": "claude-sonnet-5-5"}
    r = svc.post("/writer/claude", headers=H, json=REQ)
    assert r.status_code == 200 and r.json()["writer"] == "claude" and r.json()["model"] == "claude-sonnet-5-5"
    svc.svc.WRITER["fn"] = lambda req: {"ok": False, "reason": "daily_limit", "used": 3, "limit": 3, "resets_at": "x"}
    r = svc.post("/writer/claude", headers=H, json=REQ)
    assert r.status_code == 429 and r.json()["reason"] == "daily_limit"
    svc.svc.WRITER["fn"] = lambda req: {"ok": False, "reason": "timeout"}
    assert svc.post("/writer/claude", headers=H, json=REQ).status_code == 502
    assert svc.post("/writer/claude", headers=H, json={**REQ, "schema": "x"}).status_code == 400
    assert svc.post("/writer/claude", json=REQ).status_code == 403                    # header still required


def test_endpoint_answers_while_a_render_runs(svc):
    gate = threading.Event()
    old = svc.svc.RUNNER["fn"]

    def slow(job_dir, stage):
        if stage == "render":
            gate.wait(10)
        return old(job_dir, stage)
    svc.svc.RUNNER["fn"] = slow
    job = store(svc)
    svc.post("/jobs", headers=H, json={"chat_id": 7994050999, "audio_message_id": 101})
    rev = wait(svc, job, "review")["rev"]
    svc.post(f"/jobs/{job}/approve", headers=H, json={"rev": rev})
    wait(svc, job, "rendering")
    svc.svc.WRITER["fn"] = lambda req: {"ok": True, "text": "{}", "model": "m"}
    t = time.time()
    assert svc.post("/writer/claude", headers=H, json=REQ).status_code == 200
    assert time.time() - t < 2 and svc.get(f"/jobs/{job}", headers=H).json()["state"] == "rendering"
    gate.set()
    wait(svc, job, "done")

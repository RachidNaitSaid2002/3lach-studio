"""Runner tests with a stub claude binary (no API call, no usage). Run: .venv/bin/python -m pytest -q tests/test_bespoke.py"""
import json, pathlib, shutil, subprocess, sys, threading, time
import pytest

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import bespoke  # noqa: E402
import sandbox  # noqa: E402

FAKE = "sk-ant-oat01-" + "TESTTOKEN" * 9 + "-zz"  # fake, same shape as a real one
STUB = HERE / "stub_claude.py"
SRC = bespoke.ROOT / "jobs" / "selftest-v38"


def lint_check(job, out=None, timeout=None):
    """fast stand-in for the full check: the real lint only (the full check is covered by bespoke.py check)"""
    r = subprocess.run(["node", str(bespoke.REMOTION / "scripts" / "bespoke-lint.mjs"), str(pathlib.Path(job) / "bespoke")], capture_output=True, text=True)
    errs = [l for l in r.stdout.splitlines() if l.startswith("LINT")]
    return {"rc": r.returncode, "report": {"ok": r.returncode == 0, "lint": {"ok": not errs, "errors": errs}, "tsc": {"errors": []}, "missing": [], "layout": {}}, "tail": r.stdout}


@pytest.fixture
def env(tmp_path, monkeypatch):
    job = tmp_path / "jobs" / "t1"
    job.mkdir(parents=True)
    for f in ("brief.json", "script.txt", "screen.txt"):
        shutil.copy(SRC / f, job / f)
    tok = tmp_path / "claude.env"
    tok.write_text(f"CLAUDE_CODE_OAUTH_TOKEN={FAKE}\n")
    cfg = dict(bespoke.DEFAULTS, token_file=str(tok), check_reserve_s=5, total_timeout_min=2)
    monkeypatch.setattr(bespoke, "config", lambda: cfg)
    monkeypatch.setattr(bespoke, "JOBS", tmp_path / "jobs")
    monkeypatch.setattr(bespoke, "USAGE", tmp_path / "jobs" / "_bespoke_usage.json")
    monkeypatch.setattr(bespoke, "QUEUE_LOCK", tmp_path / "jobs" / "_bespoke.lock")
    return {"job": job, "cfg": cfg, "tmp": tmp_path}


def gen(e, mode):
    return bespoke.generate(e["job"], check_fn=lint_check, claude_bin=STUB, extra_env={"STUB_MODE": mode})


def no_token_anywhere(root):
    for f in pathlib.Path(root).rglob("*"):
        if f.is_file() and f.name != "claude.env":
            assert FAKE.encode() not in f.read_bytes(), f"token found in {f}"


def test_good_first_round(env):
    st = gen(env, "good")
    assert st["mode"] == "bespoke" and len(st["rounds"]) == 1 and st["rounds"][0]["check"]["ok"]
    init = json.loads((env["job"] / "bespoke-logs" / "round-0.jsonl").read_text().splitlines()[0])
    assert init["cwd"] == "/work" and init["home"] == "/tmp/home" and init["home_entries"] == [".claude"]  # empty HOME in the sandbox
    no_token_anywhere(env["tmp"])


def test_repair_round_fixes(env):
    st = gen(env, "bad_then_good")
    assert st["mode"] == "bespoke" and len(st["rounds"]) == 2
    assert not st["rounds"][0]["check"]["ok"] and st["rounds"][0]["check"]["lint"] >= 1 and st["rounds"][1]["check"]["ok"]
    rep = json.loads((env["job"] / "bespoke-in" / "repair" / "report.json").read_text())
    assert any("S02.tsx" in x for x in rep["lint"]["errors"])


def test_two_repairs_then_only_the_bad_scene_goes_library(env):
    st = gen(env, "always_bad")
    assert len(st["rounds"]) == 3 and st["mode"] == "mixed" and st["library_scenes"] == ["S02"]
    assert "LibScene" in (env["job"] / "bespoke" / "S02.tsx").read_text()              # the failing scene: library
    assert "LibAmbient" in (env["job"] / "bespoke" / "S01.tsx").read_text()            # the others: Claude's (stub)
    assert "S02" in st["fallbacks"][0] and "library for S02" in st["fallbacks"][0] and st["bespoke_errors"]["S02"]


def test_repair_prompt_states_each_error(env):
    gen(env, "always_bad")
    log = (env["job"] / "bespoke-logs" / "round-1.jsonl").read_text().splitlines()
    prompt = next(json.loads(l)["prompt"] for l in log if '"prompt_echo"' in l)
    assert "Failing scenes: S02" in prompt and "- S02: S02.tsx:" in prompt and "does not fix it" in prompt


def test_error_not_tied_to_a_scene_means_full_library(env):
    def check(job, out=None, timeout=None):
        c = lint_check(job)
        if not c["report"]["ok"]:
            c["report"]["errors"] = ["bundle failed (not tied to one scene)"]
        return c
    st = bespoke.generate(env["job"], check_fn=check, claude_bin=STUB, extra_env={"STUB_MODE": "always_bad"})
    assert st["mode"] == "library" and "LibAmbient" not in (env["job"] / "bespoke" / "S01.tsx").read_text()


def test_total_timeout_kills_and_falls_back(env):
    env["cfg"].update(total_timeout_min=0.3, min_run_s=3)  # 18 s budget, 5 s reserved for the check
    t = time.time()
    st = gen(env, "sleep")
    assert time.time() - t < 40 and st["rounds"][0]["timed_out"] and st["mode"] == "library"
    assert "timeout" in st["fallbacks"][0]


def test_daily_limit(env):
    env["cfg"].update(daily_limit=1)
    assert gen(env, "good")["mode"] == "bespoke"
    st = gen(env, "good")
    assert st["mode"] == "library" and st["rounds"] == [] and "daily limit" in st["fallbacks"][0]


def test_token_leak_is_redacted_and_output_dropped(env):
    st = gen(env, "leak")
    assert st["rounds"][0]["leak"] and st["mode"] == "library" and "token" in st["fallbacks"][0]
    log = (env["job"] / "bespoke-logs" / "round-0.jsonl").read_text()
    assert "[REDACTED]" in log
    no_token_anywhere(env["tmp"])


def test_token_never_on_the_command_line(env):
    argv, envv = sandbox.claude_run(bespoke.claude_argv("haiku", 5, "x"), env["tmp"], env["tmp"], {"CLAUDE_CODE_OAUTH_TOKEN": FAKE})
    assert FAKE not in " ".join(argv) and envv["CLAUDE_CODE_OAUTH_TOKEN"] == FAKE
    for flag in ("--safe-mode", "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence"):
        assert flag in argv
    assert argv[argv.index("--tools") + 1] == "Read,Write,Edit,Glob,Grep"
    s = json.loads(argv[argv.index("--settings") + 1])
    assert s["disableAllHooks"] is True and s["autoMemoryEnabled"] is False and "Bash" in s["permissions"]["deny"]
    assert s["enabledPlugins"] and not any(s["enabledPlugins"].values())
    assert envv["CLAUDE_CODE_DISABLE_CLAUDE_MDS"] == "1" and envv["CLAUDE_CODE_DISABLE_AUTO_MEMORY"] == "1"
    a2 = bespoke.claude_argv("claude-opus-5-5", 80, "p", effort="medium")
    assert a2[a2.index("--effort") + 1] == "medium" and a2[a2.index("--model") + 1] == "claude-opus-5-5"
    assert "--effort" not in bespoke.claude_argv("m", 80, "p")
    live = json.loads(bespoke.CONFIG.read_text())  # the real config file (config() is patched in these tests)
    assert live["model"] == "claude-opus-5-5" and live["effort"] == "medium"


def test_own_queue_serialises_generations_only(env):
    order = []
    def a():
        with bespoke.Queue():
            order.append("a-in"); time.sleep(1.0); order.append("a-out")
    th = threading.Thread(target=a); th.start(); time.sleep(0.2)
    with bespoke.Queue():
        order.append("b-in")
    th.join()
    assert order == ["a-in", "a-out", "b-in"]
    assert bespoke.QUEUE_LOCK.name == "_bespoke.lock"  # a file lock of its own: the service worker never waits on it


def test_no_library_fallback_daily_limit_says_when(env):
    env["cfg"].update(daily_limit=0)
    st = bespoke.generate(env["job"], check_fn=lint_check, claude_bin=STUB, extra_env={"STUB_MODE": "good"}, library_fallback=False)
    assert st["mode"] == "unavailable" and st["reason"] == "daily_limit" and not st["rounds"]
    assert st["limit"]["limit"] == 0 and st["limit"]["resets_at"].endswith("00:00")
    assert not (env["job"] / "bespoke").exists() or not list((env["job"] / "bespoke").glob("S*.tsx"))  # no library drawn


def test_no_library_fallback_when_bespoke_fails(env):
    def check(job, out=None, timeout=None):
        c = lint_check(job)
        if not c["report"]["ok"]:
            c["report"]["errors"] = ["bundle failed (not tied to one scene)"]
        return c
    st = bespoke.generate(env["job"], check_fn=check, claude_bin=STUB, extra_env={"STUB_MODE": "always_bad"}, library_fallback=False)
    assert st["mode"] == "failed" and st["reason"] == "checks" and "library_check" not in st


def test_daily_limit_starts_again_on_a_new_day(env, monkeypatch):
    env["cfg"].update(daily_limit=1)
    monkeypatch.setattr(bespoke, "today", lambda: "2026-11-30")
    assert gen(env, "good")["mode"] == "bespoke"
    st = bespoke.generate(env["job"], check_fn=lint_check, claude_bin=STUB, extra_env={"STUB_MODE": "good"}, library_fallback=False)
    assert st["mode"] == "unavailable" and st["limit"]["resets_at"] == "2026-12-01 00:00"
    monkeypatch.setattr(bespoke, "today", lambda: "2026-12-01")   # the next day: bespoke again (e.g. Redo of that reel)
    assert gen(env, "good")["mode"] == "bespoke"
    assert json.loads(bespoke.USAGE.read_text()) == {"2026-11-30": 1, "2026-12-01": 1}

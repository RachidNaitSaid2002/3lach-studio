"""Service tests with a fake pipeline (no GPU, no Telegram). Run: .venv/bin/python -m pytest -q tests"""
import importlib, json, os, pathlib, shutil, sys, threading, time

import pytest

HERE = pathlib.Path(__file__).resolve().parents[1]
REPO = HERE.parent
H = {"X-3lach": "reel"}
FIXTURE = REPO / "jobs" / "v38"  # a real planned job: its screen.generated.json is used as the fake plan


@pytest.fixture()
def svc(tmp_path, monkeypatch):
    monkeypatch.setenv("RENDER_ROOT", str(tmp_path))
    monkeypatch.setenv("RENDER_GPU_WAIT", "0")
    monkeypatch.setenv("RENDER_EVENT_LEASE", "0.3")
    (tmp_path / "jobs").mkdir()
    sys.path.insert(0, str(HERE))
    import service
    importlib.reload(service)
    calls, active, peak = [], [0], [0]
    lock = threading.Lock()

    def fake(job_dir, stage):
        with lock:
            active[0] += 1
            peak[0] = max(peak[0], active[0])
        calls.append((job_dir.name, stage))
        time.sleep(0.15)
        try:
            if stage == "plan":
                if (job_dir / "FAIL_PLAN").exists():
                    return {"ok": False, "errors": ["FATAL: whisper exploded"]}
                shutil.copy(FIXTURE / "screen.generated.json", job_dir)
                service.screen.write(job_dir)
                return {"ok": True, "total_sec": 1, "plan": {"notes": []}}
            status = [l for l in (job_dir / "screen.txt").read_text().splitlines() if l.startswith("status:")][0]
            if status != "status: approved":
                return {"ok": False, "errors": ["FATAL: screen.txt is not approved"]}
            (job_dir / "reel.mp4").write_bytes(b"\x00\x00\x00\x18ftypmp42")
            return {"ok": True, "total_sec": 2, "output": {"mb": 0.1, "duration": 77.1}}
        finally:
            with lock:
                active[0] -= 1

    service.RUNNER["fn"] = fake

    def fake_cover(job_dir, title):
        calls.append((job_dir.name, "cover:" + title))
        (job_dir / "cover.png").write_bytes(b"\x89PNG\r\n\x1a\n")
        return {"ok": True, "scene": "S01", "kind": "bespoke", "check": {"ok": True, "issues": []}, "tried": ["S01 bespoke: ok"]}

    service.RUNNER["cover"] = fake_cover
    from fastapi.testclient import TestClient
    with TestClient(service.app, base_url="http://127.0.0.1:8787") as c:
        c.calls, c.peak, c.svc = calls, peak, service
        yield c


def store(c, msg=101, chat=7994050999):
    wav = (FIXTURE / "voice.wav").read_bytes()
    r = c.post("/scripts", headers=H, data={"chat_id": str(chat), "audio_message_id": str(msg), "script": "سطر واحد.\nسطر جوج. <short pause>"},
               files={"audio": ("v.wav", wav, "audio/wav")})
    assert r.status_code == 200, r.text
    return f"{chat}-{msg}"


def wait(c, job, state, t=10):
    t0 = time.time()
    while time.time() - t0 < t:
        st = c.get(f"/jobs/{job}", headers=H).json()
        if st["state"] == state:
            return st
        time.sleep(0.05)
    raise AssertionError(f"{job} never reached {state}: {st}")


def events(c):
    """consume like n8n: one event per GET, ack it by its seq, until nothing is left"""
    out = []
    for _ in range(200):
        ev = c.get("/events", headers=H).json()["event"]
        if not ev:
            break
        assert c.post("/events/ack", headers=H, json={"seq": ev["seq"]}).status_code == 200
        out.append(ev)
    return out


# ---------------------------------------------------------------- security
def test_header_host_and_cors(svc):
    assert svc.get("/health").status_code == 403                                   # no X-3lach
    assert svc.get("/health", headers={"X-3lach": "nope"}).status_code == 403
    assert svc.get("/health", headers={**H, "Host": "evil.example:8787"}).status_code == 403
    assert svc.get("/health", headers={**H, "Host": "localhost:8787"}).status_code == 403
    r = svc.options("/jobs", headers={**H, "Origin": "http://evil.example", "Access-Control-Request-Method": "POST"})
    assert r.status_code == 405 and not any(k.lower().startswith("access-control") for k in r.headers)
    r = svc.get("/health", headers={**H, "Origin": "http://evil.example"})
    assert r.status_code == 200 and not any(k.lower().startswith("access-control") for k in r.headers)


def test_bad_ids_and_missing_script(svc):
    assert svc.get("/jobs/../../etc", headers=H).status_code in (400, 404)
    assert svc.get("/jobs/abc", headers=H).status_code == 400
    r = svc.post("/jobs", headers=H, json={"chat_id": 7994050999, "audio_message_id": 999})
    assert r.status_code == 404 and "no script" in r.json()["detail"]


# ---------------------------------------------------------------- full flow with revs
def test_flow_review_edit_approve_done_redo(svc):
    job = store(svc)
    r = svc.post("/jobs", headers=H, json={"chat_id": 7994050999, "audio_message_id": 101}).json()
    assert r["new"] and r["state"] == "queued"
    st = wait(svc, job, "review")
    assert st["rev"] == 1
    time.sleep(0.2)
    ev = [e for e in events(svc) if e["type"] == "review"][-1]
    assert ev["rev"] == 1 and "06 headline:" in ev["text"] and "item1" in ev["text"]
    # edit with item1/item2 -> new rev 2
    r = svc.post(f"/jobs/{job}/edits", headers=H, json={"rev": 1, "text": "06 headline: Bugatti: 490 km/h فـ2019\n02 item2: النهار اللول: 490 km/h"})
    assert r.status_code == 200, r.text
    assert r.json()["rev"] == 2
    scr = svc.get(f"/jobs/{job}/screen", headers=H).text
    assert "headline: Bugatti: 490 km/h فـ2019" in scr and "item: النهار اللول: 490 km/h" in scr and "status: draft" in scr
    # approving the OLD message (rev 1) is refused, the current one works
    assert svc.post(f"/jobs/{job}/approve", headers=H, json={"rev": 1}).status_code == 409
    assert svc.post(f"/jobs/{job}/approve", headers=H, json={"rev": 2}).status_code == 200
    st = wait(svc, job, "done")
    assert svc.get(f"/jobs/{job}/reel.mp4", headers=H).status_code == 200
    done = [e for e in events(svc) if e["type"] == "done"][-1]
    assert done["rev"] == 2 and done["video"] == f"/jobs/{job}/reel.mp4"
    # redo: back to review with the same text, rev 3; old buttons refused
    assert svc.post(f"/jobs/{job}/redo", headers=H, json={"rev": 1}).status_code == 409
    r = svc.post(f"/jobs/{job}/redo", headers=H, json={"rev": 2}).json()
    assert r["rev"] == 3 and r["state"] == "review"
    assert "headline: Bugatti: 490 km/h فـ2019" in svc.get(f"/jobs/{job}/screen", headers=H).text
    assert svc.post(f"/jobs/{job}/approve", headers=H, json={"rev": 2}).status_code == 409


def test_same_click_twice_runs_once(svc):
    job = store(svc)
    for _ in range(3):
        svc.post("/jobs", headers=H, json={"chat_id": 7994050999, "audio_message_id": 101})
    wait(svc, job, "review")
    time.sleep(0.3)
    assert [c for c in svc.calls if c[1] == "plan"] == [(job, "plan")]
    assert any(e["type"] == "info" for e in events(svc))


# ---------------------------------------------------------------- edits
def test_edit_errors_apply_nothing(svc):
    job = store(svc)
    svc.post("/jobs", headers=H, json={"chat_id": 7994050999, "audio_message_id": 101})
    wait(svc, job, "review")
    before = svc.get(f"/jobs/{job}/screen", headers=H).text
    r = svc.post(f"/jobs/{job}/edits", headers=H, json={"rev": 1, "text": "06 headline: OK\n99 headline: x\n02 item: no index\nhello"})
    assert r.status_code == 422
    errs = r.json()["errors"]
    assert len(errs) == 3 and any("99" in e for e in errs) and any("item1" in e for e in errs)
    assert svc.get(f"/jobs/{job}/screen", headers=H).text == before          # nothing applied
    assert svc.get(f"/jobs/{job}", headers=H).json()["rev"] == 1             # rev unchanged
    assert any(e["type"] == "edit_error" for e in events(svc))


def test_edit_item_remove_and_add_and_dash(svc):
    job = store(svc)
    svc.post("/jobs", headers=H, json={"chat_id": 7994050999, "audio_message_id": 101})
    wait(svc, job, "review")
    r = svc.post(f"/jobs/{job}/edits", headers=H, json={"rev": 1, "text": "02 item2: -\n05 headline: -"})
    assert r.status_code == 200, r.text
    scr = svc.get(f"/jobs/{job}/screen", headers=H).text
    blk = scr.split("[seg 02")[1].split("[seg 03")[0]
    assert blk.count("item:") == 1
    r = svc.post(f"/jobs/{job}/edits", headers=H, json={"rev": 2, "text": "02 item2: سطر جديد"})
    assert r.status_code == 200
    blk = svc.get(f"/jobs/{job}/screen", headers=H).text.split("[seg 02")[1].split("[seg 03")[0]
    assert blk.count("item:") == 2 and "item: سطر جديد" in blk
    assert "headline: -" in svc.get(f"/jobs/{job}/screen", headers=H).text.split("[seg 05")[1].split("[seg 06")[0]


# ---------------------------------------------------------------- queue, failures, events
def test_one_job_at_a_time(svc):
    jobs = [store(svc, msg=m) for m in (201, 202, 203)]
    for m in (201, 202, 203):
        svc.post("/jobs", headers=H, json={"chat_id": 7994050999, "audio_message_id": m})
    for j in jobs:
        wait(svc, j, "review")
    assert svc.peak[0] == 1
    assert [c[0] for c in svc.calls] == jobs  # FIFO


def test_failure_is_reported_and_retry(svc):
    job = store(svc)
    (pathlib.Path(os.environ["RENDER_ROOT"]) / "jobs" / job).mkdir(parents=True)
    (pathlib.Path(os.environ["RENDER_ROOT"]) / "jobs" / job / "FAIL_PLAN").write_text("1")
    svc.post("/jobs", headers=H, json={"chat_id": 7994050999, "audio_message_id": 101})
    st = wait(svc, job, "failed")
    assert st["step"] == "plan"
    ev = [e for e in events(svc) if e["type"] == "failed"][-1]
    assert ev["step"] == "plan" and "whisper exploded" in ev["errors"][0]
    (pathlib.Path(os.environ["RENDER_ROOT"]) / "jobs" / job / "FAIL_PLAN").unlink()
    assert svc.post(f"/jobs/{job}/retry", headers=H, json={"rev": 0}).status_code == 200
    wait(svc, job, "review")


def test_review_is_two_events_text_then_file(svc):
    job = store(svc)
    svc.post("/jobs", headers=H, json={"chat_id": 7994050999, "audio_message_id": 101})
    wait(svc, job, "review")
    time.sleep(0.2)
    evs = events(svc)
    assert [e["type"] for e in evs] == ["queued", "planning", "review", "review_file"]
    txt, doc = evs[2]["telegram"], evs[3]["telegram"]
    assert txt["method"] == "sendMessage" and "file" not in txt
    assert doc["method"] == "sendDocument" and doc["file"] == f"/jobs/{job}/screen" and "text" not in doc
    for m in (txt, doc):
        assert [b["callback_data"] for b in m["reply_markup"]["inline_keyboard"][0]] == [f"ap:{job}:1", f"cx:{job}:1"]


def test_one_event_at_a_time_with_lease_and_single_ack(svc):
    for k in range(3):
        svc.svc.emit("7994050999-5", 0, "info", text=f"m{k}")
    e1 = svc.get("/events", headers=H).json()
    assert e1["event"]["seq"] == 1 and e1["event"]["telegram"]["text"] == "ℹ️ m0"
    assert svc.get("/events", headers=H).json() == {"event": None, "in_flight": 1}   # leased: no double send
    time.sleep(0.35)                                                                 # lease over, not acked
    again = svc.get("/events", headers=H).json()["event"]
    assert again["seq"] == 1 and again["tries"] == 2
    assert svc.post("/events/ack", headers=H, json={"seq": 1}).json() == {"acked": 1}
    nxt = svc.get("/events", headers=H).json()["event"]
    assert nxt["seq"] == 2                                                           # ack of 1 did not ack 2
    assert svc.post("/events/ack", headers=H, json={"seq": 3}).status_code == 200    # ack is per event
    time.sleep(0.35)
    assert svc.get("/events", headers=H).json()["event"]["seq"] == 2
    assert svc.post("/events/ack", headers=H, json={"seq": 999}).status_code == 404


def test_dead_letter_after_5_tries(svc):
    svc.svc.emit("7994050999-6", 2, "done", mb=1, duration=3, video="/jobs/7994050999-6/reel.mp4")
    svc.svc.emit("7994050999-6", 2, "info", text="after")
    for k in range(5):
        e = svc.get("/events", headers=H).json()["event"]
        assert e["seq"] == 1 and e["tries"] == k + 1
        time.sleep(0.35)                                   # n8n failed to send: never acked
    e = svc.get("/events", headers=H).json()["event"]      # 6th poll: dead letter, next event goes out
    assert e["seq"] == 2
    svc.post("/events/ack", headers=H, json={"seq": 2})
    dl = svc.get("/events", headers=H).json()["event"]
    assert dl["type"] == "dead_letter" and dl["lost"] == "done" and len(dl["telegram"]["text"]) < 200
    # a dead letter that also dies does not create another one
    for _ in range(5):
        time.sleep(0.35)
        svc.get("/events", headers=H)
    time.sleep(0.35)
    assert svc.get("/events", headers=H).json()["event"] is None


def test_every_text_and_caption_within_telegram_limits(svc):
    u16 = svc.svc.u16
    huge = "تبديل " * 3000
    cases = [
        ("review", {"text": "🎬 Reel · 7994050999-7 · rev 3\n" + huge, "applied": [f"{i:02d} headline: {huge[:300]}" for i in range(40)]}),
        ("failed", {"step": "render", "errors": [huge] * 10}),
        ("edit_error", {"errors": [huge] * 30}),
        ("done", {"mb": 9, "duration": 77, "video": "/x", "fallbacks": [huge] * 9}),
        ("review_file", {}), ("info", {"text": huge}),
    ]
    for t, d in cases:
        m = svc.svc.telegram({"seq": 1, "job": "7994050999-7", "rev": 3, "type": t, **d})
        if "text" in m:
            assert u16(m["text"]) <= 4000, (t, u16(m["text"]))
        if "caption" in m:
            assert u16(m["caption"]) <= 1000, (t, u16(m["caption"]))
    m = svc.svc.telegram({"seq": 1, "job": "7994050999-7", "rev": 3, "type": "review", "text": "x", "applied": [str(i) for i in range(50)]})
    assert "+44 khrin" in m["text"]


def test_cancel_then_actions_refused(svc):
    job = store(svc)
    svc.post("/jobs", headers=H, json={"chat_id": 7994050999, "audio_message_id": 101})
    wait(svc, job, "review")
    assert svc.post(f"/jobs/{job}/cancel", headers=H, json={"rev": 1}).status_code == 200
    assert svc.post(f"/jobs/{job}/approve", headers=H, json={"rev": 1}).status_code == 409


def test_restart_recovery(svc, tmp_path):
    job = store(svc)
    svc.post("/jobs", headers=H, json={"chat_id": 7994050999, "audio_message_id": 101})
    wait(svc, job, "review")
    p = pathlib.Path(os.environ["RENDER_ROOT"]) / "jobs" / job / "state.json"
    st = json.loads(p.read_text()); st["state"] = "rendering"; p.write_text(json.dumps(st))
    svc.svc.recover()
    st = svc.get(f"/jobs/{job}", headers=H).json()
    assert st["state"] == "failed" and "restarted" in st["errors"][0]


def test_killed_render_after_redo_is_failed_and_old_reel_is_gone(svc, tmp_path):
    """real run_stage + a fake pipeline.py: plan ok, first render ok, redo -> render killed (SIGKILL).
    The old log-render.json / reel.mp4 must not make it look done."""
    fake = tmp_path / "fake_pipeline.py"
    fake.write_text(f"""
import json, os, pathlib, shutil, signal, sys
job, stage = pathlib.Path(sys.argv[1]), sys.argv[3]
sys.path.insert(0, {str(HERE)!r})
import screen
if stage == "plan":
    shutil.copy({str(FIXTURE / "screen.generated.json")!r}, job)
    screen.write(job)
    (job / "log-plan.json").write_text(json.dumps({{"ok": True, "total_sec": 1}}))
    sys.exit(0)
if (job / "KILL").exists():
    os.kill(os.getpid(), signal.SIGKILL)
(job / "reel.mp4").write_bytes(b"real-video")
(job / "log-render.json").write_text(json.dumps({{"ok": True, "output": {{"mb": 1, "duration": 54}}}}))
""")
    svc.svc.PIPELINE = fake
    svc.svc.RUNNER["fn"] = svc.svc.run_stage
    job = store(svc)
    svc.post("/jobs", headers=H, json={"chat_id": 7994050999, "audio_message_id": 101})
    wait(svc, job, "review")
    svc.post(f"/jobs/{job}/approve", headers=H, json={"rev": 1})
    wait(svc, job, "done")
    jd = pathlib.Path(os.environ["RENDER_ROOT"]) / "jobs" / job
    assert (jd / "reel.mp4").read_bytes() == b"real-video" and (jd / "log-render.json").exists()
    # Redo -> approve -> the render process is killed
    assert svc.post(f"/jobs/{job}/redo", headers=H, json={"rev": 1}).status_code == 200
    (jd / "KILL").write_text("1")
    assert svc.post(f"/jobs/{job}/approve", headers=H, json={"rev": 2}).status_code == 200
    st = wait(svc, job, "failed")
    assert st["step"] == "render" and "exit code -9" in st["errors"][0]
    assert not (jd / "reel.mp4").exists() and not (jd / "log-render.json").exists()
    assert svc.get(f"/jobs/{job}/reel.mp4", headers=H).status_code == 404
    time.sleep(0.2)
    failed = [e for e in events(svc) if e["type"] == "failed"][-1]
    assert failed["rev"] == 2 and "exit code -9" in failed["telegram"]["text"]
    # retry works once the cause is gone
    (jd / "KILL").unlink()
    assert svc.post(f"/jobs/{job}/retry", headers=H, json={"rev": 2}).status_code == 200
    wait(svc, job, "done")


def test_nonzero_exit_with_a_log_is_failed(svc, tmp_path):
    fake = tmp_path / "fake_exit.py"
    fake.write_text("""
import json, pathlib, sys
job, stage = pathlib.Path(sys.argv[1]), sys.argv[3]
(job / f"log-{stage}.json").write_text(json.dumps({"ok": True}))
sys.exit(3)
""")
    svc.svc.PIPELINE = fake
    out = svc.svc.run_stage(pathlib.Path(os.environ["RENDER_ROOT"]) / "jobs", "plan")
    assert out["ok"] is False and "exit code 3" in out["errors"][-1]


# ---------------------------------------------------------------- bugs from the first real Telegram test
def test_body_not_json_is_400_not_500(svc):
    job = store(svc)
    svc.post("/jobs", headers=H, json={"chat_id": 7994050999, "audio_message_id": 101})
    wait(svc, job, "review")
    for path in ("/jobs", f"/jobs/{job}/approve", f"/jobs/{job}/edits", f"/jobs/{job}/cancel", "/events/ack"):
        for body, ctype in ((b"", "application/json"), (b"not json", "application/json"), (b"[1,2]", "application/json"), (b"", "text/plain")):
            r = svc.post(path, headers={**H, "Content-Type": ctype}, content=body)
            assert r.status_code == 400, (path, body, r.status_code, r.text)
    assert svc.post("/events/ack", headers=H, json={"seq": "abc"}).status_code == 400
    assert svc.get(f"/jobs/{job}", headers=H).json()["state"] == "review"   # nothing changed


def test_get_jobs_with_a_json_body_still_works(svc):
    # n8n "Call service" always sends a JSON body now; /reels is a GET with "{}"
    r = svc.request("GET", "/jobs", headers={**H, "Content-Type": "application/json"}, content=b"{}")
    assert r.status_code == 200 and "jobs" in r.json()


def test_state_file_never_read_half_written(svc, tmp_path):
    """writers and readers of state.json at the same time: atomic replace -> no JSONDecodeError ever"""
    import concurrent.futures as cf
    s = svc.svc
    jd = pathlib.Path(os.environ["RENDER_ROOT"]) / "jobs" / "7994050999-555"
    jd.mkdir(parents=True)
    st0 = {"id": "7994050999-555", "rev": 0, "state": "review", "pad": "x" * 200000}
    s.save(dict(st0))
    errors = []

    def writer(k):
        for i in range(150):
            s.save({**st0, "rev": i, "w": k})

    def reader(_):
        for _ in range(300):
            try:
                assert s.load("7994050999-555")["id"] == "7994050999-555"
            except Exception as e:  # noqa: BLE001
                errors.append(repr(e))

    with cf.ThreadPoolExecutor(8) as ex:
        list(ex.map(writer, range(3)))
        list(ex.map(reader, range(5)))
    with cf.ThreadPoolExecutor(8) as ex:
        fs = [ex.submit(writer, k) for k in range(3)] + [ex.submit(reader, k) for k in range(5)]
        [f.result() for f in fs]
    assert errors == []
    assert not list(jd.glob(".*.tmp"))  # no temp files left behind


def test_many_approves_and_reads_at_once_one_render(svc):
    """the 14:04:34 case: two (here 24) approves of the same rev + reads at the same moment -> no 500, one render"""
    import concurrent.futures as cf
    job = store(svc)
    svc.post("/jobs", headers=H, json={"chat_id": 7994050999, "audio_message_id": 101})
    wait(svc, job, "review")
    codes = []

    def approve(_):
        codes.append(svc.post(f"/jobs/{job}/approve", headers=H, json={"rev": 1}).status_code)

    def read(_):
        codes.append(svc.get(f"/jobs/{job}", headers=H).status_code)
        codes.append(svc.get("/jobs", headers=H).status_code)

    with cf.ThreadPoolExecutor(16) as ex:
        fs = [ex.submit(approve, i) for i in range(24)] + [ex.submit(read, i) for i in range(24)]
        [f.result() for f in fs]
    assert 500 not in codes, codes
    assert codes.count(200) == 24 * 2 + 1          # all reads + exactly one approve
    assert codes.count(409) == 23
    wait(svc, job, "done")
    time.sleep(0.3)
    assert [c for c in svc.calls if c[1] == "render"] == [(job, "render")]


# ---------------------------------------------------------------- cover + caption + sources after the MP4
def store_v6(c, msg=301, extra=None):
    wav = (FIXTURE / "voice.wav").read_bytes()
    x = extra if extra is not None else {"cover_title": "جوج سطور ف تيست واحد", "sources": [{"id": "S1", "publisher": "Ex", "kind": "article", "url": "https://ex.com/a", "junk": 1}],
                                         "numbers": [{"digits": "2", "spoken": "جوج"}]}
    r = c.post("/scripts", headers=H, data={"chat_id": "7994050999", "audio_message_id": str(msg), "script": "سطر واحد.\nسطر جوج ف تيست واحد. <short pause>",
                                            "extra": json.dumps(x, ensure_ascii=False)}, files={"audio": ("v.wav", wav, "audio/wav")})
    assert r.status_code == 200, r.text
    return f"7994050999-{msg}"


def to_done(c, job):
    assert c.post("/jobs", headers=H, json={"chat_id": 7994050999, "audio_message_id": int(job.split("-")[1])}).status_code == 200
    st = wait(c, job, "review")
    assert c.post(f"/jobs/{job}/approve", headers=H, json={"rev": st["rev"]}).status_code == 200
    return wait(c, job, "done")


def test_cover_title_from_the_writer_in_screen_txt_and_review(svc, tmp_path):
    job = store_v6(svc)
    assert svc.post("/jobs", headers=H, json={"chat_id": 7994050999, "audio_message_id": 301}).status_code == 200
    wait(svc, job, "review")
    jd = tmp_path / "jobs" / job
    assert json.loads((jd / "cover.json").read_text())["sources"][0] == {"id": "S1", "publisher": "Ex", "kind": "article", "url": "https://ex.com/a"}
    assert "cover: جوج سطور ف تيست واحد" in (jd / "screen.txt").read_text()
    rv = [e for e in events(svc) if e["type"] == "review"][-1]
    assert "cover: جوج سطور ف تيست واحد" in rv["telegram"]["text"]


def test_cover_edit_in_review_is_checked(svc, tmp_path):
    job = store_v6(svc, 302)
    assert svc.post("/jobs", headers=H, json={"chat_id": 7994050999, "audio_message_id": 302}).status_code == 200
    st = wait(svc, job, "review")
    r = svc.post(f"/jobs/{job}/edits", headers=H, json={"rev": st["rev"], "text": "cover: OpenAI دارت 90 حاجة"})
    assert r.status_code == 422 and any("OpenAI" in e and "90" in e for e in r.json()["errors"])
    r = svc.post(f"/jobs/{job}/edits", headers=H, json={"rev": st["rev"], "text": "cover: سطر جوج ف تيست واحد"})
    assert r.status_code == 200, r.text
    assert svc.svc.screen.cover_title(tmp_path / "jobs" / job) == "سطر جوج ف تيست واحد"


def test_after_the_mp4_cover_caption_sources_then_reply_new_title(svc, tmp_path):
    job = store_v6(svc, 303)
    to_done(svc, job)
    time.sleep(0.3)
    evs = events(svc)
    types = [e["type"] for e in evs]
    i = types.index("done")
    assert types[i + 1:i + 4] == ["cover", "caption", "sources"], types
    cov, cap, src = evs[i + 1]["telegram"], evs[i + 2]["telegram"], evs[i + 3]["telegram"]
    assert cov["method"] == "sendDocument" and cov["field"] == "document" and cov["file"] == f"/jobs/{job}/cover.png"
    assert cov["caption"].startswith(f"🖼️ Cover · {job} · rev ") and "جوج سطور ف تيست واحد" in cov["caption"]
    assert cap["method"] == "sendMessage" and cap["entities"] == [{"type": "pre", "offset": 0, "length": svc.svc.u16(cap["text"])}]
    assert "تابع @3lach.ai" in cap["text"] and len([w for w in cap["text"].split() if w.startswith("#")]) == 5
    assert "https://ex.com/a" in src["text"] and src["text"].startswith("📚 Sources")
    assert svc.get(f"/jobs/{job}/cover.png", headers=H).status_code == 200
    rev = svc.get(f"/jobs/{job}", headers=H).json()["rev"]
    # reply to the cover: a bad title is refused with the reasons, a good one gives a new cover
    r = svc.post(f"/jobs/{job}/cover", headers=H, json={"rev": rev, "title": "شوف هاد التيست"})
    assert r.status_code == 422
    assert [e for e in events(svc) if e["type"] == "cover_error"]
    r = svc.post(f"/jobs/{job}/cover", headers=H, json={"rev": rev, "title": "سطر جوج ف تيست واحد"})
    assert r.status_code == 200, r.text
    time.sleep(0.4)
    new = [e for e in events(svc) if e["type"] == "cover"]
    assert new and "سطر جوج ف تيست واحد" in new[-1]["telegram"]["caption"]
    assert (job, "cover:سطر جوج ف تيست واحد") in svc.calls


def test_no_title_and_no_sources_v5_script(svc, tmp_path):
    job = store(svc, 304)          # v5: no extra
    to_done(svc, job)
    time.sleep(0.3)
    evs = events(svc)
    by = {e["type"]: e for e in evs}
    if "cover_missing" in by:
        assert by["cover_missing"]["telegram"]["text"].startswith(f"🖼️ Cover · {job} · rev ")
    else:
        assert by["cover"]["telegram"]["method"] == "sendDocument"
    assert "ma kaynin" in by["sources"]["telegram"]["text"]
    assert by["caption"]["telegram"]["entities"][0]["type"] == "pre"

"""Service with RENDER_ENGINE=bespoke (Phase 5, M4): fake visuals / render runners, no Claude, no GPU, no Telegram."""
import json, os, pathlib, threading, time

import pytest

from test_service import H, FIXTURE, events, store, svc, wait  # noqa: F401  (svc is the shared fixture)

FAKE_JPG = b"\xff\xd8\xff\xe0fakejpg\xff\xd9"


@pytest.fixture()
def bsvc(monkeypatch, request):
    monkeypatch.setenv("RENDER_ENGINE", "bespoke")
    c = request.getfixturevalue("svc")
    calls = {"visuals": [], "render": [], "notes": []}
    gate = threading.Event()
    gate.set()

    def visuals(jd, mode):
        calls["visuals"].append((jd.name, mode))
        n = jd / "owner-note.txt"
        calls["notes"].append(n.read_text().strip() if n.exists() else None)
        gate.wait(10)
        if (jd / "FAIL_VISUALS").exists() and mode == "bespoke":
            return {"ok": False, "mode": "failed", "reason": "checks", "fallbacks": ["checks still failing after 2 repair rounds"],
                    "bespoke_errors": {"S03": ['S03.tsx:19  text-like string in prop id= "s03dev"']}}
        if (jd / "LIMIT").exists() and mode == "bespoke":
            return {"ok": False, "mode": "unavailable", "reason": "daily_limit", "fallbacks": ["daily limit reached (3 bespoke reels)"],
                    "limit": {"used": 3, "limit": 3, "resets_at": "2026-12-01 00:00", "minutes_left": 44}}
        if (jd / "MIXED").exists():
            mode = "mixed"
        d = jd / "bespoke-check"
        d.mkdir(exist_ok=True)
        for i in (1, 2, 3):
            (d / f"contact-{i:02d}.jpg").write_bytes(FAKE_JPG)
        extra = {"library_scenes": ["S03"], "bespoke_errors": {"S03": ["S03.tsx:19  lint: x"]}} if mode == "mixed" else {}
        return {"ok": True, "mode": mode, "model": "claude-opus-5-5", "fallbacks": [], "scenes": ["S01 HookTitle: …", "S02 Statement: …"], **extra}

    def bespoke_render(jd):
        calls["render"].append(jd.name)
        (jd / "reel.mp4").write_bytes(b"\x00\x00\x00\x18ftypmp42")
        return {"ok": True, "total_sec": 1, "output": {"mb": 11.8, "duration": 76.2}}

    c.svc.RUNNER["visuals"] = visuals
    c.svc.RUNNER["bespoke_render"] = bespoke_render
    c.bcalls, c.gate = calls, gate
    return c


def to_review(c, msg=101):
    job = store(c, msg)
    c.post("/jobs", headers=H, json={"chat_id": 7994050999, "audio_message_id": msg})
    return job, wait(c, job, "review")["rev"]


def test_classic_engine_is_the_default(svc):
    assert svc.svc.ENGINE == "classic" and svc.get("/health", headers=H).json()["engine"] == "classic"
    kb = svc.svc.telegram({"seq": 1, "job": "7994050999-7", "rev": 1, "type": "review", "text": "x"})["reply_markup"]
    assert [b["callback_data"][:2] for b in kb["inline_keyboard"][0]] == ["ap", "cx"]


def test_bespoke_flow_sheet_then_render(bsvc):
    c = bsvc
    assert c.get("/health", headers=H).json()["engine"] == "bespoke"
    job, rev = to_review(c)
    events(c)
    kb = c.svc.telegram({"seq": 1, "job": job, "rev": rev, "type": "review", "text": "x"})["reply_markup"]
    assert [b["callback_data"].split(":")[0] for b in kb["inline_keyboard"][0]] == ["ap", "ac", "cx"]
    assert c.post(f"/jobs/{job}/approve", headers=H, json={"rev": rev}).json()["state"] == "visuals"
    st = wait(c, job, "sheet")
    assert st["rev"] == rev + 1 and st["visuals"] == "bespoke" and c.bcalls["visuals"] == [(job, "bespoke")]
    evs = events(c)
    imgs = [e for e in evs if e["type"] == "sheet_image"]
    assert [e["n"] for e in imgs] == [1, 2, 3]
    tg = [e["telegram"] for e in imgs]
    assert all(t["method"] == "sendPhoto" and t["field"] == "photo" for t in tg)
    assert c.get(tg[0]["file"], headers=H).content == FAKE_JPG
    sheet = [e for e in evs if e["type"] == "sheet"][-1]["telegram"]
    assert [b["callback_data"] for b in sheet["reply_markup"]["inline_keyboard"][0]] == [f"vr:{job}:{rev + 1}", f"vd:{job}:{rev + 1}", f"vl:{job}:{rev + 1}"]
    assert sheet["text"].startswith(f"🎨 Visuals · {job} · rev {rev + 1} · 🎨 bespoke · claude-opus-5-5")
    # an old button (rev of the review) is refused, the sheet's rev renders with the bespoke renderer
    assert c.post(f"/jobs/{job}/visuals/render", headers=H, json={"rev": rev}).status_code == 409
    assert c.post(f"/jobs/{job}/visuals/render", headers=H, json={"rev": rev + 1}).status_code == 200
    wait(c, job, "done")
    assert c.bcalls["render"] == [job] and not [x for x in c.calls if x[1] == "render"]  # classic render never ran
    done = [e for e in events(c) if e["type"] == "done"][-1]
    assert "🎨 bespoke" in done["telegram"]["caption"]
    assert c.get(f"/jobs/{job}/reel.mp4", headers=H).status_code == 200


def test_redo_with_note_and_library(bsvc):
    c = bsvc
    job, rev = to_review(c)
    c.post(f"/jobs/{job}/approve", headers=H, json={"rev": rev})
    r1 = wait(c, job, "sheet")["rev"]
    assert c.post(f"/jobs/{job}/visuals/redo", headers=H, json={"rev": r1, "note": "S06: bla tomobil"}).status_code == 200
    r2 = wait(c, job, "sheet")["rev"]
    assert r2 == r1 + 1 and c.bcalls["notes"][-1] == "S06: bla tomobil"
    assert c.post(f"/jobs/{job}/visuals/library", headers=H, json={"rev": r2}).status_code == 200
    st = wait(c, job, "sheet")
    assert st["visuals"] == "library" and c.bcalls["visuals"][-1] == (job, "library") and c.bcalls["notes"][-1] is None
    assert c.post(f"/jobs/{job}/visuals/nope", headers=H, json={"rev": st["rev"]}).status_code == 404


def test_classic_button_uses_the_old_engine(bsvc):
    c = bsvc
    job, rev = to_review(c)
    assert c.post(f"/jobs/{job}/approve", headers=H, json={"rev": rev, "engine": "classic"}).json()["state"] == "approved"
    wait(c, job, "done")
    assert not c.bcalls["visuals"] and not c.bcalls["render"] and (job, "render") in c.calls


def blocked_flow(c, marker):
    job, rev = to_review(c)
    jd = pathlib.Path(os.environ["RENDER_ROOT"]) / "jobs" / job
    (jd / marker).touch()
    c.post(f"/jobs/{job}/approve", headers=H, json={"rev": rev})
    st = wait(c, job, "blocked")
    evs = events(c)
    assert not [e for e in evs if e["type"] in ("sheet", "sheet_image")]          # no library sheet on its own
    assert not c.bcalls["render"] and not [x for x in c.calls if x[1] == "render"]  # nothing rendered, the reel waits
    b = [e for e in evs if e["type"] == "blocked"][-1]["telegram"]
    assert [x["callback_data"] for x in b["reply_markup"]["inline_keyboard"][0]] == [f"vb:{job}:{st['rev']}", f"vl:{job}:{st['rev']}", f"vc:{job}:{st['rev']}"]
    return job, st, jd, b["text"]


def test_bespoke_failure_waits_with_reason_and_choices(bsvc):
    c = bsvc
    job, st, jd, txt = blocked_flow(c, "FAIL_VISUALS")
    assert "bespoke ma mmkench" in txt and "bespoke fshel f checks" in txt and "S03" in txt and "kaytsenna" in txt
    # 🎞️ Classic: the old engine renders
    assert c.post(f"/jobs/{job}/visuals/classic", headers=H, json={"rev": st["rev"]}).status_code == 200
    wait(c, job, "done")
    assert (job, "render") in c.calls and not c.bcalls["render"]


def test_daily_limit_message_says_when_and_library_is_only_on_request(bsvc):
    c = bsvc
    job, st, jd, txt = blocked_flow(c, "LIMIT")
    assert "7edd youmi" in txt and "3/3" in txt and "2026-12-01 00:00" in txt and "44 min" in txt
    assert [m for _, m in c.bcalls["visuals"]] == ["bespoke"]
    # 📚 Library only on the owner's click -> a sheet that says so
    assert c.post(f"/jobs/{job}/visuals/library", headers=H, json={"rev": st["rev"]}).status_code == 200
    st2 = wait(c, job, "sheet")
    sheet = [e for e in events(c) if e["type"] == "sheet"][-1]["telegram"]["text"]
    assert "📚 library (khtiyar dyalk)" in sheet and st2["visuals"] == "library"
    # render / redo are refused while blocked, ⏳ retry bespoke works once possible
    job2, st3, jd2, _ = blocked_flow(c, "LIMIT") if False else (job, st2, jd, "")
    (jd / "LIMIT").unlink()
    assert c.post(f"/jobs/{job}/visuals/bespoke", headers=H, json={"rev": st2["rev"]}).status_code == 200
    assert wait(c, job, "sheet")["visuals"] == "bespoke"


def test_blocked_refuses_render_and_redo(bsvc):
    c = bsvc
    job, st, jd, _ = blocked_flow(c, "LIMIT")
    assert c.post(f"/jobs/{job}/visuals/render", headers=H, json={"rev": st["rev"]}).status_code == 409   # nothing to render
    # a reply to the blocked message = bespoke again with that note (still blocked by the limit here)
    assert c.post(f"/jobs/{job}/visuals/redo", headers=H, json={"rev": st["rev"], "note": "S02: bla nas"}).status_code == 200
    st = wait(c, job, "blocked") if c.get(f"/jobs/{job}", headers=H).json()["rev"] > st["rev"] else wait(c, job, "blocked")
    assert c.bcalls["notes"][-1] == "S02: bla nas"
    assert c.post(f"/jobs/{job}/cancel", headers=H, json={"rev": c.get(f"/jobs/{job}", headers=H).json()["rev"]}).status_code == 200


def test_mixed_sheet_names_the_library_scenes(bsvc):
    c = bsvc
    job, rev = to_review(c)
    (pathlib.Path(os.environ["RENDER_ROOT"]) / "jobs" / job / "MIXED").touch()
    c.post(f"/jobs/{job}/approve", headers=H, json={"rev": rev})
    st = wait(c, job, "sheet")
    sheet = [e for e in events(c) if e["type"] == "sheet"][-1]["telegram"]["text"]
    assert "🎨 bespoke + 📚 library" in sheet and "library ghir f: S03" in sheet and "bespoke fshel: S03" in sheet
    c.post(f"/jobs/{job}/visuals/render", headers=H, json={"rev": st["rev"]})
    wait(c, job, "done")
    assert "🎨 bespoke + 📚 library" in [e for e in events(c) if e["type"] == "done"][-1]["telegram"]["caption"]


def test_visuals_do_not_block_other_reels(bsvc):
    c = bsvc
    c.gate.clear()                                # visuals of reel A hang...
    a, rev = to_review(c, 101)
    c.post(f"/jobs/{a}/approve", headers=H, json={"rev": rev})
    time.sleep(0.3)
    b = store(c, 102)                             # ...while reel B is planned and reviewed
    c.post("/jobs", headers=H, json={"chat_id": 7994050999, "audio_message_id": 102})
    wait(c, b, "review")
    assert c.get(f"/jobs/{a}", headers=H).json()["state"] == "visuals"
    # cancel during visuals: the result is dropped
    assert c.post(f"/jobs/{a}/cancel", headers=H, json={"rev": rev}).status_code == 200
    c.gate.set()
    time.sleep(0.5)
    assert c.get(f"/jobs/{a}", headers=H).json()["state"] == "cancelled"


def test_restart_during_visuals_then_retry(bsvc):
    c = bsvc
    job, rev = to_review(c)
    c.post(f"/jobs/{job}/approve", headers=H, json={"rev": rev})
    wait(c, job, "sheet")
    p = pathlib.Path(os.environ["RENDER_ROOT"]) / "jobs" / job / "state.json"
    st = json.loads(p.read_text()); st["state"] = "visuals"; p.write_text(json.dumps(st))
    c.svc.recover()
    st = c.get(f"/jobs/{job}", headers=H).json()
    assert st["state"] == "failed" and st["step"] == "visuals"
    assert c.post(f"/jobs/{job}/retry", headers=H, json={"rev": st["rev"]}).json()["state"] == "visuals"
    wait(c, job, "sheet")


def test_sheet_messages_within_telegram_limits(bsvc):
    u16 = bsvc.svc.u16
    huge = "تبديل " * 3000
    m = bsvc.svc.telegram({"seq": 1, "job": "7994050999-7", "rev": 3, "type": "sheet", "mode": "bespoke", "model": "x",
                           "scenes": [huge] * 40, "fallbacks": [huge] * 9})
    assert u16(m["text"]) <= 4000
    m = bsvc.svc.telegram({"seq": 1, "job": "7994050999-7", "rev": 3, "type": "sheet_image", "n": 1, "of": 7})
    assert u16(m["caption"]) <= 1000 and m["file"] == "/jobs/7994050999-7/sheet/1"

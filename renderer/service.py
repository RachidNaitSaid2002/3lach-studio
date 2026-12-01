"""3lach reel service — local only (127.0.0.1:8787), no Telegram, no token, one job at a time.

n8n is the only Telegram client. It calls this service and polls GET /events (outbox with ack) every 10 s.
Security (local): every request needs header "X-3lach: reel" and Host "127.0.0.1:8787"; no CORS headers, OPTIONS refused
(a web page in a browser cannot call it: the custom header forces a preflight that is never allowed).

Jobs: id = "<chat_id>-<audio_message_id>". States: queued -> planning -> review -> approved -> rendering -> done
(+ failed, cancelled, waiting_gpu). Every owner action carries the job "rev"; an older rev is refused (409).

Engine (env RENDER_ENGINE): "classic" (default, Phase 3 engine, unchanged) or "bespoke" (Phase 5): after ✅ the
visuals are drawn (Claude in a sandbox, own queue) -> contact sheet in Telegram -> ✅ Render / 🔁 Redo / 📚 Library.
The review then has a 🎞️ Classic button: the old engine stays one click away. States added: visuals, sheet.

Run: .venv/bin/uvicorn service:app --host 127.0.0.1 --port 8787   (systemd/3lach-renderer.service)
"""
import contextlib, json, os, pathlib, queue, re, shutil, subprocess, sys, threading, time, urllib.request

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import screen  # noqa: E402

ROOT = pathlib.Path(os.environ.get("RENDER_ROOT", HERE.parent))
JOBS = ROOT / "jobs"
SCRIPTS = JOBS / "_scripts"
OUTBOX = JOBS / "_events.jsonl"
HOST = os.environ.get("RENDER_HOST", "127.0.0.1:8787")
HEADER = ("x-3lach", "reel")
OWNER = os.environ.get("OWNER_CHAT_ID", "")  # optional second check (n8n already filters)
GPU_WAIT = float(os.environ.get("RENDER_GPU_WAIT", "600"))
MAX_AUDIO = 25 * 1024 * 1024
ENGINE = os.environ.get("RENDER_ENGINE", "classic")
VISUALS_TIMEOUT = float(os.environ.get("RENDER_VISUALS_TIMEOUT", str(45 * 60)))
ID_RE = re.compile(r"^-?\d{1,15}-\d{1,12}$")

LOCK = threading.RLock()


def write_atomic(path, text):
    """write to a unique temp file in the same folder, then os.replace: a reader sees the old or the new file, never half"""
    path = pathlib.Path(path)
    tmp = path.with_name(f".{path.name}.{os.getpid()}.{threading.get_ident()}.tmp")
    tmp.write_text(text)
    os.replace(tmp, path)


async def json_body(request):
    """request body must be a JSON object; anything else is the caller's error (400), never a 500"""
    try:
        b = await request.json()
    except Exception:
        raise HTTPException(400, "body must be JSON")
    if not isinstance(b, dict):
        raise HTTPException(400, "body must be a JSON object")
    return b


@contextlib.asynccontextmanager
async def lifespan(_app):
    start()
    yield


app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)


# ---------------------------------------------------------------- guard (header + host, no CORS)
@app.middleware("http")
async def guard(request: Request, call_next):
    if request.method == "OPTIONS":
        return JSONResponse({"error": "no CORS"}, status_code=405)
    if request.headers.get("host") != HOST:
        return JSONResponse({"error": "bad host"}, status_code=403)
    if request.headers.get(HEADER[0]) != HEADER[1]:
        return JSONResponse({"error": "missing X-3lach header"}, status_code=403)
    return await call_next(request)


# ---------------------------------------------------------------- outbox (n8n polls one event, sends it, acks it)
LEASE = float(os.environ.get("RENDER_EVENT_LEASE", "180"))
MAX_TRIES = 5
TEXT_MAX, CAPTION_MAX = 4000, 1000          # Telegram: 4096 / 1024 (UTF-16 units), kept with a margin
EV_STATE = JOBS / "_events_state.json"


def u16(t):
    return len(t.encode("utf-16-le")) // 2


def clamp(t, n):
    """cut a text to n UTF-16 units (Telegram counts that way), on a line/word boundary, with "…" """
    t = t or ""
    if u16(t) <= n:
        return t
    cut = t
    while u16(cut) > n - 2:
        cut = cut[: max(0, len(cut) - max(1, (u16(cut) - n) // 2 + 1))]
    sp = max(cut.rfind("\n"), cut.rfind(" "))
    if sp > len(cut) * 0.6:
        cut = cut[:sp]
    return cut.rstrip() + " …"


def _list(items, n_max=6, each=160):
    items = [clamp(str(x), each) for x in (items or [])]
    more = len(items) - n_max
    return items[:n_max] + ([f"+{more} khrin"] if more > 0 else [])


ENGINE_NAME = {"bespoke": "🎨 bespoke", "mixed": "🎨 bespoke + 📚 library", "library": "📚 library", "classic": "🎞️ classic"}


def fallback_reasons(res):
    """one readable line per failed engine: which engine, which scene, which rule"""
    out = []
    for name, key in (("bespoke", "bespoke_errors"), ("library", "library_errors")):
        errs = res.get(key) or {}
        if errs:
            out.append(f"{name} fshel: " + "; ".join(f"{k}: {v[0]}" for k, v in list(errs.items())[:3]))
    for f in res.get("fallbacks") or []:
        if "daily limit" in f or "timeout" in f or "token" in f:
            out.append(f)
    return out or [str(x) for x in (res.get("fallbacks") or res.get("errors") or ["sabab ma t3rfch"])][:2]


def telegram(ev):
    """the exact Telegram message for one event (one event = one message), always inside Telegram limits"""
    job, rev = ev["job"], ev["rev"]
    audio = int(str(job).split("-")[-1])
    base = {"reply_parameters": {"message_id": audio, "allow_sending_without_reply": True}}
    review_kb = {"inline_keyboard": [[{"text": "✅ Approve", "callback_data": f"ap:{job}:{rev}"}, {"text": "❌ Cancel", "callback_data": f"cx:{job}:{rev}"}]]}
    if ENGINE == "bespoke":  # the old engine stays one click away
        review_kb["inline_keyboard"][0].insert(1, {"text": "🎞️ Classic", "callback_data": f"ac:{job}:{rev}"})
    t = ev["type"]
    if t == "sheet_image":
        return {**base, "method": "sendPhoto", "field": "photo", "file": f"/jobs/{job}/sheet/{ev['n']}",
                "caption": clamp(f"🎨 Visuals · {job} · rev {rev} · {ev['n']}/{ev['of']}", CAPTION_MAX)}
    if t == "blocked":
        lim = ev.get("limit") or {}
        why = {"daily_limit": f"7edd youmi dyal bespoke tsala ({lim.get('used')}/{lim.get('limit')} lyoum). Kayrj3 m3a {lim.get('resets_at')} (wqt dyal machine, f ~{lim.get('minutes_left')} min).",
               "timeout": "bespoke fat l-wqt (30 min) bla ma ysali.",
               "checks": "bespoke fshel f checks mor l-repairs.",
               "token": "token ban f output dyal Claude: tms7 kolchi.",
               "library": "library fshlat f checks."}.get(ev.get("reason"), "bespoke ma khdmch.")
        lines = "\n".join("• " + x for x in _list(ev.get("reasons"), 3, 300))
        txt = f"⏸️ Visuals · {job} · rev {rev} · bespoke ma mmkench\nSabab: {why}" + (f"\n{lines}" if lines else "") + \
              "\n\nReel kaytsenna. Khtar:\n⏳ 3awd bespoke · 📚 Library (dwayr la, rsom basita) · 🎞️ Classic (engine l-9dim)"
        kb = {"inline_keyboard": [[{"text": "⏳ 3awd bespoke", "callback_data": f"vb:{job}:{rev}"}, {"text": "📚 Library", "callback_data": f"vl:{job}:{rev}"},
                                   {"text": "🎞️ Classic", "callback_data": f"vc:{job}:{rev}"}]]}
        return {**base, "method": "sendMessage", "text": clamp(txt, TEXT_MAX), "reply_markup": kb}
    if t == "sheet":
        mode = ev.get("mode")
        head = f"🎨 Visuals · {job} · rev {rev} · {ENGINE_NAME.get(mode, mode)}" + (f" · {ev['model']}" if ev.get("model") and mode in ("bespoke", "mixed") else "")
        if mode == "mixed":
            head += "\n📚 library ghir f: " + ", ".join(ev.get("library_scenes") or [])
        if mode == "library":
            head += " (khtiyar dyalk)"
        body = "\n".join(_list(ev.get("scenes"), 14, 90))
        fb = ("\n⚠️ " + "\n⚠️ ".join(_list(ev.get("reasons"), 3, 300))) if ev.get("reasons") else ""
        tail = "\n\n↩️ Reply b molahada (ex: \"S06: bla tomobil\") = 🔁 Redo b had l-molahada."
        kb = {"inline_keyboard": [[{"text": "✅ Render", "callback_data": f"vr:{job}:{rev}"}, {"text": "🔁 Redo", "callback_data": f"vd:{job}:{rev}"},
                                   {"text": "📚 Library", "callback_data": f"vl:{job}:{rev}"}]]}
        return {**base, "method": "sendMessage", "text": clamp(head + "\n" + body + fb + tail, TEXT_MAX), "reply_markup": kb}
    if t == "review":
        extra = ("\n✏️ tbddl: " + " | ".join(_list(ev.get("applied")))) if ev.get("applied") else ""
        return {**base, "method": "sendMessage", "text": clamp(ev["text"] + extra, TEXT_MAX), "reply_markup": review_kb}
    if t == "review_file":
        return {**base, "method": "sendDocument", "field": "document", "file": f"/jobs/{job}/screen",
                "caption": clamp(f"🎬 Reel · {job} · rev {rev} · screen.txt", CAPTION_MAX), "reply_markup": review_kb}
    if t == "done":
        eng = " · 🎞️ classic (fallback)" if ev.get("visuals") == "classic-fallback" else (" · " + ENGINE_NAME[ev["visuals"]]) if ev.get("visuals") in ENGINE_NAME else ""
        cap = f"✅ Reel · {job} · rev {rev} · {ev.get('mb')} MB · {round(ev.get('duration') or 0)} s{eng}\n⚠️ Zid label \"AI\" f Instagram. Nashr manuel.\n🖼️ Cover, 💬 caption w 📚 sources jayin mor had l-video."
        if ev.get("fallbacks"):
            cap += "\n" + "\n".join(_list(ev["fallbacks"], 3, 200))
        return {**base, "method": "sendVideo", "field": "video", "file": ev["video"], "caption": clamp(cap, CAPTION_MAX),
                "reply_markup": {"inline_keyboard": [[{"text": "🔁 Redo", "callback_data": f"rd:{job}:{rev}"}]]}}
    if t == "cover":
        cap = f"🖼️ Cover · {job} · rev {rev}\n3onwan: {ev.get('title')}\nVisuel: {ev.get('scene')} ({ev.get('kind')})"
        if not ev.get("ok"):
            cap += "\n⚠️ check ma dazch: " + " | ".join(_list(ev.get("issues"), 3, 150))
        cap += "\n↩️ Reply 3la had cover b 3onwan jdid (3–6 klmat) = cover jdid."
        return {**base, "method": "sendDocument", "field": "document", "file": f"/jobs/{job}/cover.png", "caption": clamp(cap, CAPTION_MAX)}
    if t == "cover_missing":
        return {**base, "method": "sendMessage", "text": clamp(f"🖼️ Cover · {job} · rev {rev}\nMa kaynch 3onwan sali7 l cover.\n↩️ Reply 3la had message b 3onwan (3–6 klmat, jomla wad7a, ghir ma3loumat mn script).", TEXT_MAX)}
    if t == "cover_error":
        return {**base, "method": "sendMessage", "text": clamp("⚠️ 3onwan dyal cover ma tqblch:\n" + "\n".join("• " + x for x in _list(ev.get("errors"), 6, 200)), TEXT_MAX)}
    if t == "caption":
        txt = clamp(ev.get("text", ""), TEXT_MAX)
        out = {**base, "method": "sendMessage", "text": txt, "entities": [{"type": "pre", "offset": 0, "length": u16(txt)}]}
        return out
    if t == "sources":
        src = ev.get("sources") or []
        rows = [f"{s.get('id', i + 1)} · {s.get('publisher', '')} ({s.get('kind', '')})\n{s.get('url', '')}" for i, s in enumerate(src)]
        txt = f"📚 Sources · {job}\n" + ("\n".join(rows) if rows else "ma kaynin (had script ma jach mn v6)")
        return {**base, "method": "sendMessage", "text": clamp(txt, TEXT_MAX), "link_preview_options": {"is_disabled": True}}
    if t == "failed":
        txt = f"❌ Reel {job} · {ev.get('step')}:\n" + "\n".join(_list(ev.get("errors"), 4, 400))
        return {**base, "method": "sendMessage", "text": clamp(txt, TEXT_MAX),
                "reply_markup": {"inline_keyboard": [[{"text": "🔁 Retry", "callback_data": f"rt:{job}:{rev}"}, {"text": "🛑 Cancel", "callback_data": f"cx:{job}:{rev}"}]]}}
    if t == "edit_error":
        return {**base, "method": "sendMessage", "text": clamp(f"⚠️ ma tbddl walo (rev {rev}):\n" + "\n".join(_list(ev.get("errors"), 8, 300)), TEXT_MAX)}
    if t == "dead_letter":
        return {**base, "method": "sendMessage", "text": clamp(f"⚠️ message dyal reel ma wslch mn 5 mo7awalat ({ev.get('lost')} · {job} · rev {rev}). Chouf /reels.", TEXT_MAX)}
    pos = f" ({ev['position']})" if ev.get("position") else ""
    retry = f" · retry {ev['retry']}" if ev.get("retry") else ""
    T = {"queued": f"🎬 Reel f queue{pos}{retry}",
         "planning": "🧠 kanwjjed screen.txt…", "waiting_gpu": "⏳ GPU mchghoul (" + ", ".join(ev.get("models") or []) + "): kantsenna",
         "approved": f"✅ approved rev {rev} · " + ("🎨 visuels f queue" if ev.get("engine") == "bespoke" else "render f queue"),
         "rendering": "🎞️ kanrendri… (~2–3 min)",
         "visuals": "📚 kanwjjd l-visuels dyal library… (~3 min)" if ev.get("mode") == "library" else "🎨 kanrsm l-visuels (Claude, ~10–15 min)…",
         "cancelled": f"🛑 Reel {job} cancelled", "info": f"ℹ️ {ev.get('text', '')}"}
    return {**base, "method": "sendMessage", "text": clamp(T.get(t, f"ℹ️ {t}"), TEXT_MAX)}


def emit(job_id, rev, type_, **data):
    with LOCK:
        seq = 1
        if OUTBOX.exists():
            last = OUTBOX.read_text().strip().splitlines()
            if last:
                seq = json.loads(last[-1])["seq"] + 1
        ev = {"seq": seq, "ts": round(time.time(), 1), "job": job_id, "rev": rev, "type": type_, **data}
        with OUTBOX.open("a") as f:
            f.write(json.dumps(ev, ensure_ascii=False) + "\n")
        return ev


def _ev_state():
    return json.loads(EV_STATE.read_text()) if EV_STATE.exists() else {}


def _ev_save(st):
    write_atomic(EV_STATE, json.dumps(st))


@app.get("/events")
def events():
    """ONE event at a time, in order. It is leased for LEASE s: a second poll in that time gets nothing (no double send).
    Not acked after the lease -> served again; after MAX_TRIES -> dead letter + one short message."""
    with LOCK:
        if not OUTBOX.exists():
            return {"event": None}
        evs = [json.loads(l) for l in OUTBOX.read_text().splitlines() if l.strip()]
        st, now = _ev_state(), time.time()
        for e in evs:
            s = st.get(str(e["seq"]), {})
            if s.get("done") or s.get("dead"):
                continue
            if s.get("lease", 0) > now:
                return {"event": None, "in_flight": e["seq"]}
            if s.get("tries", 0) >= MAX_TRIES:
                s["dead"] = True
                st[str(e["seq"])] = s
                _ev_save(st)
                if e["type"] != "dead_letter":  # never a dead letter about a dead letter
                    emit(e["job"], e["rev"], "dead_letter", lost=e["type"], lost_seq=e["seq"])
                return events()
            s["tries"] = s.get("tries", 0) + 1
            s["lease"] = now + LEASE
            st[str(e["seq"])] = s
            _ev_save(st)
            return {"event": {**e, "tries": s["tries"], "telegram": telegram(e)}}
        return {"event": None}


@app.post("/events/ack")
async def events_ack(request: Request):
    """ack ONE event, by its own seq (after n8n sent its Telegram message)"""
    b = await json_body(request)
    try:
        seq = int(b.get("seq", 0))
    except (TypeError, ValueError):
        raise HTTPException(400, "seq must be a number")
    with LOCK:
        st = _ev_state()
        s = st.get(str(seq), {})
        if not OUTBOX.exists() or not any(json.loads(l)["seq"] == seq for l in OUTBOX.read_text().splitlines() if l.strip()):
            raise HTTPException(404, "unknown event")
        s["done"] = True
        s.pop("lease", None)
        st[str(seq)] = s
        _ev_save(st)
    return {"acked": seq}


# ---------------------------------------------------------------- job state
def jdir(job_id):
    if not ID_RE.match(job_id or ""):
        raise HTTPException(400, "bad job id")
    return JOBS / job_id


def load(job_id):
    p = jdir(job_id) / "state.json"
    with LOCK:
        if not p.exists():
            raise HTTPException(404, "job not found")
        return json.loads(p.read_text())


def save(st):
    with LOCK:
        st["updated"] = round(time.time(), 1)
        write_atomic(JOBS / st["id"] / "state.json", json.dumps(st, ensure_ascii=False, indent=1))


def set_state(st, state, **extra):
    with LOCK:
        st.update(state=state, **extra)
        st.setdefault("history", []).append([round(time.time(), 1), state])
        save(st)


def transition(job_id, state, expect=None, **extra):
    """read-modify-write of state.json in ONE locked step (worker side). Returns the new state, or None if the job
    is no longer in an expected state (e.g. cancelled meanwhile)."""
    with LOCK:
        st = load(job_id)
        if expect is not None and st["state"] not in expect:
            return None
        set_state(st, state, **extra)
        return st


def check_rev(st, rev, allowed):
    if st["state"] not in allowed:
        raise HTTPException(409, f"job is {st['state']}, not {'/'.join(allowed)}")
    if int(rev) != st["rev"]:
        raise HTTPException(409, f"old message (rev {rev}); current rev is {st['rev']}")


# ---------------------------------------------------------------- worker: one job at a time
Q: "queue.Queue[tuple[str, str]]" = queue.Queue()


PYBIN = HERE / ".venv/bin/python"
PIPELINE = HERE / "pipeline.py"


def run_stage(job_dir, stage):
    """the Phase 3 pipeline in its own process (GPU memory is freed when it exits).
    Old results are removed first, so a killed/crashed run can never look like a success."""
    log = job_dir / f"log-{stage}.json"
    log.unlink(missing_ok=True)
    if stage == "render":
        (job_dir / "reel.mp4").unlink(missing_ok=True)
    r = subprocess.run([str(PYBIN), str(PIPELINE), str(job_dir), "--stage", stage], capture_output=True, text=True)
    if not log.exists():
        tail = (r.stderr or r.stdout or "").strip().splitlines()[-2:]
        return {"ok": False, "errors": [f"pipeline {stage} stopped (exit code {r.returncode}) without a log. {' '.join(tail)[:300]}"]}
    data = json.loads(log.read_text())
    if r.returncode != 0:
        data["ok"] = False
        data.setdefault("errors", []).append(f"pipeline {stage} exit code {r.returncode}")
    return data


BESPOKE = HERE / "bespoke.py"


def run_visuals(job_dir, mode):
    """bespoke (Claude in bwrap, checks, repairs, library fallback) or library, in its own process: the service never
    holds the Claude token. Returns bespoke-status.json + one line per scene for the Telegram message."""
    for f in [job_dir / "bespoke-status.json", *(job_dir / "bespoke-check").glob("contact-*.jpg")]:
        f.unlink(missing_ok=True)
    try:
        gen = ["generate", "--mode", mode] + (["--no-library-fallback"] if mode == "bespoke" else [])
        for cmd in (["brief"], gen):
            r = subprocess.run([str(PYBIN), str(BESPOKE), cmd[0], str(job_dir), *cmd[1:]], capture_output=True, text=True, timeout=VISUALS_TIMEOUT)
            if r.returncode != 0:
                tail = (r.stderr or r.stdout or "").strip().splitlines()[-1:]
                return {"ok": False, "errors": [f"bespoke {cmd[0]} exit {r.returncode}: {' '.join(tail)[:300]}"]}
    except subprocess.TimeoutExpired:
        return {"ok": False, "errors": [f"visuals took more than {int(VISUALS_TIMEOUT / 60)} min"]}
    p = job_dir / "bespoke-status.json"
    if not p.exists():
        return {"ok": False, "errors": ["no bespoke-status.json"]}
    st = json.loads(p.read_text())
    brief = json.loads((job_dir / "brief.json").read_text())
    st["scenes"] = [f"{g['id']} {g['type']}: {g['said'][:60]}" for g in brief["segments"] if g["type"] != "EndCard"]
    st["cost_usd"] = round(sum(((r.get("result") or {}).get("total_cost_usd") or 0) for r in st.get("rounds", [])), 3)
    st["rounds"] = len(st.get("rounds", []))
    return st


def run_bespoke_render(job_dir):
    """render of the approved contact sheet: Remotion in the offline sandbox + mix -> reel.mp4 (same place as classic)"""
    out = job_dir / "reel.mp4"
    out.unlink(missing_ok=True)
    t0 = time.time()
    r = subprocess.run([str(PYBIN), str(BESPOKE), "render", str(job_dir)], capture_output=True, text=True)
    src = job_dir / "bespoke-render" / "reel.mp4"
    if r.returncode != 0 or not src.exists():
        tail = (r.stderr or r.stdout or "").strip().splitlines()[-1:]
        return {"ok": False, "errors": [f"bespoke render exit {r.returncode}: {' '.join(tail)[:300]}"]}
    shutil.copy(src, out)
    dur = json.loads((job_dir / "brief.json").read_text()).get("duration")
    return {"ok": True, "total_sec": round(time.time() - t0, 1), "output": {"mb": round(out.stat().st_size / 1e6, 1), "duration": dur}}


COVER = HERE / "cover.py"


def run_cover(job_dir, title):
    """cover.png (Remotion still in the offline sandbox, no Claude) in its own process; returns cover.make() result"""
    try:
        r = subprocess.run([str(PYBIN), str(COVER), str(job_dir), title], capture_output=True, text=True, timeout=900)
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": "cover took more than 15 min"}
    try:
        res = json.loads(r.stdout[r.stdout.index("{"):])
    except ValueError:
        return {"ok": False, "error": ((r.stderr or r.stdout or "").strip().splitlines() or ["cover failed"])[-1][:300]}
    if r.returncode != 0 and res.get("problems"):
        return {"ok": False, "error": " | ".join(res["problems"])}
    return res


RUNNER = {"fn": run_stage, "visuals": run_visuals, "bespoke_render": run_bespoke_render, "cover": run_cover}


def cover_meta(jd):
    p = jd / "cover.json"
    try:
        return json.loads(p.read_text()) if p.exists() else {}
    except ValueError:
        return {}


def send_cover(job_id, rev):
    """cover image (or a request for a title): never fails the reel, whatever happens"""
    jd = JOBS / job_id
    title = screen.cover_title(jd) if (jd / "screen.txt").exists() else ""
    if not title:
        emit(job_id, rev, "cover_missing")
        return
    res = RUNNER["cover"](jd, title)
    if not (jd / "cover.png").exists() or res.get("error"):
        emit(job_id, rev, "info", text=f"⚠️ cover ma tsawbatch: {res.get('error') or 'no cover.png'}")
        emit(job_id, rev, "cover_missing")
        return
    emit(job_id, rev, "cover", title=title, ok=res.get("ok"), scene=res.get("scene"), kind=res.get("kind"),
         issues=(res.get("check") or {}).get("issues", [])[:3], tried=res.get("tried", [])[:3])


def publish_kit(job_id, rev):
    """after the MP4: cover (document), caption (one code block), sources. Nothing is published to Instagram."""
    import cover
    jd = JOBS / job_id
    try:
        send_cover(job_id, rev)
    except Exception as e:
        emit(job_id, rev, "info", text=f"⚠️ cover ma tsawbatch: {e}"[:300])
    try:
        c = cover.caption(jd)
        emit(job_id, rev, "caption", text=c["text"], problems=c["problems"])
    except Exception as e:
        emit(job_id, rev, "info", text=f"⚠️ caption ma tsawbatch: {e}"[:300])
    emit(job_id, rev, "sources", sources=(cover_meta(jd).get("sources") or [])[:8])


def gpu_busy():
    try:
        with urllib.request.urlopen("http://127.0.0.1:11434/api/ps", timeout=3) as r:
            return [m["name"] for m in json.loads(r.read()).get("models", [])]
    except Exception:
        return []


def wait_gpu(st):
    t0 = time.time()
    told = False
    while GPU_WAIT > 0 and time.time() - t0 < GPU_WAIT:
        busy = gpu_busy()
        if not busy:
            return
        if not told:
            emit(st["id"], st["rev"], "waiting_gpu", models=busy)
            told = True
        time.sleep(15)


def queue_position(job_id):
    with Q.mutex:
        ids = [j for j, _ in list(Q.queue)]
    return ids.index(job_id) + 1 if job_id in ids else 0


def first_errors(log, n=3):
    errs = log.get("errors") or []
    return [e[:400] for e in errs[:n]]


def work_once(job_id, action):
    jd = JOBS / job_id
    if action == "plan":
        st = load(job_id)
        if st["state"] not in ("queued",):
            return
        wait_gpu(st)
        st = transition(job_id, "planning", expect=("queued", "waiting_gpu"))
        if not st:
            return
        emit(job_id, st["rev"], "planning")
        log = RUNNER["fn"](jd, "plan")
        with LOCK:
            st = load(job_id)
            if st["state"] != "planning":       # cancelled meanwhile
                return
            if not log.get("ok"):
                set_state(st, "failed", step="plan", errors=first_errors(log))
                emit(job_id, st["rev"], "failed", step="plan", errors=first_errors(log))
                return
            st["rev"] += 1
            set_state(st, "review", plan_sec=log.get("total_sec"))
            emit(job_id, st["rev"], "review", text=screen.review_text(jd, job_id, st["rev"]))
            emit(job_id, st["rev"], "review_file")
    elif action.startswith("visuals:"):
        mode = action.split(":", 1)[1]
        st = load(job_id)
        if st["state"] != "visuals":
            return
        emit(job_id, st["rev"], "visuals", mode=mode)
        res = RUNNER["visuals"](jd, mode)
        with LOCK:
            st = load(job_id)
            if st["state"] != "visuals":         # cancelled meanwhile
                return
            ok_modes = ("bespoke", "mixed", "library")
            sheets = sorted((jd / "bespoke-check").glob("contact-*.jpg")) if res.get("mode") in ok_modes else []
            if not res.get("ok") or res.get("mode") not in ok_modes or not sheets:
                # bespoke not possible / failed, or the library the owner asked failed: NO sheet on its own, NO
                # automatic engine change: the reel waits, the owner gets the reason and chooses
                reason = res.get("reason") or ("library" if mode == "library" else "checks")
                reasons = fallback_reasons(res) if reason != "daily_limit" else []
                if not res.get("mode"):
                    reasons = [str(x) for x in (res.get("errors") or ["no contact sheet"])]
                st["rev"] += 1
                set_state(st, "blocked", blocked_reason=reason)
                emit(job_id, st["rev"], "blocked", reason=reason, limit=res.get("limit"), reasons=reasons)
                return
            st["rev"] += 1
            set_state(st, "sheet", visuals=res["mode"], visuals_info={k: res.get(k) for k in ("mode", "model", "fallbacks", "wall_s", "cost_usd", "rounds")})
            for i, _ in enumerate(sheets):
                emit(job_id, st["rev"], "sheet_image", n=i + 1, of=len(sheets))
            emit(job_id, st["rev"], "sheet", mode=res["mode"], model=res.get("model"), scenes=res.get("scenes") or [],
                 library_scenes=res.get("library_scenes") or [], reasons=fallback_reasons(res) if res["mode"] != "bespoke" else [])
    elif action == "render":
        st = transition(job_id, "rendering", expect=("approved",))
        if not st:
            return                               # cancelled, or a duplicate queue entry: render only once
        emit(job_id, st["rev"], "rendering")
        log = RUNNER["bespoke_render"](jd) if st.get("engine") == "bespoke" else RUNNER["fn"](jd, "render")
        with LOCK:
            st = load(job_id)
            if st["state"] != "rendering":
                return
            if not log.get("ok"):
                set_state(st, "failed", step="render", errors=first_errors(log))
                emit(job_id, st["rev"], "failed", step="render", errors=first_errors(log))
                return
            set_state(st, "done", output=log.get("output"), render_sec=log.get("total_sec"))
            emit(job_id, st["rev"], "done", mb=(log.get("output") or {}).get("mb"), duration=(log.get("output") or {}).get("duration"),
                 video=f"/jobs/{job_id}/reel.mp4", fallbacks=log.get("fallbacks", [])[:5],
                 visuals=st.get("visuals") if st.get("engine") == "bespoke" else st.get("visuals"))
        publish_kit(job_id, st["rev"])
    elif action == "cover":
        st = load(job_id)
        if st["state"] != "done":
            return
        try:
            send_cover(job_id, st["rev"])
        except Exception as e:
            emit(job_id, st["rev"], "info", text=f"⚠️ cover ma tsawbatch: {e}"[:300])


QV: "queue.Queue[tuple[str, str]]" = queue.Queue()  # visuals: own queue, plan/render of other reels never wait


def worker(q=None):
    q = q or Q
    while True:
        job_id, action = q.get()
        try:
            work_once(job_id, action)
        except Exception as e:  # never die silently: the owner gets the error
            try:
                st = load(job_id)
                set_state(st, "failed", step=action, errors=[f"service: {e}"[:400]])
                emit(job_id, st["rev"], "failed", step=action, errors=[f"service: {e}"[:400]])
            except Exception:
                pass
        finally:
            q.task_done()


def recover():
    """after a restart: interrupted work is reported, waiting work is queued again"""
    for p in sorted(JOBS.glob("*/state.json")):
        with LOCK:
            st = json.loads(p.read_text())
        if st["state"] in ("planning", "rendering", "waiting_gpu", "visuals"):
            set_state(st, "failed", step=st["state"], errors=["service restarted during this step: press Retry"])
            emit(st["id"], st["rev"], "failed", step=st["state"], errors=["service restarted during this step: press Retry"])
        elif st["state"] == "queued":
            Q.put((st["id"], "plan"))
        elif st["state"] == "approved":
            Q.put((st["id"], "render"))


def start():
    JOBS.mkdir(exist_ok=True)
    SCRIPTS.mkdir(exist_ok=True)
    recover()
    if os.environ.get("RENDER_NO_WORKER") != "1":
        threading.Thread(target=worker, daemon=True).start()
        threading.Thread(target=worker, args=(QV,), daemon=True).start()


# ---------------------------------------------------------------- API
@app.get("/health")
def health():
    return {"ok": True, "engine": ENGINE, "queue": Q.qsize(), "visuals_queue": QV.qsize(), "gpu_models": gpu_busy()}


def parse_extra(extra):
    """writer data that travels with the script (v6): cover_title, sources, numbers. Bad / missing -> {} (never an error)"""
    try:
        x = json.loads(extra) if extra and len(extra) < 20000 else {}
    except ValueError:
        return {}
    if not isinstance(x, dict):
        return {}
    srcs = [{k: str(s.get(k, ""))[:300] for k in ("id", "publisher", "kind", "url")} for s in (x.get("sources") or []) if isinstance(s, dict)][:8]
    nums = [{k: str(n.get(k, ""))[:80] for k in ("digits", "spoken")} for n in (x.get("numbers") or []) if isinstance(n, dict)][:20]
    return {"cover_title": str(x.get("cover_title") or "")[:120], "sources": srcs, "numbers": nums}


@app.post("/scripts")
async def scripts(chat_id: str = Form(...), audio_message_id: str = Form(...), script: str = Form(...),
                  title: str = Form(""), url: str = Form(""), extra: str = Form(""), audio: UploadFile = File(...)):
    """n8n, right after sending a voice: the exact TTS text + the audio, keyed by the audio message"""
    job_id = f"{chat_id}-{audio_message_id}"
    jdir(job_id)
    if OWNER and str(chat_id) != OWNER:
        raise HTTPException(403, "not the owner chat")
    data = await audio.read()
    if not data or len(data) > MAX_AUDIO:
        raise HTTPException(413, "audio missing or > 25 MB")
    text = script.replace("<short pause>", "").strip()
    if not text:
        raise HTTPException(422, "empty script")
    d = SCRIPTS / job_id
    d.mkdir(parents=True, exist_ok=True)
    (d / "audio.in").write_bytes(data)
    write_atomic(d / "script.txt", text + "\n")
    write_atomic(d / "meta.json", json.dumps({"title": title, "url": url, "chat_id": chat_id, "audio_message_id": audio_message_id}, ensure_ascii=False))
    write_atomic(d / "cover.json", json.dumps(parse_extra(extra), ensure_ascii=False))
    return {"stored": job_id}


@app.post("/jobs")
async def create_job(request: Request):
    b = await json_body(request)
    job_id = f"{b.get('chat_id')}-{b.get('audio_message_id')}"
    jd = jdir(job_id)
    if OWNER and str(b.get("chat_id")) != OWNER:
        raise HTTPException(403, "not the owner chat")
    with LOCK:
        if (jd / "state.json").exists():  # same click again: never a second run
            st = load(job_id)
            emit(job_id, st["rev"], "info", text=f"had reel deja: {st['state']}")
            return {"job": job_id, "state": st["state"], "rev": st["rev"], "new": False}
        src = SCRIPTS / job_id
        if not (src / "script.txt").exists():
            raise HTTPException(404, "no script stored for this voice (voices sent before the Reel button cannot be used)")
        jd.mkdir(parents=True, exist_ok=True)
        shutil.copy(src / "script.txt", jd / "script.txt")
        if (src / "cover.json").exists():
            shutil.copy(src / "cover.json", jd / "cover.json")
        r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src / "audio.in"), "-ac", "1", "-ar", "24000", str(jd / "voice.wav")], capture_output=True, text=True)
        if r.returncode != 0:
            shutil.rmtree(jd)
            raise HTTPException(422, f"audio not readable: {r.stderr[-300:]}")
        st = {"id": job_id, "chat_id": str(b.get("chat_id")), "audio_message_id": str(b.get("audio_message_id")), "rev": 0, "created": round(time.time(), 1)}
        set_state(st, "queued")
        Q.put((job_id, "plan"))
        emit(job_id, 0, "queued", position=queue_position(job_id))
    return {"job": job_id, "state": "queued", "rev": 0, "new": True}


@app.get("/jobs")
def list_jobs(limit: int = 10):
    with LOCK:
        sts = [json.loads(p.read_text()) for p in JOBS.glob("*/state.json")]
    sts.sort(key=lambda s: -s.get("updated", 0))
    return {"jobs": [{k: s.get(k) for k in ("id", "state", "rev", "step", "updated")} for s in sts[:limit]]}


@app.get("/jobs/{job_id}")
def get_job(job_id: str):
    st = load(job_id)
    st["queue_position"] = queue_position(job_id)
    return st


@app.get("/jobs/{job_id}/screen")
def get_screen(job_id: str):
    load(job_id)
    p = jdir(job_id) / "screen.txt"
    if not p.exists():
        raise HTTPException(404, "no screen.txt yet")
    return PlainTextResponse(p.read_text(), headers={"Content-Disposition": f'attachment; filename="screen-{job_id}.txt"'})


@app.post("/jobs/{job_id}/edits")
async def edits(job_id: str, request: Request):
    b = await json_body(request)
    with LOCK:
        st = load(job_id)
        check_rev(st, b.get("rev", -1), ["review"])
        applied, errors = screen.apply_edits(jdir(job_id), b.get("text", ""))
        if errors:
            emit(job_id, st["rev"], "edit_error", errors=errors)
            return JSONResponse({"applied": [], "errors": errors}, status_code=422)
        st["rev"] += 1
        set_state(st, "review")
        emit(job_id, st["rev"], "review", text=screen.review_text(jdir(job_id), job_id, st["rev"]), applied=applied)
        emit(job_id, st["rev"], "review_file")
    return {"applied": applied, "rev": st["rev"]}


@app.post("/jobs/{job_id}/approve")
async def approve(job_id: str, request: Request):
    b = await json_body(request)
    with LOCK:
        st = load(job_id)
        check_rev(st, b.get("rev", -1), ["review"])
        screen.set_status(jdir(job_id), "approved")  # the owner pressed ✅ on this rev
        engine = "bespoke" if ENGINE == "bespoke" and b.get("engine") != "classic" else "classic"
        if engine == "bespoke":
            (jdir(job_id) / "owner-note.txt").unlink(missing_ok=True)
            set_state(st, "visuals", engine="bespoke", visuals_mode="bespoke")
            QV.put((job_id, "visuals:bespoke"))
            emit(job_id, st["rev"], "approved", engine="bespoke")
            return {"job": job_id, "state": "visuals", "rev": st["rev"]}
        set_state(st, "approved", engine="classic", visuals=None)
        Q.put((job_id, "render"))
        emit(job_id, st["rev"], "approved", position=queue_position(job_id))
    return {"job": job_id, "state": "approved", "rev": st["rev"]}


@app.post("/jobs/{job_id}/visuals/{what}")
async def visuals(job_id: str, what: str, request: Request):
    """buttons under the contact sheet: render it, redo it (optional owner note = a reply), or use library mode"""
    b = await json_body(request)
    if what not in ("render", "redo", "library", "bespoke", "classic"):
        raise HTTPException(404, "unknown visuals action")
    with LOCK:
        st = load(job_id)
        check_rev(st, b.get("rev", -1), ["sheet"] if what == "render" else ["sheet", "blocked"])
        if what == "classic":  # the old engine, on the owner's choice
            set_state(st, "approved", engine="classic", visuals=None)
            Q.put((job_id, "render"))
            emit(job_id, st["rev"], "approved", position=queue_position(job_id))
            return {"job": job_id, "state": "approved", "rev": st["rev"]}
        if what == "render":
            set_state(st, "approved", engine="bespoke")
            Q.put((job_id, "render"))
            emit(job_id, st["rev"], "approved", position=queue_position(job_id))
            return {"job": job_id, "state": "approved", "rev": st["rev"]}
        note = str(b.get("note") or "").strip()[:800]
        p = jdir(job_id) / "owner-note.txt"
        if what in ("redo", "bespoke") and note:
            write_atomic(p, note + "\n")
        else:
            p.unlink(missing_ok=True)
        mode = "library" if what == "library" else "bespoke"
        set_state(st, "visuals", visuals_mode=mode)
        QV.put((job_id, f"visuals:{mode}"))
    return {"job": job_id, "state": "visuals", "rev": st["rev"]}


@app.get("/jobs/{job_id}/sheet/{n}")
def sheet(job_id: str, n: int):
    st = load(job_id)
    p = jdir(job_id) / "bespoke-check" / f"contact-{int(n):02d}.jpg"
    if st["state"] not in ("sheet", "approved", "rendering", "done") or not p.exists():
        raise HTTPException(404, "no contact sheet")
    return FileResponse(p, media_type="image/jpeg", filename=f"sheet-{job_id}-{n}.jpg")


@app.post("/jobs/{job_id}/cancel")
async def cancel(job_id: str, request: Request):
    b = await json_body(request)
    with LOCK:
        st = load(job_id)
        check_rev(st, b.get("rev", -1), ["queued", "review", "approved", "failed", "waiting_gpu", "visuals", "sheet", "blocked"])
        set_state(st, "cancelled")
        emit(job_id, st["rev"], "cancelled")
    return {"job": job_id, "state": "cancelled"}


@app.post("/jobs/{job_id}/redo")
async def redo(job_id: str, request: Request):
    """after the MP4: back to review with the SAME text (owner choice), new rev"""
    b = await json_body(request)
    with LOCK:
        st = load(job_id)
        check_rev(st, b.get("rev", -1), ["done"])
        screen.set_status(jdir(job_id), "draft")
        st["rev"] += 1
        set_state(st, "review")
        emit(job_id, st["rev"], "review", text=screen.review_text(jdir(job_id), job_id, st["rev"]))
        emit(job_id, st["rev"], "review_file")
    return {"job": job_id, "state": "review", "rev": st["rev"]}


@app.post("/jobs/{job_id}/retry")
async def retry(job_id: str, request: Request):
    b = await json_body(request)
    with LOCK:
        st = load(job_id)
        check_rev(st, b.get("rev", -1), ["failed"])
        step = st.get("step")
        if step in ("visuals",) or str(step).startswith("visuals:"):
            mode = st.get("visuals_mode") or "bespoke"
            set_state(st, "visuals")
            QV.put((job_id, f"visuals:{mode}"))
            emit(job_id, st["rev"], "queued", retry="visuals")
            return {"job": job_id, "state": "visuals", "rev": st["rev"]}
        stage = "render" if step == "render" or step == "rendering" else "plan"
        set_state(st, "approved" if stage == "render" else "queued")
        Q.put((job_id, stage))
        emit(job_id, st["rev"], "queued", position=queue_position(job_id), retry=stage)
    return {"job": job_id, "state": st["state"], "rev": st["rev"]}


# ---------------------------------------------------------------- Claude fallback writer (script source v6)
def _claude_write(req):
    import writer  # lazy: the service starts without it
    return writer.write(req)


WRITER = {"fn": _claude_write}


@app.post("/writer/claude")
def writer_claude(b: dict):
    """n8n, only after the Gemini API failed: the same prompt + JSON schema, written by claude -p in the sandbox (no tool).
    Sync endpoint (thread pool), own lock in writer.py: never waits for, nor blocks, the render worker."""
    if not isinstance(b, dict):
        raise HTTPException(400, "body must be a JSON object")
    req = {k: b.get(k) for k in ("story_key", "attempt", "system", "user", "schema")}
    if not isinstance(req["story_key"], str) or not req["story_key"] or len(req["story_key"]) > 300:
        raise HTTPException(400, "story_key missing")
    if not all(isinstance(req[k], str) and 0 < len(req[k]) <= 80000 for k in ("system", "user")) or not isinstance(req["schema"], dict):
        raise HTTPException(400, "system, user (text) and schema (object) are required")
    r = WRITER["fn"](req)
    if r.get("ok"):
        return {"writer": "claude", **r}
    code = 429 if r.get("reason") in ("daily_limit", "story_limit", "limit") else 502
    return JSONResponse({"writer": "claude", **r}, status_code=code)


@app.get("/jobs/{job_id}/cover.png")
def cover_png(job_id: str):
    load(job_id)
    p = jdir(job_id) / "cover.png"
    if not p.exists():
        raise HTTPException(404, "no cover yet")
    return FileResponse(p, media_type="image/png", filename=f"3lach-cover-{job_id}.png")


@app.post("/jobs/{job_id}/cover")
async def new_cover(job_id: str, request: Request):
    """owner reply to the cover: a new title -> checked like the writer's -> new cover (same visual rules)"""
    b = await json_body(request)
    title = screen._n(str(b.get("title", "")))[:200]
    with LOCK:
        st = load(job_id)
        check_rev(st, b.get("rev", -1), ["done"])
        errs = screen.cover_problems(jdir(job_id), title) if title else ["3onwan khawi"]
        if errs:
            emit(job_id, st["rev"], "cover_error", errors=errs)
            return JSONResponse({"errors": errs}, status_code=422)
        screen.set_cover(jdir(job_id), title)
        Q.put((job_id, "cover"))
        emit(job_id, st["rev"], "info", text=f"🖼️ kansawb cover jdid: {title}")
    return {"title": title, "queued": True}


@app.get("/jobs/{job_id}/reel.mp4")
def reel(job_id: str):
    st = load(job_id)
    p = jdir(job_id) / "reel.mp4"
    if st["state"] != "done" or not p.exists():
        raise HTTPException(404, "no reel yet")
    return FileResponse(p, media_type="video/mp4", filename=f"3lach-reel-{job_id}-r{st['rev']}.mp4")

"""Live test of the INSTALLED service (systemd) with the sample voice, before the n8n switch.
Plays n8n's role: stores the script, creates a job, consumes /events one by one with ack, edits, approves,
downloads the MP4. Prints PASS/FAIL per step. Nothing is sent to Telegram.

  renderer/.venv/bin/python renderer/live_sample_test.py
"""
import json, pathlib, sys, time

import httpx

ROOT = pathlib.Path(__file__).resolve().parents[1]
B, H = "http://127.0.0.1:8787", {"X-3lach": "reel"}
CHAT, AUDIO = 7994050999, 9000000 + int(time.time()) % 900000   # fake audio id, far from real message ids
JOB = f"{CHAT}-{AUDIO}"
c = httpx.Client(base_url=B, timeout=30)
ok_all = True


def check(name, cond, info=""):
    global ok_all
    ok_all &= bool(cond)
    print(f"{'PASS' if cond else 'FAIL'}  {name}  {info}", flush=True)
    return cond


def next_event(types, timeout):
    t0 = time.time()
    while time.time() - t0 < timeout:
        ev = c.get("/events", headers=H).json().get("event")
        if ev:
            c.post("/events/ack", headers=H, json={"seq": ev["seq"]})
            print(f"      event {ev['seq']} {ev['type']} rev {ev['rev']}", flush=True)
            if ev["type"] in types:
                return ev
            if ev["type"] == "failed":
                return ev
        else:
            time.sleep(2)
    return None


try:
    check("service is up (health with header)", c.get("/health", headers=H).status_code == 200, c.get("/health", headers=H).text)
except httpx.ConnectError:
    check("service is up", False, "nothing on 127.0.0.1:8787: systemctl --user status 3lach-renderer")
    sys.exit(1)
check("refused without X-3lach header", c.get("/health").status_code == 403)
check("refused with a foreign Host", c.get("/health", headers={**H, "Host": "evil.example"}).status_code == 403)

# drain old events first (left from earlier tests), so we only look at this job
for _ in range(500):
    ev = c.get("/events", headers=H).json().get("event")
    if not ev:
        break
    c.post("/events/ack", headers=H, json={"seq": ev["seq"]})

r = c.post("/scripts", headers=H, data={"chat_id": str(CHAT), "audio_message_id": str(AUDIO), "script": (ROOT / "jobs/sample/script.txt").read_text() + " <short pause>"},
           files={"audio": ("voice.wav", (ROOT / "jobs/sample/voice.wav").read_bytes(), "audio/wav")})
check("POST /scripts (script + audio)", r.status_code == 200, r.text)
r1 = c.post("/jobs", headers=H, json={"chat_id": CHAT, "audio_message_id": AUDIO}).json()
r2 = c.post("/jobs", headers=H, json={"chat_id": CHAT, "audio_message_id": AUDIO}).json()
check("POST /jobs twice -> one job", r1.get("new") is True and r2.get("new") is False, f"{JOB}")

t0 = time.time()
ev = next_event({"review"}, 300)
check("plan done (whisper + gemma on the GPU, from systemd)", ev and ev["type"] == "review", f"{time.time() - t0:.0f} s" + ("" if not ev or ev["type"] == "review" else f" {ev.get('errors')}"))
if not ev or ev["type"] != "review":
    sys.exit(1)
rev = ev["rev"]
check("review text inside Telegram limits", len(ev["telegram"]["text"].encode("utf-16-le")) // 2 <= 4000)
doc = next_event({"review_file"}, 30)
check("screen.txt as its own event (document)", doc and doc["telegram"]["method"] == "sendDocument")

line = next(l for l in ev["text"].splitlines() if l[:2].isdigit() and " headline: " in l and not l.endswith("headline: -"))
r = c.post(f"/jobs/{JOB}/edits", headers=H, json={"rev": rev, "text": f"{line.split()[0]} headline: pCloud Pass: test systemd"})
check("owner edit accepted -> new rev", r.status_code == 200 and r.json()["rev"] == rev + 1, r.text[:200])
next_event({"review_file"}, 30)
check("approve of the old rev refused", c.post(f"/jobs/{JOB}/approve", headers=H, json={"rev": rev}).status_code == 409)
check("approve current rev", c.post(f"/jobs/{JOB}/approve", headers=H, json={"rev": rev + 1}).status_code == 200)

t0 = time.time()
ev = next_event({"done"}, 600)
check("render done (Remotion + ffmpeg from systemd PATH)", ev and ev["type"] == "done", f"{time.time() - t0:.0f} s" + ("" if not ev or ev["type"] == "done" else f" {ev.get('errors')}"))
if ev and ev["type"] == "done":
    v = c.get(ev["video"], headers=H)
    out = (ROOT / "jobs" / JOB) if (ROOT / "jobs" / JOB).exists() else pathlib.Path.cwd()
    out = out / f"downloaded-{JOB}.mp4"
    out.write_bytes(v.content)
    check("MP4 downloaded, < 49 MB", v.status_code == 200 and 0 < len(v.content) < 49e6, f"{len(v.content) / 1e6:.1f} MB -> {out}")
    check("video caption inside Telegram limits", len(ev["telegram"]["caption"].encode("utf-16-le")) // 2 <= 1000)

print("\nRESULT:", "ALL PASS" if ok_all else "SOME FAILED", f"| job folder: jobs/{JOB}")
print(f"cleanup (optional): rm -r jobs/{JOB} jobs/_scripts/{JOB}")
sys.exit(0 if ok_all else 1)

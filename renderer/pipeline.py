"""One reel, fully local, in two stages with the owner's review in between.

  python pipeline.py jobs/<id> --stage plan     asr -> align -> plan -> jobs/<id>/screen.txt (status: draft). STOPS.
  (owner reviews / edits screen.txt and sets "status: approved")
  python pipeline.py jobs/<id> --stage render   screen.txt -> validate -> negation guard -> layout check
                                                -> render -> mix -> size check
GPU steps run one after another, each in its own process / with keep_alive 0, so VRAM is freed.
Every step's time and every error/fallback goes to jobs/<id>/log-<stage>.json.
"""
import argparse, json, pathlib, subprocess, sys, time

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
PY = str(HERE / ".venv/bin/python")
REMOTION = ROOT / "remotion"
MAX_MB = 49

sys.path.insert(0, str(HERE))
import align as align_mod  # noqa: E402
import build_plan  # noqa: E402
import mix as mix_mod  # noqa: E402
import planner  # noqa: E402
import screen  # noqa: E402


def run(cmd, **kw):
    r = subprocess.run(cmd, capture_output=True, text=True, **kw)
    if r.returncode != 0:
        raise RuntimeError(f"{cmd[0]} {' '.join(map(str, cmd[1:3]))} failed:\n{(r.stderr or r.stdout)[-1500:]}")
    return r.stdout


def scene_windows(plan):
    starts = mix_mod.scene_starts(plan)
    return [(s, starts[k + 1] if k + 1 < len(starts) else plan["duration"]) for k, s in enumerate(starts)]


def stage_plan(job, log):
    t = time.time()
    run([PY, str(HERE / "asr.py"), str(job / "voice.wav"), str(job / "asr.json")])
    log["steps"]["asr"] = round(time.time() - t, 1)

    t = time.time()
    words = align_mod.run(str(job / "script.txt"), str(job / "asr.json"), str(job / "voice.wav"))
    (job / "words.json").write_text(json.dumps(words, ensure_ascii=False, indent=1))
    log["align"] = {k: words[k] for k in ("method", "coverage", "words", "interpolated", "duration")}
    log["steps"]["align"] = round(time.time() - t, 1)

    t = time.time()
    gen, info = planner.plan(str(job / "words.json"))
    (job / "screen.generated.json").write_text(json.dumps(gen, ensure_ascii=False, indent=1))
    screen.write(job)
    log["plan"] = info
    log["steps"]["plan"] = round(time.time() - t, 1)
    log["ok"] = True
    log["next"] = f"review {job / 'screen.txt'}, set 'status: approved', then run --stage render"


def to_caption_only(sc):
    return {**sc, "type": "CaptionOnly", "props": {}, "owner_fields": [], "repaired": True}


def stage_render(job, log):
    words = json.loads((job / "words.json").read_text())
    t = time.time()
    scenes, report = screen.read(job, words["lines"])  # raises if screen.txt is not approved
    log["screen"] = report
    (job / "scenes.json").write_text(json.dumps(scenes, ensure_ascii=False, indent=1))
    plan, problems, _ = build_plan.build(str(job / "words.json"), str(job / "scenes.json"))
    if problems:  # generated text must come from the script: never render text from nowhere
        raise RuntimeError(f"text not from the script and not written by the owner: {problems}")
    drops = planner.negation_drops(plan["scenes"], plan["lines"])
    if drops:
        raise RuntimeError(f"negation guard: {drops}")
    (job / "plan.json").write_text(json.dumps(plan, ensure_ascii=False, indent=1))
    log["steps"]["validate"] = round(time.time() - t, 1)

    # bidi regression test (fast) before spending minutes on a render
    t = time.time()
    run(["node", "scripts/test-bidi.mjs", str(job / "bidi-test.png")], cwd=REMOTION)
    log["steps"]["bidi_test"] = round(time.time() - t, 1)

    t = time.time()
    for rnd in range(3):
        subprocess.run(["node", "scripts/check-layout.mjs", str(job / "plan.json"), str(job / "check")], cwd=REMOTION, capture_output=True, text=True)
        rep = json.loads((job / "check" / "report.json").read_text())
        failed = [r for r in rep if r["issues"]]
        log["check"] = {"round": rnd, "stills": len(rep), "failed": len(failed), "issues": [f"{r['t']:.2f}s: {i}" for r in failed for i in r["issues"]]}
        if not failed or rnd == 2:
            break
        wins = scene_windows(plan)
        for k in sorted({k for r in failed for k, (a, b) in enumerate(wins) if a <= r["t"] < b}):
            sc = plan["scenes"][k]
            if sc["type"] in ("EndCard", "CaptionOnly"):
                continue
            msg = f"check round {rnd}: scene {k} {sc['type']} does not fit -> no headline (visual + big captions)"
            if sc.get("owner_fields"):
                msg += f"  !! your text in {sc['owner_fields']} did not fit: shorten it in screen.txt"
                log["errors"].append(msg)
            log["fallbacks"].append(msg)
            plan["scenes"][k] = to_caption_only(sc)
        (job / "plan.json").write_text(json.dumps(plan, ensure_ascii=False, indent=1))
    log["steps"]["check"] = round(time.time() - t, 1)
    if log["check"]["failed"]:
        raise RuntimeError(f"layout check still failing: {log['check']['issues'][:5]}")

    t = time.time()
    run(["node", "scripts/render-reel.mjs", str(job / "plan.json"), str(job / "video.mp4")], cwd=REMOTION)
    log["steps"]["render"] = round(time.time() - t, 1)

    t = time.time()
    mix_mod.mix(str(job / "plan.json"), str(job / "voice.wav"), str(job / "video.mp4"), str(job / "reel.mp4"))
    mb = (job / "reel.mp4").stat().st_size / 1e6
    if mb > MAX_MB:
        run(["ffmpeg", "-v", "error", "-y", "-i", str(job / "reel.mp4"), "-c:v", "libx264", "-crf", "28", "-preset", "slow", "-c:a", "copy", str(job / "reel.small.mp4")])
        (job / "reel.small.mp4").replace(job / "reel.mp4")
        mb = (job / "reel.mp4").stat().st_size / 1e6
    log["output"] = {"mb": round(mb, 1), "duration": plan["duration"]}
    log["steps"]["mix"] = round(time.time() - t, 1)
    log["ok"] = True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("job")
    ap.add_argument("--stage", choices=["plan", "render"], required=True)
    a = ap.parse_args()
    job = pathlib.Path(a.job).resolve()
    log = {"job": job.name, "stage": a.stage, "steps": {}, "errors": [], "fallbacks": [], "ok": False}
    try:
        (stage_plan if a.stage == "plan" else stage_render)(job, log)
    except Exception as e:  # every failure is reported, never silent
        log["errors"].append(f"FATAL: {e}")
    log["total_sec"] = round(sum(log["steps"].values()), 1)
    (job / f"log-{a.stage}.json").write_text(json.dumps(log, ensure_ascii=False, indent=1))
    print(json.dumps(log, ensure_ascii=False, indent=1))
    return 0 if log["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())

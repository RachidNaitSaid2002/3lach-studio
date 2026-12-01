"""Library mode on EVERY job that has approved inputs (scratch copies, jobs/ untouched). Slow: one offline check per job.
Usage: python3 tests/library_all_jobs.py [out_dir]   -> prints one line per job, exit 1 if any fails"""
import json, pathlib, shutil, sys, tempfile, time
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import bespoke  # noqa: E402

out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(tempfile.mkdtemp(prefix="lib-all-"))
res, bad = {}, 0
for j in sorted(bespoke.JOBS.iterdir()):
    need = ["words.json", "screen.generated.json", "screen.txt", "script.txt"]
    if not j.is_dir() or j.name.startswith(("_", "selftest")) or not all((j / f).exists() for f in need):
        continue
    if "status: approved" not in (j / "screen.txt").read_text():
        continue
    d = out / j.name
    shutil.rmtree(d, ignore_errors=True)
    d.mkdir(parents=True)
    for f in need:
        shutil.copy(j / f, d / f)
    t = time.time()
    try:
        bespoke.build_brief(d)
        bespoke.write_library(d)
        c = bespoke.check(d)
        ok = bool(c["report"] and c["report"].get("ok"))
        L = (c["report"] or {}).get("layout", {})
        res[j.name] = {"ok": ok, "s": round(time.time() - t), "failed": L.get("failed"), "stills": L.get("stills"),
                       "errors": bespoke.scene_errors(c["report"], json.loads((d / "brief.json").read_text())) if c["report"] and not ok else ({} if ok else {"?": [c["tail"][-300:]]})}
    except Exception as e:
        res[j.name] = {"ok": False, "errors": {"?": [str(e)[:300]]}}
    bad += not res[j.name]["ok"]
    print(j.name, json.dumps(res[j.name], ensure_ascii=False), flush=True)
(out / "summary.json").write_text(json.dumps(res, ensure_ascii=False, indent=1))
print(f"{len(res) - bad}/{len(res)} jobs OK -> {out}")
sys.exit(1 if bad else 0)

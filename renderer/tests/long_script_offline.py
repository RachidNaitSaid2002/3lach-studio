"""Step 7 (v6 writer): a long script WITH full harakat and numbers in letters goes through the text side of the pipeline
without TTS: synthetic timings (2.8 words/s, like Puck) -> words.json -> planner -> screen.txt -> brief -> library
check (captions + probe in the offline sandbox). Usage: python3 tests/long_script_offline.py <tts.txt> <out_dir>"""
import json, pathlib, re, sys
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import align, planner, screen, bespoke  # noqa: E402

tts, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
text = tts.read_text().split("\n\nTEXT:\n", 1)[-1].strip()
out.mkdir(parents=True, exist_ok=True)
(out / "script.txt").write_text(text + "\n")
lines = align.read_script(str(out / "script.txt"))
t, WPS = 0.3, 2.8
for l in lines:
    l["s"] = round(t, 3)
    for w in l["words"]:
        d = max(0.18, len(w["n"]) / 14 / WPS * 4)
        w.update(s=round(t, 3), e=round(t + d, 3), src="synthetic")
        t += d
    l["e"] = round(t, 3)
    t += 0.35
words = {"duration": round(t + 0.6, 2), "method": "synthetic", "coverage": 1.0, "interpolated": 0, "words": sum(len(l["words"]) for l in lines), "lines": lines}
(out / "words.json").write_text(json.dumps(words, ensure_ascii=False, indent=1))
gen, info = planner.plan(str(out / "words.json"))
(out / "screen.generated.json").write_text(json.dumps(gen, ensure_ascii=False, indent=1))
screen.write(out)
s = (out / "screen.txt").read_text()
(out / "screen.txt").write_text(re.sub(r"^status: \w+", "status: approved", s, flags=re.M))
b = bespoke.build_brief(out)
H = re.compile(r"[ً-ْٰ]")
cap_words = [w["w"] for l in lines for w in l["words"]]
res = {"duration_s": words["duration"], "words": words["words"], "scenes": len(gen["scenes"]), "segments": len(b["segments"]), "texts": len(b["texts"]),
       "harakat_in_captions": sum(bool(H.search(w)) for w in cap_words), "harakat_in_screen": bool(H.search((out / "screen.txt").read_text())),
       "harakat_in_brief_texts": sum(bool(H.search(v)) for v in b["texts"].values())}
bespoke.write_library(out)
c = bespoke.check(out)
res["library_check"] = c["tail"].strip().splitlines()[-1] if c["tail"] else c
print(json.dumps(res, ensure_ascii=False))
sys.exit(0 if c["report"] and c["report"].get("ok") else 1)

"""Merge aligned words + a scene plan into the Remotion plan, and validate on-screen text.
Rule: every on-screen word must come from the scene's own lines (punctuation / leading و/ل/ف ignored).
Keys listed in UI_KEYS are fixed interface labels (not news facts) and are reported, not rejected.
Usage: python build_plan.py words.json scenes.json plan.json"""
import json, re, sys

TEXT_KEYS = {"kicker", "big", "sub", "label", "title", "text", "stamp", "reply", "small", "comment", "share", "line", "note", "number", "unit", "headline", "owner"}
GLOBAL_KEYS = {"app"}  # product/entity names: must appear somewhere in the script
UI_KEYS = {"blockedTag"}
REF_KEYS = {"at", "subAt", "shockAt", "commentAt", "shareAt", "stampAt", "replyAt", "start", "numberAt"}
PUNCT = "؟?!.,،…:;"
DIAC = re.compile(r"[ً-ْٰ]")


def norm(w):
    return DIAC.sub("", w).strip(PUNCT).replace("ـ", "")


def variants(w):
    n = norm(w)
    out = {n}
    for p in ("و", "ل", "ف"):
        if n.startswith(p) and len(n) > 2:
            out.add(n[1:])
    return out


def check_scene(sc, lines, problems, ui):
    allv = set()
    for l in lines:
        for w in l["words"]:
            allv |= variants(w["w"])
    vocab = set()
    for li in sc["lines"]:
        for w in lines[li]["words"]:
            vocab |= variants(w["w"])

    def walk(v, key=None):
        if isinstance(v, dict):
            for k, x in v.items():
                if k in REF_KEYS:
                    ref_ok(x, k)
                elif k in GLOBAL_KEYS:
                    for t in str(x).split():
                        if norm(t) not in allv:
                            problems.append(f"{sc['type']}.{k}: '{t}' not in script")
                elif k in UI_KEYS:
                    ui.append((sc["type"], k, x))
                else:
                    walk(x, k)
        elif isinstance(v, list):
            for x in v:
                walk(x, key)
        elif isinstance(v, str) and key in TEXT_KEYS:
            for t in v.split():
                if norm(t) and norm(t) not in vocab:
                    problems.append(f"{sc['type']}.{key}: '{t}' not in lines {sc['lines']}")

    def ref_ok(r, k):
        l = lines[r["line"]]
        if r.get("wi") is not None and r["wi"] >= len(l["words"]):
            problems.append(f"{sc['type']}.{k}: wi {r['wi']} out of line {r['line']}")
        if r.get("word") and not any(r["word"] in w["w"] for w in l["words"]):
            problems.append(f"{sc['type']}.{k}: word '{r['word']}' not in line {r['line']}")

    if sc["type"] == "EndCard":  # brand template: its tagline is fixed brand copy
        return
    owner = set(sc.get("owner_fields", []))  # text the owner wrote in screen.txt: allowed as written
    walk({k: v for k, v in sc["props"].items() if k not in owner})
    if sc.get("start"):
        ref_ok(sc["start"], "start")


def build(words_path, scenes_path):
    w = json.load(open(words_path))
    h = json.load(open(scenes_path))
    lines = [{"i": l["i"], "text": l["text"], "s": l["s"], "e": l["e"],
              "words": [{"w": x["w"], "s": x["s"], "e": x["e"]} for x in l["words"]]} for l in w["lines"]]
    problems, ui = [], []
    for sc in h["scenes"]:
        check_scene(sc, lines, problems, ui)
    plan = {"id": h.get("id", "job"), "fps": 30, "duration": round(w["duration"] + 1.0, 3), "lines": lines,
            "scenes": h["scenes"], "cues": h.get("cues", [])}
    return plan, problems, ui


if __name__ == "__main__":
    plan, problems, ui = build(sys.argv[1], sys.argv[2])
    for p in problems:
        print("TEXT:", p)
    for u in ui:
        print("UI label:", u)
    if problems:
        sys.exit(1)
    json.dump(plan, open(sys.argv[3], "w"), ensure_ascii=False, indent=1)
    print("plan ok:", len(plan["scenes"]), "scenes,", plan["duration"], "s")

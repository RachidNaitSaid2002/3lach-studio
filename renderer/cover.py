"""Cover (PNG 1080x1920) + Instagram caption for a finished reel. Local and deterministic: no Claude, no network.

cover : the title (3..6 Darija words, no harakat, given by the script writer as "cover_title", or by the owner) over a
        visual taken from one scene of THIS job (bespoke scene if there is one, else library), drawn without its texts.
        One design (logo, title with 60 px around it, visual card). The visual is the strongest scene; if the cover check
        fails with it (cut object, margins…), the library drawing of that scene is used instead.
caption: built ONLY from the approved script (sentences copied, harakat removed): hook, 2..3 lines, the question,
        "تابع @handle" (handle from brand/tokens.json), 5 hashtags (Latin names of the script + fixed brand tags).
Usage: python cover.py <job> ["<title>"]   (default title: the "cover:" line of screen.txt)
"""
import json, os, pathlib, re, shutil, subprocess, sys, tempfile

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
REMOTION = ROOT / "remotion"
sys.path.insert(0, str(HERE))
import bespoke  # noqa: E402
import sandbox  # noqa: E402

DIAC = re.compile(r"[ً-ْٰ]")
AR = re.compile(r"[؀-ۿ]")
NO_COVER = ("EndCard", "QuestionCard")
HEDGE = re.compile(r"يمكن|ممكن|احتمال|محتمل|كيقولو|كيقول|حسب|ربما|غالبا|كيشكو|كيتشك")
QUANT = re.compile(r"(^|\s)(بزاف|كلشي|كاملين|ديما)(\s|$)")
STOP = {"ديال", "ديالك", "ديالو", "ديالها", "ديالهم", "اللي", "هادشي", "هاد", "دابا", "ولكن", "باش", "على", "عند", "واش",
        "غادي", "كاين", "كاينة", "حتى", "بلي", "هي", "هو", "نتا", "ليك", "ليا", "فال", "الـ", "ما", "لا", "بلا"}
HANDLE_RE = re.compile(r"^@(?!.*\.\.)(?!.*\.$)[a-z0-9._]{1,30}$")
# a cover title is a clear statement, never an order to the viewer ("تمنع الـ AI…", "شوف…")
IMPERATIVE = {"شوف", "دير", "خلي", "منع", "امنع", "وقف", "طفي", "حيد", "بدل", "جرب", "كتب", "صيفط", "تابع", "رد", "سد", "حل",
              "استعمل", "نزل", "حمل", "فعل", "بلوكي", "سمع", "قرا", "عرف", "تعلم", "اعرف", "انتبه", "حضي", "متخليش", "ماتخليش",
              "تمنع", "توقف", "تطفي", "تحيد", "تبدل", "تخلي", "تستعمل", "تنزل", "تحمل", "تفعل", "تبلوكي", "تسد"}
TAGS_FIXED = ["#AI", "#الذكاء_الاصطناعي", "#الدارجة", "#المغرب", "#تكنولوجيا"]


def plain(s):
    return DIAC.sub("", s).replace("ـ", "ـ").strip()


def words(s):
    return [w for w in re.split(r"\s+", plain(s)) if w]


def norm(w):
    return re.sub(r"[؟?!.,،…:;\"'«»()]", "", plain(w)).lower()


def handle():
    h = json.loads((ROOT / "brand" / "tokens.json").read_text()).get("handle", "")
    if not HANDLE_RE.match(h):
        raise ValueError(f"handle in brand/tokens.json is not a valid Instagram username: {h!r}")
    return h


def script_text(job):
    return (pathlib.Path(job) / "script.txt").read_text()


# ------------------------------------------------------------------ title
def title_problems(title, script, numbers=()):
    """problems (Darija, like the writer checks) of a cover title against the approved script; [] = ok.
    numbers: [{"digits", "spoken"}] of the writer, so "80%" is allowed when the script says it in words."""
    p = []
    if DIAC.search(title):
        p.append("العنوان فيه حركات (خاصو بلا حركات)")
    ws = words(title)
    if not 3 <= len(ws) <= 6:
        p.append(f"العنوان خاصو 3 حتى 6 كلمات (فيه {len(ws)})")
    if not AR.search(title):
        p.append("العنوان خاصو يكون بالدارجة")
    if ws and norm(ws[0]) in IMPERATIVE:
        p.append(f"العنوان كيبان بحال أمر («{ws[0]} …»): كتب جملة واضحة، مثلا «تقدر تمنع …»")
    sc = " ".join(norm(w) for w in words(script))
    for d in re.findall(r"\d+(?:[.,]\d+)?", title):
        if d not in sc and not any(d in str(n.get("digits", "")) for n in numbers):
            p.append(f"الرقم {d} ما كاينش ف السكريبت")
    for w in ws:
        n = norm(w)
        n = n[1:] if len(n) > 1 and n[0] in "وفلب" and re.match(r"[a-z]", n[1:2]) else n
        if re.match(r"[a-z]", n) and n not in sc.split() and n not in sc:
            p.append(f"الاسم {w} ما كاينش ف السكريبت")
    for m in QUANT.finditer(plain(title)):
        if m.group(2) not in plain(script):
            p.append(f"\"{m.group(2)}\" ما كايناش ف السكريبت")
    # the script hedges a claim (يمكن / احتمال / كيقولو…): a title about that claim must keep the hedge
    if not HEDGE.search(plain(title)):
        tw = {norm(w) for w in ws if len(norm(w)) >= 3 and norm(w) not in STOP}
        for sent in re.split(r"[.؟!\n]", plain(script)):
            if HEDGE.search(sent):
                sw = {norm(w) for w in words(sent)}
                if len(tw & sw) >= 2:
                    p.append("السكريبت كيقول \"يمكن/احتمال\" ف هاد المعلومة: العنوان خاصو يقولها حتى هو")
                    break
    return p


# ------------------------------------------------------------------ scene choice (deterministic)
def _kinds(d):
    return {f.stem: "library" if re.search(r"\bLib(Scene|Steps|Hook|Statement|Question|Ambient)\b", f.read_text()) else "bespoke"
            for f in pathlib.Path(d).glob("S*.tsx")}


def _index(job, d):
    brief = json.loads((pathlib.Path(job) / "brief.json").read_text())
    imp, rows = ['import type React from "react";', 'import type { SceneProps } from "../types";'], []
    for g in brief["segments"]:
        if (d / f"{g['id']}.tsx").exists():
            imp.append(f'import {{ {g["id"]} }} from "./{g["id"]}";')
            rows.append(f'  {g["id"]},')
    (d / "scenes.tsx").write_text("\n".join(imp) + "\n\nexport const SCENES: Record<string, React.FC<SceneProps>> = {\n" + "\n".join(rows) + "\n};\n")


def library_dir(job):
    """library drawings of every segment, in job/cover-gen (the job's own bespoke folder is never touched)"""
    job = pathlib.Path(job)
    d = job / "cover-gen"
    bespoke.write_library(job, dest=d)
    _index(job, d)
    return d


def rank_scenes(brief, kinds, title):
    """best first: shares words with the title, bespoke before library, the hook a little; never Q card / end card"""
    tw = {norm(w) for w in words(title) if len(norm(w)) >= 2 and norm(w) not in STOP}
    out = []
    for k, g in enumerate(brief["segments"]):
        if g["type"] in NO_COVER or g["id"] not in kinds:
            continue
        sw = {norm(w) for w in words(g["said"])}
        score = 2 * min(2, len(tw & sw)) + (4 if kinds[g["id"]] == "bespoke" else 0) + (1 if g["type"] == "HookTitle" else 0)
        out.append((-score, k, g["id"]))
    return [sid for _, _, sid in sorted(out)]


def attempts(job, title):
    """[(scene folder, scene id, kind)] to try in order: the strongest bespoke scene, then library drawings"""
    job = pathlib.Path(job)
    if not (job / "brief.json").exists():          # classic reel: same brief as bespoke (approved screen.txt + words)
        bespoke.build_brief(job)
    brief = json.loads((job / "brief.json").read_text())
    out = []
    bd = job / "bespoke"
    if any(bd.glob("S*.tsx")):
        k = _kinds(bd)
        best = [s for s in rank_scenes(brief, k, title) if k[s] == "bespoke"][:1]
        if best:
            bespoke.write_scenes_index(job)
            out.append((bd, best[0], "bespoke"))
    ld = library_dir(job)
    lk = _kinds(ld)
    for s in rank_scenes(brief, lk, title)[:2]:
        out.append((ld, s, "library"))
    return brief, out


def _props(brief, title, scene):
    g = next(x for x in brief["segments"] if x["id"] == scene)
    dur = g["e"] - g["s"]
    hi = [w for w in words(title) if re.match(r"[A-Za-z0-9]", w)] or words(title)[-1:]
    return {"brief": brief, "title": plain(title), "scene": scene, "at": round(max(0.2, min(dur * 0.8, dur - 0.3)), 2), "hi": hi, "handle": handle()}


def _run(job, gen, props, out_png, timeout):
    tmp = pathlib.Path(tempfile.mkdtemp(prefix=".cover-", dir=out_png.parent))
    try:
        pf = tmp / "props.json"
        pf.write_text(json.dumps(props, ensure_ascii=False))
        argv = sandbox.offline(["node", "scripts/cover-render.mjs", str(pf), str(tmp / "cover.png")], rw=[tmp], ro=[job], cwd=str(REMOTION))
        i = argv.index("--")
        argv[i:i] = ["--ro-bind", str(gen), str(REMOTION / "src" / "bespoke" / "gen")]
        r = subprocess.run(argv, capture_output=True, text=True, timeout=timeout)
        if r.returncode != 0:
            raise RuntimeError("cover render failed: " + (r.stdout + r.stderr)[-800:])
        c = json.loads(r.stdout.strip().splitlines()[-1])["covers"][0]
        shutil.move(c["file"], out_png)
        return c["check"]
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def make(job, title, out_png=None, timeout=300):
    """render the cover; returns {ok, file, scene, kind, check, tried}. Never raises for a failed check: the last try is
    kept and its problems are returned (the owner sees them)."""
    job = pathlib.Path(job).resolve()
    out_png = pathlib.Path(out_png or job / "cover.png").resolve()
    out_png.parent.mkdir(parents=True, exist_ok=True)
    brief, tries = attempts(job, title)
    if not tries:
        raise RuntimeError("no scene can give a cover visual")
    tried, res = [], None
    for gen, scene, kind in tries:
        check = _run(job, gen, _props(brief, title, scene), out_png, timeout)
        res = {"ok": check.get("ok", False), "file": str(out_png), "scene": scene, "kind": kind, "check": check, "title": plain(title)}
        tried.append(f"{scene} {kind}: " + ("ok" if res["ok"] else "; ".join(check.get("issues", [])[:2])))
        if res["ok"]:
            break
    res["tried"] = tried
    return res


# ------------------------------------------------------------------ caption
def sentences(script):
    out = []
    for line in plain(script).splitlines():
        for s in re.findall(r"[^.؟!]+[.؟!]?", line):
            s = s.strip()
            if len(words(s)) >= 3:
                out.append(s)
    return out


def caption(job, style="list"):
    """{text, sources_note, problems}. Every sentence is copied from the approved script (harakat removed)."""
    sc = script_text(job)
    ss = sentences(sc)
    h = handle()
    end = [s for s in ss if re.search(r"تابع|كومنتير|صيفط|شارك", s)]
    q = next((s for s in ss if s.endswith("؟")), None)
    body = [s for s in ss[1:] if s not in end and s != q]
    hook = ss[0] if ss else ""
    # body: the concrete lines (a name or a number) of the news, never an example ("مثلا…"), script order kept;
    # if the script has a caveat (ولكن / يمكن / احتمال…) it is always kept: the caption never sounds surer than the reel
    ok = [s for s in body if len(s) <= 140 and not s.startswith("مثلا")]
    cav = next((s for s in ok if s.startswith("ولكن") or HEDGE.search(s)), None)
    main = [s for s in ok if s != cav]
    main = sorted(sorted(main, key=lambda s: (not re.search(r"[A-Za-z]{2,}|\d", s), body.index(s)))[: (2 if style == "list" else 1)], key=body.index)
    pick = main + ([cav] if cav else [])
    freq = {}
    for m in re.finditer(r"\b[A-Z][A-Za-z0-9]{1,}", sc):
        freq[m.group(0)] = freq.get(m.group(0), 0) + 1
    names = ["#" + n for n, _ in sorted(freq.items(), key=lambda x: (-x[1], sc.index(x[0]))) if n.upper() != "AI"][:2]
    tags = (names + [t for t in TAGS_FIXED if t.lower() not in {n.lower() for n in names}])[:5]
    follow = f"تابع {h}"
    if style == "list":
        parts = [hook, "", *[f"← {s}" for s in pick], "", f"👇 {q}" if q else "", "", follow, "", " ".join(tags)]
    else:
        parts = [hook, "", " ".join(pick), "", q or "", "", follow, "", " ".join(tags)]
    text = re.sub(r"\n{3,}", "\n\n", "\n".join(parts)).strip()
    # checks
    pr = []
    if DIAC.search(text):
        pr.append("harakat f caption")
    if len(re.findall(r"(^|\s)#\S+", text)) != 5:
        pr.append("hashtags machi 5")
    if len(text) > 2200:
        pr.append("caption > 2200")
    src = plain(sc)
    for s in [hook, *pick, q or ""]:
        if s and s not in src:
            pr.append(f"jomla machi mn script: {s[:40]}")
    return {"text": text, "problems": pr, "hook": hook, "lines": pick, "question": q, "tags": tags}


def u16(s):
    return sum(2 if ord(c) > 0xFFFF else 1 for c in s)


def pre_entities(text):
    """the whole text as ONE code block (Telegram 'pre' entity: one tap copies it). Entities, not parse_mode, so a
    workflow that does not pass them still shows clean plain text."""
    return [{"type": "pre", "offset": 0, "length": u16(text)}]


def telegram_caption_html(text):
    """the message body: one <pre> block (Telegram: one tap copies it)"""
    esc = text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    return f"<pre>{esc}</pre>"


if __name__ == "__main__":
    import screen
    job = pathlib.Path(sys.argv[1])
    title = sys.argv[2] if len(sys.argv) > 2 else screen.cover_title(job)
    pr = title_problems(title or "", script_text(job))
    if pr:
        print(json.dumps({"ok": False, "problems": pr}, ensure_ascii=False))
        sys.exit(1)
    print(json.dumps(make(job, title), ensure_ascii=False, indent=1))

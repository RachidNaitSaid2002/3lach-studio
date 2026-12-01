"""Map faster-whisper word timings onto the APPROVED script words.

The script is the source of truth for text; whisper only gives time.
Method: both sides -> normalized letter streams (Arabic folded, Latin roughly transliterated to Arabic
letters because whisper writes "pCloud" as "بي كلاود"), char-level diff, each script word takes the time of
its matched chars. Unmatched words are interpolated. Fallback when the match is poor: silence-based line spans.

Usage: python align.py script.txt asr.json voice.wav out.json
"""
import difflib, json, re, subprocess, sys

TASHKEEL = re.compile(r"[ً-ْٰـ]")
FOLD = str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ة": "ه", "ى": "ي", "ؤ": "و", "ئ": "ي", "ء": ""})
LAT = {"a": "ا", "b": "ب", "c": "ك", "d": "د", "e": "ي", "f": "ف", "g": "ج", "h": "ه", "i": "ي", "j": "ج", "k": "ك",
       "l": "ل", "m": "م", "n": "ن", "o": "و", "p": "ب", "q": "ك", "r": "ر", "s": "س", "t": "ت", "u": "و", "v": "ف",
       "w": "و", "x": "كس", "y": "ي", "z": "ز"}


def norm(word: str) -> str:
    w = TASHKEEL.sub("", word).translate(FOLD).lower()
    out = []
    for ch in w:
        if "ء" <= ch <= "ي":
            out.append(ch)
        elif ch in LAT:
            out.append(LAT[ch])
        elif ch.isdigit():
            out.append(ch)
    s = "".join(out)
    return re.sub(r"(.)\1+", r"\1", s)  # collapse doubles (transliteration noise)


DIACRITICS = re.compile(r"[ً-ْٰ]")


def display(word: str) -> str:
    return DIACRITICS.sub("", word)  # keep tatweel: "الـ password"


def snap(flat, sil):
    """Whisper often stretches words over pauses: move starts/ends out of detected silences."""
    for w in flat:
        for a, b in sil:
            if a - 0.02 <= w["s"] < b:
                w["s"] = b
            if a < w["e"] <= b + 0.02:
                w["e"] = a
            if w["s"] < a and w["e"] > b:  # word swallowed a whole pause
                if a - w["s"] < 0.15:
                    w["s"] = b
                elif w["e"] - b < 0.15:
                    w["e"] = a
        if w["e"] <= w["s"]:
            w["e"] = w["s"] + 0.08


def read_script(path):
    lines = [l.strip() for l in open(path, encoding="utf-8") if l.strip()]
    out = []
    for li, line in enumerate(lines):
        words = [w for w in line.split() if norm(w) or re.search(r"\w", w)]
        out.append({"i": li, "text": display(line), "words": [{"w": display(w), "n": norm(w)} for w in words]})
    return out


def silences(wav, noise="-35dB", d=0.25):
    r = subprocess.run(["ffmpeg", "-v", "info", "-i", wav, "-af", f"silencedetect=noise={noise}:d={d}", "-f", "null", "-"],
                       capture_output=True, text=True).stderr
    st = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", r)]
    en = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", r)]
    return list(zip(st, en))


def duration(wav):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", wav],
                                capture_output=True, text=True).stdout)


def align(lines, asr_words):
    # ASR char stream with linear per-char times
    a_chars, a_t = [], []
    for w in asr_words:
        n = norm(w["w"])
        if not n:
            continue
        step = (w["e"] - w["s"]) / len(n)
        for k, ch in enumerate(n):
            a_chars.append(ch)
            a_t.append((w["s"] + k * step, w["s"] + (k + 1) * step))
    # script char stream
    s_chars, s_owner = [], []
    flat = [wd for l in lines for wd in l["words"]]
    for wi, wd in enumerate(flat):
        for ch in wd["n"]:
            s_chars.append(ch)
            s_owner.append(wi)
    sm = difflib.SequenceMatcher(None, s_chars, a_chars, autojunk=False)
    hits = [[] for _ in flat]
    matched = 0
    for b in sm.get_matching_blocks():
        for k in range(b.size):
            hits[s_owner[b.a + k]].append(a_t[b.b + k])
            matched += 1
    for wd, h in zip(flat, hits):
        if h and len(h) >= max(1, len(wd["n"]) // 3):
            wd["s"], wd["e"], wd["src"] = min(x[0] for x in h), max(x[1] for x in h), "asr"
    coverage = matched / max(1, len(s_chars))
    return flat, coverage


def fill_gaps(flat, total):
    """Interpolate words without timing between timed neighbours; enforce monotonic times."""
    idx = [i for i, w in enumerate(flat) if "s" in w]
    if not idx:
        return
    for i, w in enumerate(flat):
        if "s" in w:
            continue
        prev = max([j for j in idx if j < i], default=None)
        nxt = min([j for j in idx if j > i], default=None)
        t0 = flat[prev]["e"] if prev is not None else 0.0
        t1 = flat[nxt]["s"] if nxt is not None else total
        lo = prev if prev is not None else -1
        hi = nxt if nxt is not None else len(flat)
        span = hi - lo - 1
        k = i - lo - 1
        L = max(len(flat[j]["n"]) for j in range(lo + 1, hi)) or 1
        tot = sum(max(1, len(flat[j]["n"])) for j in range(lo + 1, hi))
        before = sum(max(1, len(flat[j]["n"])) for j in range(lo + 1, i))
        w["s"] = t0 + (t1 - t0) * before / tot
        w["e"] = t0 + (t1 - t0) * (before + max(1, len(w["n"]))) / tot
        w["src"] = "interp"
    last = 0.0
    for w in flat:
        w["s"] = max(w["s"], last)
        w["e"] = max(w["e"], w["s"] + 0.06)
        last = w["s"]


def fallback_lines(lines, wav, total):
    """Line spans from silences: pick the N-1 longest gaps as line boundaries, spread words by length."""
    gaps = sorted(silences(wav), key=lambda g: g[1] - g[0], reverse=True)[: len(lines) - 1]
    cuts = sorted((a + b) / 2 for a, b in gaps)
    bounds = [0.0] + cuts + [total]
    for li, l in enumerate(lines):
        t0, t1 = bounds[li], bounds[li + 1]
        tot = sum(max(1, len(w["n"])) for w in l["words"])
        acc = 0
        for w in l["words"]:
            n = max(1, len(w["n"]))
            w["s"] = round(t0 + (t1 - t0) * acc / tot, 3)
            acc += n
            w["e"] = round(t0 + (t1 - t0) * acc / tot, 3)
            w["src"] = "silence"


def run(script, asr_path, wav):
    total = duration(wav)
    lines = read_script(script)
    asr = json.load(open(asr_path))["words"] if asr_path else []
    flat, cov = align(lines, asr) if asr else ([w for l in lines for w in l["words"]], 0.0)
    method = "asr"
    if cov < 0.55:
        fallback_lines(lines, wav, total)
        method = "silence"
    else:
        fill_gaps(flat, total)
        snap(flat, silences(wav))
    for l in lines:
        for w in l["words"]:
            w["s"], w["e"] = round(w["s"], 3), round(w["e"], 3)
        l["s"], l["e"] = l["words"][0]["s"], l["words"][-1]["e"]
    interp = sum(1 for w in flat if w.get("src") == "interp")
    return {"duration": total, "method": method, "coverage": round(cov, 3), "interpolated": interp,
            "words": len(flat), "lines": lines}


if __name__ == "__main__":
    r = run(sys.argv[1], sys.argv[2], sys.argv[3])
    json.dump(r, open(sys.argv[4], "w"), ensure_ascii=False, indent=1)
    print(f"method={r['method']} coverage={r['coverage']} words={r['words']} interpolated={r['interpolated']}")
    for l in r["lines"]:
        print(f"{l['i']:2d} {l['s']:6.2f}-{l['e']:6.2f}  {l['text'][:60]}")

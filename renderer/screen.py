"""screen.txt: the on-screen text of a reel, reviewed by the owner BEFORE any render.

write(job): screen.generated.json -> screen.txt (status: draft)
read(job):  screen.txt (must say status: approved) -> scenes for build_plan, with owner edits applied.
Rules: a field left as generated comes from the script (planner). A field the owner changed is "owner text":
it is the ONLY text allowed outside the script, and it is used exactly as written. "-" (or empty) = show nothing.
"""
import json, pathlib, re

from planner import icon_for

DIAC = re.compile(r"[ً-ْٰ]")
FIELDS = {
    "HookTitle": ["kicker", "big"],
    "Statement": ["headline"],
    "CaptionOnly": ["headline"],
    "NumberCard": ["owner", "number", "unit", "headline"],
    "Steps": ["item"],
    "Flow2": ["headline", "from", "to"],
    "PhoneMockup": ["note"],
    "QuoteEvidence": ["stamp", "title"],
    "Honesty": ["kicker", "title"],
    "Advice": ["title", "item"],
    "QuestionCard": ["small", "big", "comment", "share"],
    "EndCard": [],
}
HELP = """# 3lach.ai — on-screen text of this reel. Nothing is rendered before you approve it.
# - Every field line (kicker/big/headline/item/...) is shown on screen exactly as written.
# - Edit freely: digits, units, shorter wording. YOUR text is the only text allowed outside the script.
# - Write "-" to show nothing for a field. A scene without headline shows a visual + big captions.
# - "said:" is what the voice says in that scene (reference only). Do not edit the [seg ...] lines.
# - "cover:" is the title of the cover image (3-6 words, no harakat, only facts of the script).
# - When it is right, change the status line below to:  status: approved
"""


def initial_cover(job, gen=None):
    """cover title proposed with the script (writer "cover_title", job/cover.json) if it passes the checks; else the
    hook title of the reel when it is a 3-6 word sentence; else nothing (the owner writes one)"""
    import cover
    job = pathlib.Path(job)
    script = (job / "script.txt").read_text()
    meta = json.loads((job / "cover.json").read_text()) if (job / "cover.json").exists() else {}
    cands = [meta.get("cover_title") or ""]
    gen = gen or json.loads((job / "screen.generated.json").read_text())
    cands += [sc["fields"].get("big") or "" for sc in gen["scenes"] if sc["type"] == "HookTitle"]
    for c in cands:
        c = _n(c)
        if c and not cover.title_problems(c, script, meta.get("numbers") or []):
            return c
    return ""


def cover_title(job):
    """the cover title in screen.txt ("" if none)"""
    for raw in (pathlib.Path(job) / "screen.txt").read_text().splitlines():
        m = re.match(r"^\s*cover\s*:\s*(.*)$", raw)
        if m:
            v = m.group(1).strip()
            return "" if v == "-" else _n(v)
        if raw.startswith("[seg"):
            break
    return ""


def set_cover(job, title):
    p = pathlib.Path(job) / "screen.txt"
    t = p.read_text()
    line = f"cover: {_n(title) or '-'}"
    t2, n = re.subn(r"(?m)^cover:.*$", line, t, count=1)
    if not n:
        t2 = re.sub(r"(?m)^(status:.*)$", lambda m: m.group(1) + "\n" + line, t, count=1)
    _write_atomic(p, t2)


def cover_problems(job, title):
    import cover
    job = pathlib.Path(job)
    meta = json.loads((job / "cover.json").read_text()) if (job / "cover.json").exists() else {}
    return cover.title_problems(title, (job / "script.txt").read_text(), meta.get("numbers") or [])


def _n(t):
    return re.sub(r"\s+", " ", DIAC.sub("", t or "")).strip()


def write(job):
    job = pathlib.Path(job)
    gen = json.loads((job / "screen.generated.json").read_text())
    out = [HELP, "status: draft", f"cover: {initial_cover(job, gen) or '-'}", ""]
    for sc in gen["scenes"]:
        out.append(f"[seg {sc['seg']:02d} | {sc['s']:.2f}-{sc['e']:.2f} s | {sc['type']}]")
        out.append(f"said: {sc['said']}")
        F = sc["fields"]
        for key in FIELDS.get(sc["type"], []):
            if key == "item":
                for it in F.get("items", []):
                    out.append(f"item: {it}")
                if not F.get("items"):
                    out.append("item: -")
            else:
                out.append(f"{key}: {F.get(key) or '-'}")
        out.append("")
    _write_atomic(job / "screen.txt", "\n".join(out))
    return job / "screen.txt"


def parse(text):
    status, blocks, cur = None, [], None
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        m = re.match(r"^\[seg\s+(\d+)", line)
        if m:
            cur = {"seg": int(m.group(1)), "fields": {}, "items": []}
            blocks.append(cur)
            continue
        if ":" not in line:
            continue
        key, val = line.split(":", 1)
        key, val = key.strip().lower(), val.strip()
        if cur is None:
            if key == "status":
                status = val.lower()
            continue
        if key == "said":
            continue
        if key == "item":
            if val and val != "-":
                cur["items"].append(val)
        else:
            cur["fields"][key] = "" if val == "-" else val
    return status, {b["seg"]: b for b in blocks}


def _find_ref(text, sc, lines):
    """timing ref for (possibly owner-written) text: first matching script word of the scene, else None"""
    toks = [_n(w).strip("؟?!.,،…:;") for w in _n(text).split()]
    if not toks:
        return None
    refs = [(li, wi) for li in sc["lines"] for wi in range(len(lines[li]["words"]))]
    st = sc["start"]
    refs = [(li, wi) for li, wi in refs if (li, wi) >= (st["line"], st.get("wi", 0))]
    for li, wi in refs:
        if _n(lines[li]["words"][wi]["w"]).strip("؟?!.,،…:;") in toks[:2]:
            return {"line": li, "wi": wi}
    return None


CAMERA = {"HookTitle": "pushIn", "Statement": "pushIn", "CaptionOnly": "drift", "NumberCard": "pushIn", "Steps": "panUp",
          "Flow2": "drift", "PhoneMockup": "drift", "QuoteEvidence": "pushIn", "Honesty": "pullOut", "Advice": "panUp",
          "QuestionCard": "pushIn", "EndCard": "none"}


def read(job, lines):
    """-> (scenes for build_plan, report). Raises if screen.txt is not approved."""
    job = pathlib.Path(job)
    gen = json.loads((job / "screen.generated.json").read_text())
    status, blocks = parse((job / "screen.txt").read_text())
    if status != "approved":
        raise RuntimeError("screen.txt is not approved (status line must be: status: approved)")
    scenes, report = [], {"owner_text": [], "warnings": []}
    prev_type = None
    for k, g in enumerate(gen["scenes"]):
        b = blocks.get(g["seg"])
        F = dict(g["fields"])
        owner = set()
        typ = g["type"]
        if b:
            for key, val in b["fields"].items():
                if key not in FIELDS.get(typ, []) and not (typ == "CaptionOnly" and key == "headline"):
                    report["warnings"].append(f"seg {g['seg']}: field '{key}' is not used by {typ}")
                    continue
                if _n(val) != _n(F.get(key, "")):
                    owner.add(key)
                    report["owner_text"].append(f"seg {g['seg']} {key}: {val or '(removed)'}")
                F[key] = val
            if "item" in FIELDS.get(typ, []):
                if [_n(x) for x in b["items"]] != [_n(x) for x in g["fields"].get("items", [])]:
                    owner.add("items")
                    report["owner_text"].append(f"seg {g['seg']} items: {' | '.join(b['items']) or '(removed)'}")
                F["items"] = b["items"]
        else:
            report["warnings"].append(f"seg {g['seg']}: missing in screen.txt, kept as generated")
        refs, meta = g.get("refs", {}), dict(g.get("meta", {}))
        shown = " ".join([v for k2, v in F.items() if isinstance(v, str)] + F.get("items", []))
        meta["icon"] = icon_for(shown)  # never an LLM guess: an icon only when the text is about it
        if meta.get("variant") == "ring" and not meta["icon"]:
            meta["variant"] = "bar"

        def ref(key):
            return refs.get(key) if key not in owner else _find_ref(F.get(key, ""), g, lines)

        # owner removed / added a headline -> switch between Statement and CaptionOnly
        if typ == "CaptionOnly" and F.get("headline"):
            typ, meta = "Statement", {**meta, "variant": meta.get("variant", "bar")}
        if typ == "Statement" and not F.get("headline"):
            typ = "CaptionOnly"
        if typ == "NumberCard" and not (F.get("owner") and F.get("number") and F.get("unit")):
            report["warnings"].append(f"seg {g['seg']}: NumberCard needs owner + number + unit -> Statement/CaptionOnly")
            typ = "Statement" if F.get("headline") else "CaptionOnly"
        if typ in ("Steps",) and len(F.get("items", [])) < 2:
            report["warnings"].append(f"seg {g['seg']}: Steps needs 2+ items -> CaptionOnly")
            typ = "CaptionOnly"
        if typ == "Flow2" and not (F.get("from") and F.get("to")):
            report["warnings"].append(f"seg {g['seg']}: Flow2 needs from + to -> Statement/CaptionOnly")
            typ = "Statement" if F.get("headline") else "CaptionOnly"
        if typ == "Statement" and prev_type == "Statement" and meta.get("variant") == scenes[-1]["props"].get("variant"):
            meta = {**meta, "variant": "stack" if meta.get("variant") != "stack" else "bar"}

        P = {}
        if typ == "HookTitle":
            P = {"kicker": F.get("kicker", ""), "big": F.get("big", ""), "icon": meta.get("icon", "")}
            if ref("big"):
                P["shockAt"] = ref("big")
        elif typ == "Statement":
            P = {"headline": F.get("headline", ""), "variant": meta.get("variant", "bar"), "icon": meta.get("icon", "")}
        elif typ == "NumberCard":
            P = {"owner": F["owner"], "number": F["number"], "unit": F["unit"], "headline": F.get("headline", "")}
            if ref("number"):
                P["numberAt"] = ref("number")
        elif typ == "Steps":
            P = {"items": [{"text": t, **({"at": r} if (r := (refs.get("items", [None] * 9)[i] if "items" not in owner else _find_ref(t, g, lines))) else {})} for i, t in enumerate(F["items"])]}
        elif typ == "Flow2":
            P = {"headline": F.get("headline", ""), "from": {"label": F["from"], "icon": icon_for(F["from"])},
                 "to": {"label": F["to"], "icon": icon_for(F["to"])}, "mode": meta.get("mode", "flow")}
        elif typ == "PhoneMockup":
            P = {"app": "", "layout": "zoom" if prev_type == "PhoneMockup" else "center",
                 "beats": [{"line": g["lines"][0], "mode": meta.get("mode", "notification"), "label": "", "note": F.get("note", ""), "icon": meta.get("icon", "")}]}
        elif typ == "QuoteEvidence":
            P = {"stamp": F.get("stamp", ""), "title": F.get("title", "")}
            if ref("stamp"):
                P["stampAt"] = ref("stamp")
        elif typ == "Honesty":
            P = {"kicker": F.get("kicker", ""), "title": F.get("title", "")}
        elif typ == "Advice":
            P = {"title": F.get("title", ""), "items": [{"text": t, **({"at": r} if (r := (refs.get("items", [None] * 9)[i] if "items" not in owner else _find_ref(t, g, lines))) else {})} for i, t in enumerate(F.get("items", []))]}
        elif typ == "QuestionCard":
            P = {"small": F.get("small", ""), "big": F.get("big", "")}
            for key in ("comment", "share"):
                if F.get(key):
                    P[key] = F[key]
                    if ref(key):
                        P[key + "At"] = ref(key)
        elif typ == "EndCard":
            P = {"line": "AI بالدارجة"}
        sc = {"type": typ, "lines": g["lines"], "camera": CAMERA.get(typ, "drift"), "props": P, "seg": g["seg"],
              "owner_fields": sorted(owner), "cues": g.get("cues", [])}
        if k > 0:
            sc["start"] = g["start"]
        scenes.append(sc)
        prev_type = typ
    cues = [c for s in scenes for c in s.pop("cues")]
    return {"id": job.name, "scenes": scenes, "cues": cues}, report


if __name__ == "__main__":
    import sys
    print(write(sys.argv[1]))


# ---------------------------------------------------------------- Telegram side (Phase 4)
EDIT_LINE = re.compile(r"^\s*(\d{1,3})\s*[·.\-]?\s*([a-zA-Z]+?)(\d+)?\s*:\s*(.*)$")


def _blocks(text):
    """screen.txt -> (preamble lines, [block]) keeping order; block = {seg, type, header, said, fields: [[key, val]]}"""
    pre, blocks, cur = [], [], None
    for raw in text.splitlines():
        m = re.match(r"^\[seg\s+(\d+)\s*\|.*\|\s*(\w+)\]\s*$", raw.strip())
        if m:
            cur = {"seg": int(m.group(1)), "type": m.group(2), "header": raw.strip(), "said": None, "fields": []}
            blocks.append(cur)
            continue
        if cur is None:
            pre.append(raw)
            continue
        line = raw.strip()
        if not line or line.startswith("#") or ":" not in line:
            continue
        k, v = line.split(":", 1)
        k, v = k.strip().lower(), v.strip()
        if k == "said":
            cur["said"] = v
        else:
            cur["fields"].append([k, v])
    return pre, blocks


def _dump(pre, blocks):
    out = list(pre)
    while out and not out[-1].strip():
        out.pop()
    out.append("")
    for b in blocks:
        out.append(b["header"])
        if b["said"] is not None:
            out.append(f"said: {b['said']}")
        for k, v in b["fields"]:
            out.append(f"{k}: {v if v else '-'}")
        out.append("")
    return "\n".join(out)


def _write_atomic(p, text):
    import os, threading
    tmp = p.with_name(f".{p.name}.{os.getpid()}.{threading.get_ident()}.tmp")
    tmp.write_text(text)
    os.replace(tmp, p)


def set_status(job, status):
    p = pathlib.Path(job) / "screen.txt"
    t = p.read_text()
    t2, n = re.subn(r"(?m)^status:.*$", f"status: {status}", t, count=1)
    if not n:
        raise RuntimeError("screen.txt has no status line")
    _write_atomic(p, t2)


def apply_edits(job, text):
    """Owner reply -> screen.txt. Lines: 'NN field: text', 'NN item1: text', 'NN item2: -' ('-' = nothing).
    All lines are checked first; if one is wrong NOTHING is applied. Returns (applied, errors)."""
    p = pathlib.Path(job) / "screen.txt"
    pre, blocks = _blocks(p.read_text())
    by_seg = {b["seg"]: b for b in blocks}
    ops, errors = [], []
    new_cover = None
    for raw in (text or "").splitlines():
        if not raw.strip():
            continue
        mc = re.match(r"^\s*cover\s*:\s*(.*)$", raw, re.I)
        if mc:
            v = _n(mc.group(1))
            pr = cover_problems(job, v) if v and v != "-" else []
            if pr:
                errors.append("cover: " + " | ".join(pr))
            else:
                new_cover = "" if v == "-" else v
            continue
        m = EDIT_LINE.match(raw)
        if not m:
            errors.append(f"ma fhamtch: «{raw.strip()}» (format: 06 headline: text, 03 item2: text)")
            continue
        seg, key, idx, val = int(m.group(1)), m.group(2).lower(), m.group(3), m.group(4).strip()
        b = by_seg.get(seg)
        if not b:
            errors.append(f"seg {seg:02d} ma kaynch")
            continue
        allowed = FIELDS.get(b["type"], []) + (["headline"] if b["type"] == "CaptionOnly" else [])
        if key == "item" and "item" in allowed:
            if not idx:
                errors.append(f"seg {seg:02d}: kteb item1 / item2 … machi item")
                continue
            ops.append((b, "item", int(idx), val))
        elif key in allowed and not idx:
            ops.append((b, key, None, val))
        else:
            errors.append(f"seg {seg:02d} ({b['type']}): field «{key}{idx or ''}» ma kaynch (kaynin: {', '.join(f + ('1/2…' if f == 'item' else '') for f in allowed) or 'walo'})")
    if errors:
        return [], errors
    applied = []
    for b, key, idx, val in ops:
        val = "" if val == "-" else val
        if key == "item":
            items = [i for i, (k, _) in enumerate(b["fields"]) if k == "item" and _ not in ("", "-")]
            if idx <= len(items):
                pos = items[idx - 1]
                if val:
                    b["fields"][pos][1] = val
                else:
                    b["fields"].pop(pos)
            elif idx == len(items) + 1 and val:
                b["fields"] = [f for f in b["fields"] if not (f[0] == "item" and f[1] in ("", "-"))] + [["item", val]]
            else:
                return [], [f"seg {b['seg']:02d}: item{idx} ma kaynch (kaynin {len(items)})"]
        else:
            for f in b["fields"]:
                if f[0] == key:
                    f[1] = val
                    break
            else:
                b["fields"].append([key, val])
        applied.append(f"{b['seg']:02d} {key}{idx or ''}: {val or '-'}")
    _write_atomic(p, _dump(pre, blocks))
    if new_cover is not None:
        set_cover(job, new_cover)
        applied.append(f"cover: {new_cover or '-'}")
    set_status(job, "draft")
    return applied, []


def review_text(job, job_id, rev, limit=3500):
    """compact review for Telegram: one line per field, items numbered (item1, item2…)"""
    _, blocks = _blocks((pathlib.Path(job) / "screen.txt").read_text())
    head = f"🎬 Reel · {job_id} · rev {rev}\nReply b ghir les lignes li bghiti tbddl: «06 headline: …», «03 item2: …», «cover: …», «-» = bla text.\n"
    lines, n_items = [f"cover: {cover_title(job) or '- (ktb 3onwan dyal cover)'}"], {}
    for b in blocks:
        if b["type"] == "EndCard":
            continue
        for k, v in b["fields"]:
            if k == "item":
                n_items[b["seg"]] = n_items.get(b["seg"], 0) + 1
                k = f"item{n_items[b['seg']]}"
            lines.append(f"{b['seg']:02d} {k}: {v or '-'}")
    body, cut = "", False
    for l in lines:
        if len(head) + len(body) + len(l) + 60 > limit:
            cut = True
            break
        body += l + "\n"
    return head + "\n" + body + ("… (kolchi f screen.txt)\n" if cut else "")

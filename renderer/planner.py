"""Automatic scene plan, clause based (owner rules after the Phase 3 review):

1. A headline is a COMPLETE clause (punctuation to punctuation) or there is no headline (visual + big captions).
   Never cut inside a clause. Too long -> smaller font; still too long -> no headline.
2. A number on screen always comes with its unit and the name of its owner. Attribution (حسب ...) and hedges
   (غير، لحد الآن، تقريبا، واش، إلا، حتى ...) are never separated from the clause they qualify: the headline grows
   to the clauses of the same sentence that carry them.
3. The plan is written to jobs/<id>/screen.txt for the owner to review / edit before any render (screen.py).
4. Diagrams (Flow2, Steps) only with 2+ real elements, every node labelled.
The LLM (gemma4:e4b) only chooses a scene type, which clause is the headline, icons, and node spans.
Deterministic: temperature 0, seed 42, keep_alive 0.

Usage: python planner.py words.json screen.generated.json [--no-llm]
"""
import json, re, sys, time, urllib.request

OLLAMA = "http://127.0.0.1:11434/api/chat"
MODEL = "gemma4:e4b"
MAX_SEG = 7.2
MIN_SEG = 3.0
PUNCT = "؟?!.,،…:;"
SENT_END = "؟?!."
DIAC = re.compile(r"[ً-ْٰ]")
ICONS = ["chip", "phone", "lock", "alert", "bot", "money", "chart", "globe", "user", "server", "mail", "eye",
         "brain", "clock", "car", "shield", "cloud", "camera", "code", "battery"]
STOP = set("ديال ديالو ديالها ديالهم ديالك اللي هو هي في ف على و باش حتى شي هاد هادي هادشي واحد كان كانت كاين كاينة بلي غير ما لا ولا "
           "كيفاش علاش من مع لي ل عند عندو بزاف كتر أكثر حيت حيث يعني راه را وحتى والا اولا د".split())
HONEST = ["نكذبو", "عطاناش", "كنعرفوش", "نعرفوش", "مؤكد", "مأكد", "واضحش", "ماشي كلشي", "باقي ما", "ما كاينش"]
ADVICE = ["النصيحة", "نصيحة", "نصائح", "شنو نديرو", "شنو ندير"]
ASK = ["كومونتير", "كومنتير", "كتب لينا", "قول لينا", "كتبو لينا", "قولو لينا", "كتبها"]
SHARE = ["صيفط", "شارك", "بارطاجي"]
FOLLOW = ["تابع", "وتابع", "تابعونا", "تابعنا"]
# words that qualify a statement: never shown without them (rule 2)
HEDGE = {"غير", "لحد", "الآن", "تقريبا", "واش", "إلا", "الا", "ايلا", "إيلا", "حتى", "لوكان", "كون", "ربما", "يمكن", "ممكن",
         "كثر", "أكثر", "اكثر", "قل", "أقل", "اقل", "باقي", "مازال", "غالبا", "حسب", "قال", "قالت", "قالو", "كيقول", "كتقول", "كيقولو",
         "صرح", "صرحت", "أكد", "أكدت", "اكد", "اكدت", "أعلن", "أعلنت", "اعلن", "اعلنت", "نشرت", "كتعتقد", "كيعتقد", "كتشك", "كيشك"}
NUMW = ("جوج", "زوج", "تلات", "ثلاث", "ربع", "اربع", "أربع", "خمس", "ست", "سبع", "تمن", "ثمان", "تسع", "عشر", "حداش", "طناش",
        "عشرين", "تلاتين", "ربعين", "خمسين", "ستين", "سبعين", "تمانين", "تسعين", "مية", "مائة", "ميات", "ميتين", "مليون", "ملاين",
        "مليار", "ملايير", "الملاير", "الف", "ألف", "آلاف", "الاف", "الألاف", "ألفين", "الفين", "%", "فالمية", "بالمية",
        "ربعمية", "خمسمية", "ستمية", "سبعمية", "تمنمية", "تسعمية", "تلتمية", "تلاتمية")
PERCENT = {"فالمية", "بالمية", "%"}
# real units only (a number's unit must be one of these; "راها" or "فنهار" are not units)
UNITS = ("دولار", "درهم", "دراهم", "أورو", "اورو", "يورو", "كيلوميتر", "كلم", "ميتر", "متر", "كيلو", "غرام", "طن", "ساعة", "ساعات",
         "دقيقة", "دقايق", "ثانية", "يوم", "أيام", "ايام", "سيمانة", "شهر", "شهور", "عام", "سنة", "سنين", "حصان", "خدام", "مستخدم",
         "مستعمل", "شخص", "ناس", "وحدة", "نسخة", "طوموبيل", "دورة", "دورات", "موطور", "موطورات", "تيليفون", "بيت", "ميغا", "جيغا",
         "مشترك", "زبون", "كليان", "حساب", "إيميل", "ايميل", "بالمية", "فالمية")
UNITS_LATIN = ("$", "%", "GB", "TB", "MB", "km", "kWh", "MW", "GW", "USD", "MAD", "EUR", "users", "dollars")


def is_unit(w):
    n = norm(w)
    if re.match(r"[A-Za-z$%]", n or "x"):
        return any(n.lower().startswith(u.lower()) for u in UNITS_LATIN)
    b = bare(n)
    for x in (b, b[2:] if b.startswith("ال") else b, n[2:] if n.startswith("ال") else n):
        if any(x.startswith(u) for u in UNITS):
            return True
    return False


def norm(w):
    return DIAC.sub("", w).strip(PUNCT).replace("ـ", "")


def bare(n):
    """drop one leading و/ف/ب/ل clitic for lexicon lookups"""
    return n[1:] if len(n) > 3 and n[0] in "وفبل" else n


def has_digit(s):
    return bool(re.search(r"\d", s))


def is_latin(w):
    n = norm(w)
    if len(n) > 1 and n[0] in "وفلب" and re.match(r"[A-Za-z]", n[1]):
        n = n[1:]
    return bool(re.match(r"[A-Za-z0-9$%&]", n or "x"))


def is_num_word(w, nxt=""):
    n = norm(w)
    if has_digit(n):
        return True
    b = bare(n)
    if b in NUMW:
        return True
    # stems: سبع -> سبعة/سبعين, تلات -> تلاتة/تلاتين ... (3-letter stems only on short words)
    return any(b.startswith(x) and (len(x) > 3 or len(b) <= len(x) + 2) for x in NUMW if len(x) >= 3)


def is_neg(n):
    b = bare(n)
    return b in {"ما", "ماشي", "لا", "والو", "مكاين", "ماكاين", "ماكاينش", "بلا", "بلاش"} or (b.startswith("ما") and b.endswith("ش") and len(b) > 3)


def em(text):
    """rough width in em for Cairo Black (Arabic ~0.52em, Latin ~0.58em, space 0.28em)"""
    w = 0.0
    for ch in text:
        w += 0.28 if ch == " " else 0.58 if re.match(r"[A-Za-z0-9]", ch) else 0.3 if ch in PUNCT else 0.52
    return w


def clean(text):
    """headline text: no tashkeel, no trailing , : ; . … (keeps ؟ and !)"""
    t = DIAC.sub("", text).strip()
    while t and t[-1] in "،,:;.…":
        t = t[:-1].rstrip()
    return t


# ---------------------------------------------------------------- segmentation (prefers punctuation)
def segment(lines):
    segs = []
    for l in lines:
        ws = l["words"]

        def split(a, b):
            dur = ws[b]["e"] - ws[a]["s"]
            if dur <= MAX_SEG or b - a < 4:
                return [(a, b)]
            cands = []
            for k in range(a + 1, b - 1):
                left, right = ws[k]["e"] - ws[a]["s"], ws[b]["e"] - ws[k + 1]["s"]
                if left < MIN_SEG * 0.6 or right < MIN_SEG * 0.6:
                    continue
                p = ws[k]["w"][-1:]
                punct = 2.0 if p in SENT_END else 1.2 if p in "…" else 0.8 if p in "،,:;" else 0
                gap = ws[k + 1]["s"] - ws[k]["e"]
                cands.append((punct > 0, punct + gap - abs(left - right) / dur * 0.6, k))
            if not cands:
                return [(a, b)]
            best = max(cands, key=lambda c: (c[0], c[1]))  # punctuation first: never split inside a clause if avoidable
            k = best[2]
            return split(a, k) + split(k + 1, b)

        for a, b in split(0, len(ws) - 1):
            segs.append({"refs": [(l["i"], k) for k in range(a, b + 1)]})
    return segs


def seg_info(seg, lines):
    words = [lines[li]["words"][wi] for li, wi in seg["refs"]]
    seg["text"] = " ".join(w["w"] for w in words)
    seg["s"], seg["e"] = words[0]["s"], words[-1]["e"]
    seg["lines"] = sorted({li for li, _ in seg["refs"]})
    seg["start"] = {"line": seg["refs"][0][0], "wi": seg["refs"][0][1]}
    return seg


def merge_short(segs, lines):
    out = []
    for sg in segs:
        seg_info(sg, lines)
        if out and (sg["e"] - sg["s"] < MIN_SEG or out[-1]["e"] - out[-1]["s"] < MIN_SEG) and (sg["e"] - out[-1]["s"] <= MAX_SEG + 0.8):
            out[-1]["refs"] += sg["refs"]
            seg_info(out[-1], lines)
        else:
            out.append(sg)
    return out


def split_at_follow(segs, lines):
    for i in range(len(segs) - 1, max(-1, len(segs) - 4), -1):
        sg = segs[i]
        for j, (li, wi) in enumerate(sg["refs"]):
            if norm(lines[li]["words"][wi]["w"]) in FOLLOW:
                head, tail = sg["refs"][:j], sg["refs"][j:]
                new = [seg_info({"refs": head}, lines)] if head else []
                new.append(seg_info({"refs": tail, "role": "end"}, lines))
                return segs[:i] + new + segs[i + 1:]
    return segs


def assign_roles(segs, lines):
    """roles; consecutive question pieces become one card"""
    n = len(segs)
    end = next((i for i, s in enumerate(segs) if s.get("role") == "end"), n)
    qi = None
    for i in range(end - 1, max(0, end - 3), -1):
        t = segs[i]["text"]
        if "؟" in t or "?" in t or any(k in t for k in ASK):
            qi = i
            if "؟" in t or "?" in t:
                break
    for i, sg in enumerate(segs):
        if sg.get("role"):
            continue
        t = sg["text"]
        sg["role"] = ("hook" if i == 0 else "question" if qi is not None and qi <= i < end else
                      "honesty" if any(k in t for k in HONEST) else "advice" if any(k in t for k in ADVICE) else "explain")
    out = []
    for sg in segs:
        if out and sg["role"] == "question" and out[-1]["role"] == "question":
            out[-1]["refs"] += sg["refs"]
            seg_info(out[-1], lines)
        else:
            out.append(sg)
    return out


# ---------------------------------------------------------------- clause model of a segment
class Seg:
    def __init__(self, sg, lines):
        self.sg, self.lines = sg, lines
        self.words = [(li, wi, lines[li]["words"][wi]["w"]) for li, wi in sg["refs"]]
        self.n = [norm(w) for _, _, w in self.words]
        # clauses: [a, b] word ranges, split after any punctuation and at line changes
        self.clauses, a = [], 0
        for k, (li, wi, w) in enumerate(self.words):
            last = k == len(self.words) - 1
            line_break = not last and self.words[k + 1][0] != li
            if (w[-1:] in PUNCT and w[-1:] != "…") or last or line_break:
                self.clauses.append((a, k))
                a = k + 1
        # complete = starts after punctuation / line start and ends on punctuation / line end
        self.full = [self._starts_clean(a) and self._ends_clean(b) for a, b in self.clauses]

    def _starts_clean(self, a):
        li, wi, _ = self.words[a]
        return wi == 0 or self.lines[li]["words"][wi - 1]["w"][-1:] in PUNCT.replace("…", "")

    def _ends_clean(self, b):
        li, wi, w = self.words[b]
        return (w[-1:] in PUNCT and w[-1:] != "…") or wi == len(self.lines[li]["words"]) - 1

    def text(self, a, b):
        return clean(" ".join(DIAC.sub("", w) for _, _, w in self.words[a:b + 1]))

    def ref(self, k):
        li, wi, _ = self.words[k]
        return {"line": li, "wi": wi}

    def sentence(self, c):
        """clause range of the sentence holding clause c (inside this segment)"""
        s = c
        while s > 0 and self.words[self.clauses[s - 1][1]][2][-1:] not in SENT_END:
            s -= 1
        e = c
        while e < len(self.clauses) - 1 and self.words[self.clauses[e][1]][2][-1:] not in SENT_END:
            e += 1
        return s, e

    def has(self, c, lex):
        a, b = self.clauses[c]
        return any(self.n[k] in lex or bare(self.n[k]) in lex for k in range(a, b + 1))

    def protect(self, c0, c1=None):
        """Rule 2: if the sentence carries an attribution, a hedge or a negation (in any of its clauses), the only
        allowed range is the WHOLE sentence; otherwise [c0, c1]. None when that needs an incomplete clause."""
        c1 = c0 if c1 is None else c1
        s, e = self.sentence(c0)
        e = max(e, self.sentence(c1)[1])
        for c in range(s, e + 1):
            a, b = self.clauses[c]
            if self.has(c, HEDGE) or any(is_neg(self.n[k]) for k in range(a, b + 1)):
                c0, c1 = s, e
                break
        if not all(self.full[c] for c in range(c0, c1 + 1)):
            return None
        return c0, c1

    WEAK_START = {"من", "ف", "فـ", "ب", "ل", "على", "اللي", "لي", "حيت", "باش", "فيه", "فيها", "عند", "مع", "كيما", "بحال", "و", "ولا"}

    def weak(self, c):
        """a clause that cannot stand alone: <= 2 words, or starts like a dependent/appositive piece"""
        a, b = self.clauses[c]
        return b - a < 2 or self.n[a] in self.WEAK_START or bare(self.n[a]) in {"اللي", "فيه", "فيها", "باش", "حيت"}

    def range_text(self, rng):
        a, b = self.clauses[rng[0]][0], self.clauses[rng[1]][1]
        return self.text(a, b), self.ref(a), (a, b)

    # ---- rule 2 for numbers
    def numbers_in(self, a, b):
        out, k = [], a
        while k <= b:
            nxt = self.words[k + 1][2] if k + 1 < len(self.words) else ""
            if is_num_word(self.words[k][2], nxt):
                j = k
                while j + 1 <= b and self.words[j][2][-1:] not in PUNCT and (is_num_word(self.words[j + 1][2]) or self.n[j + 1] == "و"):
                    j += 1
                out.append((k, j))
                k = j + 1
            else:
                k += 1
        return out

    def unit_after(self, j, b):
        """unit = the noun right after the number (skipping د / ديال / من) inside the same clause"""
        if self.words[j][2][-1:] in PUNCT:
            return None
        k = j + 1
        while k <= b and self.n[k] in ("د", "ديال", "من"):
            k += 1
        if k > b or self.n[k] in STOP or is_num_word(self.words[k][2]) or not is_unit(self.words[k][2]):
            return None
        e = k
        if self.words[k][2][-1:] not in PUNCT and k + 1 <= b and self.n[k + 1] in ("فالساعة", "فالعام", "فالشهر", "فالنهار"):
            e = k + 1
        return k, e

    def owner_in(self, a, b):
        """explicit owner: a product/company/person name (Latin run with a capital), not the source after حسب"""
        k = a
        while k <= b:
            w = self.words[k][2]
            if is_latin(w) and re.search(r"[A-Z]", w) and not (k > a and bare(self.n[k - 1]) == "حسب"):
                j = k
                while j + 1 <= b and is_latin(self.words[j + 1][2]) and self.words[j][2][-1:] not in PUNCT:
                    j += 1
                return k, j
            k += 1
        return None

    def numbers_ok(self, a, b):
        """every number inside [a, b] has its unit (a percent word counts) and an owner inside [a, b]"""
        for k, j in self.numbers_in(a, b):
            has_unit = self.n[j] in PERCENT or bare(self.n[j]) in PERCENT or self.unit_after(j, b)
            if not has_unit or not self.owner_in(a, b):
                return False
        return True


def icon_ok(x, default="chip"):
    return x if x in ICONS else default


# icon <- words that are really about it, checked in priority order. No match -> no icon (owner rule).
ICON_LEX = [
    ("money", ["فلوس", "الفلوس", "مليار", "مليون", "ملاين", "دولار", "درهم", "أورو", "اورو", "الثمن", "ثمن", "تخلص", "خلص", "اشتراك", "اشتراكات", "الربح", "ربح", "فابور", "$"]),
    ("car", ["طوموبيل", "الطوموبيل", "طوموبيلات", "الطوموبيلات", "سيارة", "km/h", "روايض", "الروايض", "رويضة", "موطور", "موطورات"]),
    ("chart", ["البورصة", "للبورصة", "السهم", "الأسهم", "%", "فالمية", "القيمة"]),
    ("code", ["الكود", "كود", "open source", "API", "GitHub"]),
    ("mail", ["إيميل", "الإيميل", "الإيميلات", "ايميل", "ميساج", "فالميساج"]),
    ("lock", ["password", "باسورد", "كلمة السر", "الحساب", "حساب", "الحسابات"]),
    ("alert", ["تحذير", "للخطر", "خطر", "هجوم", "الهجوم", "رد البال"]),
    ("brain", ["الذكاء الاصطناعي", "AI", "ChatGPT", "Claude", "Gemini", "OpenAI", "Anthropic"]),
    ("server", ["الداتا سنتر", "داتا سنتر", "سيرفر", "السيرفر"]),
    ("phone", ["تيليفون", "بورطابل", "تطبيق", "app"]),
    ("user", ["الكليان", "كليان", "الزبناء", "المستعملين", "المستخدمين"]),
]


def icon_for(text):
    t = " " + DIAC.sub("", text or "") + " "
    toks = {norm(w) for w in t.split()} | {bare(norm(w)) for w in t.split()}
    for icon, words in ICON_LEX:
        for w in words:
            if (" " in w and w in t) or w in toks or (not re.match(r"[\u0600-\u06FF]", w) and w.lower() in t.lower()):
                return icon
    return ""


# ---------------------------------------------------------------- LLM (types, headline clause, node spans)
TYPES_BY_ROLE = {
    "hook": ["HookTitle"],
    "explain": ["Statement", "NumberCard", "Steps", "Flow2", "PhoneMockup", "QuoteEvidence"],
    "honesty": ["Honesty"],
    "advice": ["Advice"],
    "question": ["QuestionCard"],
}
GUIDE = """You plan scenes for a vertical news reel in Moroccan Darija. For EACH segment you get its words
("index:word") and its clauses ([first,last] word ranges). Return one object per segment:
- type: one of the segment's allowed types. Statement = one key clause on screen. NumberCard = the key fact is a number
  with its unit and who it belongs to. Steps = the segment lists 2-4 successive steps/dates (one per clause).
  Flow2 = something goes from one REAL named thing to another (both named in the segment). PhoneMockup = a message,
  notification or app on a phone. QuoteEvidence = a named source says or confirms something (حسب ...).
- headline: index of the clause that carries the main idea (never a filler clause like "شوف" or "يعني").
- steps: clause indices, for Steps only.
- from_label / to_label: [first,last] word spans naming the two real things, for Flow2 only.
- icon (and to_icon for Flow2) from: """ + ", ".join(ICONS) + """
- mode for Flow2: flow | attempts | blocked ; for PhoneMockup: notification | attack | emails | devices | vault.
Prefer variety and never invent anything."""

SPAN = {"type": "array", "items": {"type": "integer"}, "minItems": 2, "maxItems": 2}
SCHEMA = {
    "type": "object",
    "properties": {"scenes": {"type": "array", "items": {"type": "object", "properties": {
        "seg": {"type": "integer"},
        "type": {"type": "string", "enum": sorted({t for v in TYPES_BY_ROLE.values() for t in v})},
        "headline": {"type": "integer"},
        "steps": {"type": "array", "items": {"type": "integer"}},
        "from_label": SPAN, "to_label": SPAN,
        "icon": {"type": "string", "enum": ICONS}, "to_icon": {"type": "string", "enum": ICONS},
        "mode": {"type": "string", "enum": ["", "flow", "attempts", "blocked", "notification", "attack", "emails", "devices", "vault"]},
    }, "required": ["seg", "type", "headline"]}}},
    "required": ["scenes"],
}


def ask_llm(segs, lines):
    rows = []
    for i, sg in enumerate(segs):
        if sg["role"] == "end":
            continue
        S = Seg(sg, lines)
        rows.append({"seg": i, "allowed": TYPES_BY_ROLE[sg["role"]],
                     "words": [f"{k}:{DIAC.sub('', w)}" for k, (_, _, w) in enumerate(S.words)],
                     "clauses": [[a, b] for a, b in S.clauses]})
    body = {"model": MODEL, "stream": False, "keep_alive": 0, "format": SCHEMA,
            "options": {"temperature": 0, "seed": 42, "num_ctx": 8192},
            "messages": [{"role": "system", "content": GUIDE}, {"role": "user", "content": json.dumps({"segments": rows}, ensure_ascii=False)}]}
    req = urllib.request.Request(OLLAMA, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    t = time.time()
    with urllib.request.urlopen(req, timeout=600) as r:
        out = json.loads(r.read())
    data = json.loads(out["message"]["content"])
    return {s["seg"]: s for s in data.get("scenes", []) if isinstance(s.get("seg"), int)}, round(time.time() - t, 1)


# ---------------------------------------------------------------- building scenes
HEAD_EM = 40.0     # Statement headline budget (4 lines x 740 px at >= 56 px, minus wrapping loss)
HOOK_BIG_EM = 26.0
NOTE_EM = 20.0


def candidates(S, budget=HEAD_EM, prefer=None):
    """Every allowed headline: a range of COMPLETE clauses inside one sentence that (1) already includes every
    qualifier of the sentence (rule 2), (2) does not start with a dependent piece unless it starts the sentence,
    (3) keeps every number with unit + owner, (4) fits. Best first: contains the LLM's clause, covers more."""
    out = []
    for c0 in range(len(S.clauses)):
        s, e = S.sentence(c0)
        for c1 in range(c0, e + 1):
            if S.protect(c0, c1) != (c0, c1):
                continue
            if c0 != s and S.weak(c0):
                continue
            if c0 == c1 and S.weak(c0) and not (s == c0 and e == c1):
                continue
            txt, ref, (a, b) = S.range_text((c0, c1))
            if len(txt.split()) < 3 or em(txt) > budget or not S.numbers_ok(a, b):
                continue
            # coverage first (a sentence end keeps subject + predicate together), the LLM's pick only breaks ties
            content = sum(1 for w in S.n[a:b + 1] if w and w not in STOP and bare(w) not in STOP and len(w) > 2)
            score = 2 * content + (4 if c1 == e else 0) + (2 if c0 == s else 0) + (3 if prefer is not None and c0 <= prefer <= c1 else 0)
            out.append((score, txt, ref, (c0, c1)))
    out.sort(key=lambda x: -x[0])
    return out


def best_headline(S, first=None, budget=HEAD_EM):
    c = candidates(S, budget, first)
    return (c[0][1], c[0][2], c[0][3]) if c else None


def build(i, sg, d, lines, notes):
    S = Seg(sg, lines)
    role = sg["role"]
    typ = d.get("type") if d.get("type") in TYPES_BY_ROLE.get(role, []) else TYPES_BY_ROLE.get(role, ["Statement"])[0]
    hc = d.get("headline") if isinstance(d.get("headline"), int) else None
    F, refs, cues = {}, {}, []

    def caption_only(why):
        notes.append(f"seg {i}: no headline ({why}) -> visual + big captions")
        return "CaptionOnly", {}, {}, []

    if role == "hook":
        c = 0
        while c < len(S.clauses):
            s, e = S.sentence(c)
            rng = S.protect(s, e)
            a0, b0 = S.clauses[s][0], S.clauses[e][1]
            if rng and S.numbers_ok(a0, b0):
                # split point: a "…" pause inside the sentence, else before its last clause
                cut = next((k for k in range(a0, b0) if S.words[k][2].endswith("…")), None)
                if cut is None and e > s:
                    cut = S.clauses[e - 1][1]
                if cut is not None:
                    F["kicker"], refs["kicker"] = S.text(a0, cut), S.ref(a0)
                    F["big"], refs["big"] = S.text(cut + 1, b0), S.ref(cut + 1)
                else:
                    F["big"], refs["big"] = S.text(a0, b0), S.ref(a0)
                if em(F["big"]) <= HOOK_BIG_EM and em(F.get("kicker", "")) <= 30:
                    if c > 0:
                        notes.append(f"seg {i}: hook uses sentence {c + 1}: the first one has a number without unit/owner")
                    F["_icon"] = icon_ok(d.get("icon"), "alert")
                    cues += [{"at": sg["start"], "sfx": "hook"}, {"at": refs["big"], "sfx": "shock", "shake": 18}]
                    return "HookTitle", F, refs, cues
                F, refs = {}, {}
            c = e + 1
        return caption_only("no hook sentence obeys the rules (number without unit/owner, or too long)")

    if role == "question":
        q = next((c for c in range(len(S.clauses)) if S.words[S.clauses[c][1]][2][-1:] in "؟?"), None)
        if q is not None:
            rng = S.protect(q)
            if rng == (q, q) and S.weak(q):  # "خطوة بخطوة؟" alone means nothing: take its whole sentence
                rng = S.protect(*S.sentence(q))
            if rng:
                if rng[1] > rng[0]:
                    F["small"] = S.text(S.clauses[rng[0]][0], S.clauses[rng[1] - 1][1])
                F["big"] = S.text(*S.clauses[rng[1]])
        for c, (a, b) in enumerate(S.clauses):
            t = " ".join(S.n[a:b + 1])
            if "comment" not in F and any(k in t for k in ASK) and S.full[c]:
                F["comment"], refs["comment"] = S.text(a, b), S.ref(a)
            if "share" not in F and any(k in t for k in SHARE) and S.full[c]:
                F["share"], refs["share"] = S.text(a, b), S.ref(a)
                cues.append({"at": refs["share"], "sfx": "pop"})
        if "big" not in F:
            return caption_only("question clause incomplete")
        return "QuestionCard", F, refs, cues

    if role == "honesty":
        ks = [c for c in range(len(S.clauses)) if any(h in S.text(*S.clauses[c]) for h in HONEST)]
        k = ks[0] if ks else 0
        s, e = S.sentence(k)
        rng = S.protect(s, e)
        if not rng:
            return caption_only("honesty sentence incomplete")
        if rng[1] > k and k == rng[0]:
            F["kicker"] = S.text(*S.clauses[k])
            F["title"] = S.text(S.clauses[k + 1][0], S.clauses[rng[1]][1])
        else:
            F["kicker"], F["title"] = "", S.range_text(rng)[0]
        if em(F["title"]) > 40:
            return caption_only("honesty sentence too long")
        return "Honesty", F, refs, cues

    if role == "advice":
        items = []
        for c, (a, b) in enumerate(S.clauses):
            t = S.text(a, b)
            if any(x in t for x in ADVICE) and b - a <= 1:
                F["title"] = t
                continue
            if not S.full[c] or b - a < 1:
                continue
            rng = S.protect(c)
            if not rng:
                continue
            tt, rr, (ra, rb) = S.range_text(rng)
            if em(tt) <= 30 and S.numbers_ok(ra, rb) and all(tt != x for x, _ in items):
                items.append((tt, rr))
        items = items[:3]
        if not items:
            h = best_headline(S, hc)
            return ("Statement", {"headline": h[0]}, {"headline": h[1]}, []) if h else caption_only("advice clauses too long")
        F["items"], refs["items"] = [t for t, _ in items], [r for _, r in items]
        cues += [{"at": r, "sfx": "tick", "offset": 0.4} for _, r in items[1:]]
        return "Advice", F, refs, cues

    # ---- explain
    if typ == "NumberCard":
        for c in ([hc] if hc is not None and 0 <= hc < len(S.clauses) else []) + list(range(len(S.clauses))):
            rng = S.protect(c)
            if not rng:
                continue
            txt, ref, (a, b) = S.range_text(rng)
            for k, j in S.numbers_in(a, b):
                u, o = S.unit_after(j, b), S.owner_in(a, b)
                if u and o and em(txt) <= 30:
                    F = {"owner": S.text(*o), "number": S.text(k, j), "unit": S.text(*u), "headline": txt}
                    refs = {"number": S.ref(k), "headline": ref}
                    cues = [{"at": S.ref(k), "sfx": "riser", "offset": -0.6}, {"at": S.ref(k), "sfx": "shock", "shake": 10, "offset": 0.8}]
                    return "NumberCard", F, refs, cues
        notes.append(f"seg {i}: NumberCard needs number + unit + owner in one sentence -> Statement")
        typ = "Statement"

    if typ == "Steps":
        # one whole sentence whose 2-4 clauses are the steps (nothing skipped, each >= 2 words, numbers complete)
        tried = sorted({S.sentence(c) for c in d.get("steps", []) if isinstance(c, int) and 0 <= c < len(S.clauses)} |
                       {S.sentence(c) for c in range(len(S.clauses))})
        for s0, e0 in tried:
            cl = list(range(s0, e0 + 1))
            if not (2 <= len(cl) <= 4) or not all(S.full[c] for c in cl):
                continue
            its = [S.clauses[c] for c in cl]
            texts = [S.text(a, b) for a, b in its]
            if all(b - a >= 1 and em(t) <= 22 and S.numbers_ok(a, b) for (a, b), t in zip(its, texts)) and S.protect(s0, e0) == (s0, e0):
                F["items"], refs["items"] = texts, [S.ref(a) for a, _ in its]
                cues += [{"at": S.ref(a), "sfx": "tick"} for a, _ in its[1:]]
                return "Steps", F, refs, cues
        notes.append(f"seg {i}: Steps needs one sentence of 2-4 complete clauses -> Statement")
        typ = "Statement"

    if typ == "Flow2":
        def node(key):
            v = d.get(key)
            if not (isinstance(v, list) and len(v) == 2 and all(isinstance(x, int) for x in v)):
                return None
            a, b = v
            if not (0 <= a <= b < len(S.words)) or b - a > 3:
                return None
            if not all(is_latin(S.words[k][2]) and re.search(r"[A-Z]", S.words[k][2] + S.words[a][2]) for k in range(a, b + 1)):
                return None  # only named entities (e.g. "Claude", "Guinness") can be nodes
            return S.text(a, b)
        fr, to = node("from_label"), node("to_label")
        if fr and to and norm(fr) != norm(to):
            h = best_headline(S, hc, 22)
            F = {"from": fr, "to": to}
            if h:
                F["headline"], refs["headline"] = h[0], h[1]
            mode = d.get("mode") if d.get("mode") in ("flow", "attempts", "blocked") else "flow"
            F["_mode"], F["_icon"], F["_to_icon"] = mode, icon_ok(d.get("icon"), "user"), icon_ok(d.get("to_icon"), "user")
            cues.append({"at": sg["start"], "sfx": "alert" if mode == "attempts" else "pop", "offset": 0.4})
            return "Flow2", F, refs, cues
        notes.append(f"seg {i}: Flow2 needs two real named elements -> Statement")
        typ = "Statement"

    if typ == "PhoneMockup":
        h = best_headline(S, hc, NOTE_EM)
        if h:
            mode = d.get("mode") if d.get("mode") in ("notification", "attack", "emails", "devices", "vault") else "notification"
            F = {"note": h[0], "_mode": mode, "_icon": icon_ok(d.get("icon"), "alert")}
            refs["note"] = h[1]
            cues.append({"at": sg["start"], "sfx": {"attack": "glitch", "emails": "tick"}.get(mode, "pop"), "offset": 0.3, **({"shake": 12} if mode == "attack" else {})})
            return "PhoneMockup", F, refs, cues
        typ = "Statement"

    if typ == "QuoteEvidence":
        for c in range(len(S.clauses)):
            a, b = S.clauses[c]
            for k in range(a, b):
                if bare(S.n[k]) == "حسب":
                    src = S.text(k + 1, b)
                    s, e = S.sentence(c)
                    rng = S.protect(s, e)
                    if rng and len(src.split()) <= 3:
                        txt, ref, (ra, rb) = S.range_text(rng)
                        if em(txt) <= 30 and S.numbers_ok(ra, rb):
                            F = {"stamp": src, "title": txt}
                            refs = {"stamp": S.ref(k + 1), "title": ref}
                            cues.append({"at": S.ref(k + 1), "sfx": "shock", "shake": 8})
                            return "QuoteEvidence", F, refs, cues
        notes.append(f"seg {i}: QuoteEvidence needs an explicit حسب <source> -> Statement")
        typ = "Statement"

    h = best_headline(S, hc)
    if not h:
        return caption_only("no complete clause fits, or a number misses its unit/owner")
    return "Statement", {"headline": h[0], "_icon": icon_ok(d.get("icon"))}, {"headline": h[1]}, cues


VARIANTS = ["bar", "stack", "paper", "bar", "stack", "ring"]  # ring (circle + icon) at most 1 in 6 Statements


def plan(words_path, use_llm=True):
    W = json.load(open(words_path))
    lines = W["lines"]
    segs = merge_short(segment(lines), lines)
    segs = split_at_follow(segs, lines)
    segs = assign_roles(segs, lines)
    llm, secs, notes = {}, 0.0, []
    if use_llm:
        try:
            llm, secs = ask_llm(segs, lines)
        except Exception as e:
            notes.append(f"llm failed: {e} (all scenes built by rules)")
    scenes, vi, prev = [], 0, None
    for i, sg in enumerate(segs):
        said = clean(DIAC.sub("", sg["text"]))
        if sg["role"] == "end":
            scenes.append({"seg": i, "type": "EndCard", "role": "end", "lines": sg["lines"], "start": sg["start"],
                           "s": round(sg["s"], 2), "e": round(sg["e"], 2), "said": said, "fields": {}, "refs": {}, "meta": {},
                           "cues": [{"at": sg["start"], "sfx": "end"}]})
            continue
        typ, F, refs, cues = build(i, sg, llm.get(i, {}), lines, notes)
        meta = {k[1:]: F.pop(k) for k in list(F) if k.startswith("_")}
        if typ == "Statement":
            v = VARIANTS[vi % len(VARIANTS)]
            vi += 1
            if v == prev:
                v = VARIANTS[vi % len(VARIANTS)]
                vi += 1
            meta["variant"] = prev = v
        scenes.append({"seg": i, "type": typ, "role": sg["role"], "lines": sg["lines"], "start": sg["start"],
                       "s": round(sg["s"], 2), "e": round(sg["e"], 2), "said": said, "fields": F, "refs": refs, "cues": cues, "meta": meta})
    return {"scenes": scenes}, {"segments": len(segs), "llm_sec": secs, "notes": notes, "types": [s["type"] for s in scenes]}


# ---------------------------------------------------------------- safety audit (used by the pipeline)
def negation_drops(scenes, lines, skip_owner=True):
    """On-screen phrases from the script that leave out a negation of their own clause -> [(scene, text, clause)]."""
    clauses = []
    for l in lines:
        cur = []
        for w in l["words"]:
            cur.append(norm(w["w"]))
            if w["w"][-1:] in PUNCT:
                clauses.append(cur)
                cur = []
        if cur:
            clauses.append(cur)

    def texts(v, key=None):
        if isinstance(v, str):
            if key not in ("app", "layout", "icon", "variant", "tone", "mode", "to_icon", "blockedTag", "line"):
                yield v
        elif isinstance(v, dict):
            for k, x in v.items():
                yield from texts(x, k)
        elif isinstance(v, list):
            for x in v:
                yield from texts(x, key)

    out = []
    for si, sc in enumerate(scenes):
        if sc["type"] == "EndCard":
            continue
        owner = set(sc.get("owner_fields", [])) if skip_owner else set()
        props = {k: v for k, v in sc["props"].items() if k not in owner}
        for t in texts(props):
            toks = [norm(x) for x in t.split() if norm(x)]
            if not toks or any(is_neg(x) for x in toks):
                continue
            for c in clauses:
                for i in range(len(c) - len(toks) + 1):
                    if c[i:i + len(toks)] == toks and any(is_neg(w) for w in c[:i] + c[i + len(toks):]):
                        out.append((si, t, " ".join(c)))
    return out


if __name__ == "__main__":
    p, info = plan(sys.argv[1], use_llm="--no-llm" not in sys.argv)
    json.dump(p, open(sys.argv[2], "w"), ensure_ascii=False, indent=1)
    print(json.dumps(info, ensure_ascii=False, indent=1))

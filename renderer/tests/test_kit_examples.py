"""KIT.md examples must pass the same checks as Claude's scenes (lint + layout probe), next to library scenes.
Slow (one offline check of v38, ~3 min), no Claude call."""
import json, pathlib, re, shutil, subprocess, sys
import pytest
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import bespoke  # noqa: E402

KIT = bespoke.REMOTION / "src" / "kit" / "KIT.md"
LINT = bespoke.REMOTION / "scripts" / "bespoke-lint.mjs"
FIX = bespoke.REMOTION / "scripts" / "lint-fixtures"
SRC = bespoke.ROOT / "jobs" / "selftest-v38"


def lint(d):
    return subprocess.run(["node", str(LINT), str(d)], capture_output=True, text=True)


def scene_examples():
    return [b for b in re.findall(r"```tsx\n(.*?)```", KIT.read_text(), re.S) if "export const" in b]


def test_lint_fixtures():
    assert lint(FIX / "good").returncode == 0
    assert lint(FIX / "bad").returncode == 1


def test_kit_has_no_refused_pattern():
    blocks = re.findall(r"```tsx\n(.*?)```", KIT.read_text(), re.S) + re.findall(r"`(<Txt[^`]*)`", KIT.read_text())
    assert blocks and not any("hi={" in b for b in blocks)  # names as strings are refused by the lint
    for b in scene_examples():  # texts are outside World (camera zoom moves what is inside)
        world = b[b.index("<World"):b.index("</World>")]
        assert "<Txt" not in world


def test_kit_example_passes_lint_and_probe(tmp_path):
    ex = scene_examples()
    assert len(ex) == 1
    job = tmp_path / "kitex"
    job.mkdir()
    for f in ("brief.json", "words.json", "screen.txt", "script.txt", "screen.generated.json"):
        shutil.copy(SRC / f, job / f)
    brief = json.loads((job / "brief.json").read_text())
    bespoke.write_library(job)
    seg = next(g for g in brief["segments"] if g["id"] == "S04")
    code = ex[0].replace("S04.headline", seg["texts"][0]).replace('"l6w3"', f'"{seg["words"][0]}"')
    (job / "bespoke" / "S04.tsx").write_text(code)
    r = lint(job / "bespoke")
    assert r.returncode == 0, r.stdout
    c = bespoke.check(job)
    assert c["report"] and c["report"]["ok"], json.dumps(c["report"].get("layout") if c["report"] else c["tail"], ensure_ascii=False)[:1500]


SCENE = '''import React from "react";
import { AbsoluteFill } from "remotion";
import { Character, AppUI, Txt, C } from "@kit";
export const S03: React.FC<{ dur: number }> = ({ dur }) => (
  <AbsoluteFill style={{ background: C.bg }}>
    %s
  </AbsoluteFill>
);
'''


def lint_one(tmp_path, jsx):
    d = tmp_path / "one"
    d.mkdir(exist_ok=True)
    (d / "S03.tsx").write_text(SCENE % jsx)
    return lint(d)


@pytest.mark.parametrize("jsx", ['<Character w={340} id="s03dev" />', '<Character w={340} id="s03_a-1" />',
                                 '<svg><linearGradient id="g1" /></svg>', '<div key="a1" />'])
def test_lint_accepts_identifier_ids(tmp_path, jsx):  # job 7994050999-139: Character id was refused (false positive)
    r = lint_one(tmp_path, jsx)
    assert r.returncode == 0, r.stdout


@pytest.mark.parametrize("jsx,word", [
    ('<Character w={340} id="hello world" />', "id="),           # a sentence in an id
    ('<Character w={340} id="مرحبا" />', "Arabic"),              # Arabic in an id
    ('<Character w={340} id="Bugatti_490_kmh_record_is_fake_news_now" />', "id="),  # > 32 chars
    ('<AppUI name="Secret prompt" />', "prop name="),             # text in a visible prop
    ('<div title="Hello there" />', "prop title="),
    ('<div aria-label="Leak" />', "prop aria-label="),
    ('<Txt k="S03.big" hi={["BYD"]} />', "in a string"),
])
def test_lint_still_refuses_text_in_ids_and_props(tmp_path, jsx, word):
    r = lint_one(tmp_path, jsx)
    assert r.returncode == 1 and word in r.stdout, r.stdout

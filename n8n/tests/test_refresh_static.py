"""refresh_v5_static.merged_memory: the v5 memory is never lost. Run: python3 -m pytest -q n8n/tests"""
import pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from refresh_v5_static import merged_memory  # noqa: E402

OLD = "3lach - All in one (reel)"
V5 = "3lach - All in one (reel v5)"
s = lambda url, at: {"url": url, "title": url, "at": at}
wf = lambda name, active, sent: {"name": name, "active": active, "staticData": {"global": {"sent": sent}}}


def test_v5_active_keeps_its_memory_and_old_items():
    g, _ = merged_memory([wf(OLD, False, [s("a", 1)]), wf(V5, True, [s("a", 1), s("b", 5), s("c", 9)])])
    assert [x["url"] for x in g["sent"]] == ["a", "b", "c"]


def test_v5_deactivated_for_reimport_is_not_overwritten_by_old_reel():
    # the re-import step: v5 deactivated, nothing active -> v5 is the base, its news are kept
    g, info = merged_memory([wf(OLD, False, [s("a", 1)]), wf(V5, False, [s("b", 5), s("c", 9)])])
    assert {x["url"] for x in g["sent"]} == {"a", "b", "c"} and f"base {V5!r}" in info


def test_rollback_old_active_still_keeps_v5_news():
    g, _ = merged_memory([wf(OLD, True, [s("a", 1)]), wf(V5, False, [s("b", 5)])])
    assert {x["url"] for x in g["sent"]} == {"a", "b"}


def test_same_url_keeps_the_newest_and_other_workflows_are_ignored():
    g, _ = merged_memory([wf(OLD, False, [s("a", 1)]), wf(V5, True, [s("a", 7)]), wf("3lach - All in one", True, [s("z", 3)])])
    assert g["sent"] == [s("a", 7)]


def test_string_static_data_and_empty_memory():
    import json
    g, _ = merged_memory([{"name": V5, "active": True, "staticData": json.dumps({"global": {"sent": [s("x", 2)]}})}, {"name": OLD, "active": False}])
    assert g["sent"] == [s("x", 2)]
    g, _ = merged_memory([wf(V5, True, [])])
    assert g["sent"] == []


def test_v6_switch_gets_the_live_v5_memory_and_rollback_gets_v6_news():
    V6 = "3lach - All in one (reel v6)"
    # switch: v5 active, v6 not imported yet -> v6 file gets v5's memory
    g, _ = merged_memory([wf(OLD, False, [s("a", 1)]), wf(V5, True, [s("b", 5)])])
    assert {x["url"] for x in g["sent"]} == {"a", "b"}
    # rollback: v6 was active and picked "c" -> v5 file gets it too, so the news are not repeated
    g, info = merged_memory([wf(V5, False, [s("b", 5)]), wf(V6, True, [s("b", 5), s("c", 9)])])
    assert {x["url"] for x in g["sent"]} == {"b", "c"} and f"base {V6!r}" in info


def test_write_memory_touches_only_static_data(tmp_path):
    import json
    from refresh_v5_static import write_memory
    f = tmp_path / "w.json"
    f.write_text(json.dumps({"id": "x", "nodes": [1], "active": False, "staticData": {"node:Every": {"r": 1}}}))
    write_memory(f, {"sent": [s("a", 1)]})
    w = json.loads(f.read_text())
    assert w == {"id": "x", "nodes": [1], "active": False, "staticData": {"global": {"sent": [s("a", 1)]}}}

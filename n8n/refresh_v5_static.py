"""Copy the Pick memory (staticData.global: the news sent in the last 7 days) into n8n/3lach-all-in-one-reel-v5.json,
right before a (re-)import, WITHOUT ever losing the memory of the live v5 workflow.
Rule: the memories of every reel workflow ("(reel)" and "(reel v5)") are MERGED: `sent` = union by url (newest `at`
kept), other keys from the active workflow, else from v5. So a deactivated v5 (re-import step) or the old "(reel)"
can never overwrite what v5 remembers. Read-only on n8n (`n8n export:workflow`). Usage: python3 n8n/refresh_v5_static.py"""
import json, pathlib, subprocess, sys

HERE = pathlib.Path(__file__).resolve().parent
V5 = HERE / "3lach-all-in-one-reel-v5.json"
V6 = HERE / "3lach-all-in-one-reel-v6.json"
CT = "ai-workspace-n8n-1"
V5_NAME = "3lach - All in one (reel v5)"


def _global(w):
    sd = w.get("staticData") or {}
    sd = json.loads(sd) if isinstance(sd, str) else sd
    return dict(sd.get("global") or {})


def merged_memory(workflows):
    """workflows = n8n export list. Returns (global staticData for v5, short description)."""
    reel = [w for w in workflows if w["name"].startswith("3lach - All in one (reel")]
    if not reel:
        raise SystemExit("no reel workflow in n8n")
    active = [w for w in reel if w.get("active")]
    v5 = [w for w in reel if w["name"] == V5_NAME]
    base = (active or v5 or reel)[0]
    g = _global(base)
    by_url = {}
    for w in reel:
        for x in _global(w).get("sent") or []:
            k = x.get("url") or json.dumps(x, sort_keys=True)
            if k not in by_url or (x.get("at") or 0) > (by_url[k].get("at") or 0):
                by_url[k] = x
    if by_url or "sent" in g:
        g["sent"] = sorted(by_url.values(), key=lambda x: x.get("at") or 0)
    src = ", ".join(f"{w['name']}{' (active)' if w.get('active') else ''}: {len(_global(w).get('sent') or [])}" for w in reel)
    return g, f"base {base['name']!r}; sent per workflow -> {src}; merged = {len(g.get('sent') or [])}"


def export_all():
    tmp = "/tmp/3lach-export-live.json"
    subprocess.run(["docker", "exec", CT, "n8n", "export:workflow", "--all", f"--output={tmp}"], check=True, capture_output=True)
    try:
        return json.loads(subprocess.run(["docker", "exec", CT, "cat", tmp], check=True, capture_output=True, text=True).stdout)
    finally:
        subprocess.run(["docker", "exec", CT, "rm", "-f", tmp], capture_output=True)


def write_memory(target, g):
    w = json.loads(target.read_text())
    w["staticData"] = {"global": g}  # only the Pick memory (+ quota counters); schedule-trigger state is rebuilt on activation
    target.write_text(json.dumps(w, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    # --v6: the same merged memory into the v6 JSON (switch v5 -> v6); default: into the v5 JSON (re-import / rollback)
    target = V6 if "--v6" in sys.argv else V5
    g, info = merged_memory(export_all())
    write_memory(target, g)
    print(f"{target.name} staticData.global <-", info)

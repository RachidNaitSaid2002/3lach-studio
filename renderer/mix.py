"""Mix voice + SFX cues, normalize to -14 LUFS (two-pass loudnorm), mux with the silent video.
Usage: python mix.py plan.json voice.wav video.mp4 out.mp4"""
import json, pathlib, re, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
SFX = ROOT / "assets" / "sfx"
SFX_MAP = json.loads((SFX / "map.json").read_text())
SCENE_WHOOSH_LEAD = 0.18  # whoosh peak lands on the whip


def ref_time(lines, r):
    l = lines[r["line"]]
    if r.get("wi") is not None and r["wi"] < len(l["words"]):
        return l["words"][r["wi"]]["s"]
    if not r.get("word"):
        return l["s"]
    for w in l["words"]:
        if r["word"] in w["w"]:
            return w["s"]
    return l["s"]


def scene_starts(plan):
    out = []
    for k, sc in enumerate(plan["scenes"]):
        if k == 0:
            out.append(0.0)
        elif sc.get("start"):
            out.append(ref_time(plan["lines"], sc["start"]))
        else:
            out.append(plan["lines"][sc["lines"][0]]["s"] - 0.12)
    return out


def events(plan):
    ev = []
    for c in plan.get("cues", []):
        if c.get("sfx") in SFX_MAP:
            ev.append((max(0.0, ref_time(plan["lines"], c["at"]) + c.get("offset", 0.0)), c["sfx"]))
    for k, (t, sc) in enumerate(zip(scene_starts(plan), plan["scenes"])):
        if k > 0 and sc["type"] != "EndCard":
            ev.append((max(0.0, t - SCENE_WHOOSH_LEAD), "scene"))
    return sorted(ev)


def run(cmd):
    return subprocess.run(cmd, check=True, capture_output=True, text=True)


def mix(plan_path, voice, video, out):
    plan = json.loads(pathlib.Path(plan_path).read_text())
    dur = plan["duration"]
    ev = events(plan)
    inputs = ["-i", voice]
    parts = [f"[0:a]aresample=48000,aformat=channel_layouts=stereo,apad=whole_dur={dur}[v]"]
    labels = ["[v]"]
    for k, (t, name) in enumerate(ev):
        m = SFX_MAP[name]
        inputs += ["-i", str(SFX / m["file"])]
        ms = int(round(t * 1000))
        parts.append(f"[{k + 1}:a]aresample=48000,aformat=channel_layouts=stereo,volume={m['gain']}dB,adelay={ms}|{ms}[s{k}]")
        labels.append(f"[s{k}]")
    parts.append(f"{''.join(labels)}amix=inputs={len(labels)}:normalize=0:duration=first,atrim=0:{dur}[m]")
    graph = ";".join(parts)
    tmp = pathlib.Path(out).with_suffix(".mix.wav")
    run(["ffmpeg", "-v", "error", "-y", *inputs, "-filter_complex", graph, "-map", "[m]", "-ar", "48000", str(tmp)])
    # two-pass loudnorm
    r = subprocess.run(["ffmpeg", "-v", "info", "-i", str(tmp), "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"],
                       capture_output=True, text=True).stderr
    m = json.loads(re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", r, re.S).group(0))
    ln = (f"loudnorm=I=-14:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
          f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true")
    run(["ffmpeg", "-v", "error", "-y", "-i", video, "-i", str(tmp), "-map", "0:v", "-map", "1:a", "-c:v", "copy",
         "-af", ln + ",aresample=48000", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", out])
    tmp.unlink()
    return ev


if __name__ == "__main__":
    ev = mix(*sys.argv[1:5])
    print(len(ev), "sfx events:", ", ".join(f"{t:.2f}:{n}" for t, n in ev))

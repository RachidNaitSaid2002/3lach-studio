"""Prototype mix: voice (cut to the prototype length) + SFX cues, SFX ducked under the voice (sidechain), -14 LUFS.
Usage: python proto_mix.py <voice.wav> <proto-timeline.json> <video.mp4> <out.mp4>"""
import json, pathlib, re, subprocess, sys

SFX = pathlib.Path(__file__).resolve().parents[1] / "assets" / "sfx"
voice, tlp, video, out = sys.argv[1:5]
tl = json.loads(pathlib.Path(tlp).read_text())
dur = tl["duration"]
inputs = ["-i", voice]
parts = [f"[0:a]atrim=0:{dur},afade=t=out:st={dur - 0.35}:d=0.35,aresample=48000,aformat=channel_layouts=stereo,asplit=2[v][key]"]
labels = []
for k, c in enumerate(tl["cues"]):
    inputs += ["-i", str(SFX / c["sfx"])]
    ms = max(0, int(round(c["t"] * 1000)))
    parts.append(f"[{k + 1}:a]aresample=48000,aformat=channel_layouts=stereo,volume={c.get('gain', -12)}dB,adelay={ms}|{ms}[s{k}]")
    labels.append(f"[s{k}]")
parts.append(f"{''.join(labels)}amix=inputs={len(labels)}:normalize=0:duration=longest,apad=whole_dur={dur}[sfx]")
# duck the SFX while the voice speaks: they never cover it
parts.append("[sfx][key]sidechaincompress=threshold=0.02:ratio=6:attack=5:release=220:makeup=1[duck]")
parts.append(f"[v][duck]amix=inputs=2:normalize=0:duration=first,atrim=0:{dur}[m]")
tmp = pathlib.Path(out).with_suffix(".mix.wav")
subprocess.run(["ffmpeg", "-v", "error", "-y", *inputs, "-filter_complex", ";".join(parts), "-map", "[m]", "-ar", "48000", str(tmp)], check=True)
r = subprocess.run(["ffmpeg", "-v", "info", "-i", str(tmp), "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"], capture_output=True, text=True).stderr
m = json.loads(re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", r, re.S).group(0))
ln = (f"loudnorm=I=-14:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:"
      f"measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true")
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", video, "-i", str(tmp), "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-af", ln + ",aresample=48000",
                "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", out], check=True)
tmp.unlink()
print("mixed", len(tl["cues"]), "cues ->", out)

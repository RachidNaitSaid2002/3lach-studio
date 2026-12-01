"""Word timestamps with faster-whisper on GPU. Usage: python asr.py in.wav out.json"""
import json, os, sys, time, glob, ctypes

# make pip CUDA libs visible to ctranslate2 (no system CUDA installed)
for d in glob.glob(os.path.join(sys.prefix, "lib/python3.12/site-packages/nvidia/*/lib")):
    for so in sorted(glob.glob(d + "/lib*.so*")):
        try: ctypes.CDLL(so, mode=ctypes.RTLD_GLOBAL)
        except OSError: pass

import subprocess
import numpy as np
from faster_whisper import WhisperModel

def load16k(wav):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", wav, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.float32)

MODEL = os.environ.get("WHISPER_MODEL", "deepdml/faster-whisper-large-v3-turbo-ct2")

def transcribe(wav, prompt=None):
    t = time.time()
    m = WhisperModel(MODEL, device="cuda", compute_type="float16", local_files_only=True)
    segs, info = m.transcribe(load16k(wav), language="ar", word_timestamps=True, vad_filter=False,
                              beam_size=5, temperature=0, initial_prompt=prompt)
    words = [{"w": w.word.strip(), "s": round(w.start, 3), "e": round(w.end, 3), "p": round(w.probability, 3)}
             for s in segs for w in s.words]
    del m
    return {"model": MODEL, "secs": round(time.time() - t, 1), "words": words}

if __name__ == "__main__":
    r = transcribe(sys.argv[1], os.environ.get("PROMPT"))
    json.dump(r, open(sys.argv[2], "w"), ensure_ascii=False, indent=1)
    print(r["secs"], "s,", len(r["words"]), "words")
    print(" ".join(w["w"] for w in r["words"]))

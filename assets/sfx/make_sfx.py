"""Synthesize original SFX (no third-party samples). Deterministic (fixed seeds).
Run: renderer/.venv/bin/python assets/sfx/make_sfx.py"""
import json, pathlib
import numpy as np, soundfile as sf

SR = 48000
OUT = pathlib.Path(__file__).parent
t = lambda d: np.arange(int(SR * d)) / SR

def env(n, a=0.002, r=0.2, curve=4.0):
    x = np.arange(n) / SR
    att = np.clip(x / a, 0, 1)
    rel = np.exp(-curve * x / r)
    return att * rel

def noise(n, seed):
    return np.random.default_rng(seed).standard_normal(n)

def lp(x, k):  # one-pole low-pass, k in (0,1]
    y = np.empty_like(x); acc = 0.0
    for i, v in enumerate(x):
        acc += k * (v - acc); y[i] = acc
    return y

def norm(x, peak=0.89):
    x = x - np.mean(x)
    return (x / (np.max(np.abs(x)) + 1e-9) * peak).astype(np.float32)

def fade(x, ms=8):
    n = int(SR * ms / 1000); x[-n:] *= np.linspace(1, 0, n); return x

S = {}

# impact: pitched-down sine thump + noise crack
d = t(0.9); f = 38 + 120 * np.exp(-d * 22)
thump = np.sin(2 * np.pi * np.cumsum(f) / SR) * env(len(d), 0.001, 0.45, 3)
crack = lp(noise(len(d), 1), 0.35) * env(len(d), 0.0005, 0.05, 5) * 0.6
S["impact"] = fade(norm(np.tanh(1.6 * (thump + crack))))

# whoosh: filtered noise swelling and sweeping
d = t(0.55); n = noise(len(d), 2)
sweep = np.concatenate([lp(n[i:i + 480], 0.04 + 0.5 * (i / len(d)) ** 1.5) for i in range(0, len(d), 480)])[: len(d)]
shape = np.sin(np.pi * np.clip(d / 0.55, 0, 1)) ** 2
S["whoosh"] = fade(norm(sweep * shape))

# whip: short, bright whoosh
d = t(0.22); n = noise(len(d), 3)
w = np.concatenate([lp(n[i:i + 240], 0.15 + 0.7 * (i / len(d))) for i in range(0, len(d), 240)])[: len(d)]
S["whip"] = fade(norm(w * np.sin(np.pi * d / 0.22) ** 3))

# pop: quick pitch-up blip
d = t(0.12); f = 500 + 1400 * (1 - np.exp(-d * 60))
S["pop"] = fade(norm(np.sin(2 * np.pi * np.cumsum(f) / SR) * env(len(d), 0.001, 0.05, 4)))

# tick: tiny click (counters, typing)
d = t(0.04)
S["tick"] = fade(norm(np.sin(2 * np.pi * 2600 * d) * env(len(d), 0.0003, 0.012, 5) + 0.3 * noise(len(d), 4) * env(len(d), 0.0002, 0.004, 5), 0.6))

# alert: two-tone beep x2
d = t(0.11); b1 = np.sin(2 * np.pi * 880 * d); b2 = np.sin(2 * np.pi * 660 * d)
gate = env(len(d), 0.004, 0.2, 1.5)
sil = np.zeros(int(SR * 0.05))
S["alert"] = fade(norm(np.concatenate([b1 * gate, sil, b2 * gate, sil, b1 * gate, sil, b2 * gate]) * 0.9))

# ding: bell partials (end card / success)
d = t(1.2)
bell = sum(a * np.sin(2 * np.pi * f * d) * np.exp(-d * k) for f, a, k in [(1046, 1, 3), (2093, 0.5, 5), (2637, 0.35, 6), (3136, 0.2, 8)])
S["ding"] = fade(norm(bell * env(len(d), 0.002, 10, 0.1)))

# glitch: bit-crushed noise bursts
d = t(0.3); g = noise(len(d), 5)
g = np.round(g * 3) / 3
gate = (np.floor(d * 40) % 3 != 1).astype(float)
S["glitch"] = fade(norm(lp(g, 0.6) * gate * env(len(d), 0.001, 0.3, 2), 0.7))

# riser: rising tone + noise into a hit
d = t(1.0); f = 200 + 900 * (d / 1.0) ** 2
r = np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.4 + lp(noise(len(d), 6), 0.2) * 0.6
S["riser"] = fade(norm(r * (d / 1.0) ** 2))

for k, v in S.items():
    sf.write(OUT / f"{k}.wav", v, SR, subtype="PCM_16")

# event -> sound map used by the renderer (gain in dB)
MAP = {
    "hook": {"file": "impact.wav", "gain": -4},
    "scene": {"file": "whoosh.wav", "gain": -10},
    "whip": {"file": "whip.wav", "gain": -8},
    "pop": {"file": "pop.wav", "gain": -12},
    "tick": {"file": "tick.wav", "gain": -16},
    "alert": {"file": "alert.wav", "gain": -14},
    "shock": {"file": "impact.wav", "gain": -8},
    "glitch": {"file": "glitch.wav", "gain": -14},
    "riser": {"file": "riser.wav", "gain": -14},
    "end": {"file": "ding.wav", "gain": -10},
}
(OUT / "map.json").write_text(json.dumps(MAP, indent=2))
print("ok", list(S))

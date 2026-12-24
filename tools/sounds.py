"""Makes the sounds of the app from maths alone, except the thunder and fireworks (see assets/sounds/CREDITS.md). Output: assets/sounds/*.m4a (macOS, uses afconvert)."""
import os, subprocess, tempfile, wave
import numpy as np
SR = 44100
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "sounds")
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)
T = lambda s: np.arange(int(SR * s)) / SR

def save(name, x, peak=0.8):
    x = np.asarray(x, float); x = x / np.abs(x).max() * peak
    n = min(len(x), 400); x[-n:] *= np.linspace(1, 0, n)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f: path = f.name
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x * 32767).astype("<i2").tobytes())
    subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "80000", path, f"{OUT}/{name}.m4a"], check=True)
    os.unlink(path)

def shaped(sec, curve):
    """Noise with the given loudness for each frequency."""
    n = int(SR * sec); f = np.fft.rfftfreq(n, 1 / SR)
    return np.fft.irfft(np.fft.rfft(rng.standard_normal(n)) * curve(np.maximum(f, 1)), n)

def room(x, sec=1.4, wet=0.25):
    tail = shaped(sec, lambda f: 1 / (1 + (f / 3500) ** 2)) * np.exp(-T(sec) * 4.5)
    n = len(x) + len(tail); y = np.fft.irfft(np.fft.rfft(x, n) * np.fft.rfft(tail, n), n)
    out = np.zeros(n); out[:len(x)] = x
    return out + y / np.abs(y).max() * np.abs(x).max() * wet

# Finger on glass.
t = T(0.5); x = sum(a * np.sin(2 * np.pi * f * t) * np.exp(-t * d) for f, a, d in [(1870, 1, 26), (3130, .6, 34), (4710, .4, 48), (240, 1.0, 60)])
save("glass", room(x, 0.8, 0.2), 0.5)
# Wind loop: ends where it starts.
n = 8; w = shaped(n, lambda f: 1 / (1 + (f / 420) ** 2) * (f > 60)); h = shaped(n, lambda f: np.exp(-((f - 900) / 160) ** 2))
t = T(n); save("wind", w / w.std() * (1 + .35 * np.sin(2 * np.pi * t / n * 3)) + .35 * h / h.std() * (.5 + .5 * np.sin(2 * np.pi * t / n * 2)), 0.7)
# The world changes: rising shimmer.
t = T(2.6); x = np.zeros_like(t)
for i, m in enumerate([0, 4, 7, 11, 14, 19, 24]):
    s = int(SR * .11 * i); u = t[:len(t) - s]; f = 523.25 * 2 ** (m / 12)
    x[s:] += (np.sin(2 * np.pi * f * u) + .3 * np.sin(2 * np.pi * f * 2 * u)) * np.exp(-u * 2.2) * (1 - np.exp(-u * 90))
save("shimmer", room(x, 1.8, .5), 0.5)

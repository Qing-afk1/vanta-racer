"""合成一段飞船解体爆炸音，输出 yg-racer/audio/explosion.wav
分层：低频冲击 + 宽带爆裂 + 金属碎片 + 长尾轰鸣，立体声去相关。
"""
from pathlib import Path

import numpy as np
import wave

SR = 44100
DUR = 2.8
N = int(SR * DUR)
T = np.arange(N) / SR
rng = np.random.default_rng(20261207)


def env(t, attack=0.002, decay=0.3, power=1.0):
    a = np.clip(t / attack, 0, 1) if attack > 0 else np.ones_like(t)
    return a * np.exp(-t / decay) ** power


def bandpass(x, lo=None, hi=None, order=4):
    """频域软带通，够用且不引入相位拖尾问题。"""
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    m = np.ones_like(f)
    if lo:
        m *= 1.0 / (1.0 + (lo / np.maximum(f, 1e-9)) ** order)
    if hi:
        m *= 1.0 / (1.0 + (f / hi) ** order)
    return np.fft.irfft(X * m, len(x))


# 1) 低频冲击：90Hz 快速下滑到 32Hz，像舱体被撕开那一下
f = 32 + 58 * np.exp(-T / 0.13)
phase = 2 * np.pi * np.cumsum(f) / SR
sub = np.sin(phase) * env(T, 0.003, 0.42) * 1.0
sub += np.sin(phase * 0.5) * env(T, 0.006, 0.62) * 0.35   # 次低频垫底

# 2) 宽带爆裂：白噪声过 2.6k 低通，200ms 内炸开
crack = bandpass(rng.normal(0, 1, N), lo=90, hi=2600) * env(T, 0.001, 0.26)
crack += bandpass(rng.normal(0, 1, N), lo=400, hi=9000) * env(T, 0.001, 0.09) * 0.55

# 3) 金属碎片：随机短脉冲群，3~7k
debris = np.zeros(N)
for _ in range(260):
    s = int(rng.uniform(0.01, 1.6) * SR)
    L = int(rng.uniform(24, 220))
    if s + L >= N:
        continue
    amp = rng.uniform(0.08, 0.5) * np.exp(-(s / SR) / 1.1)
    burst = rng.normal(0, 1, L) * np.hanning(L)
    debris[s:s + L] += amp * bandpass(burst, lo=2500, hi=7800)
debris *= 0.55

# 4) 长尾轰鸣：远处反射 + 空气震动
rumble = bandpass(rng.normal(0, 1, N), lo=25, hi=220) * env(T, 0.05, 1.15)
rumble += bandpass(rng.normal(0, 1, N), lo=18, hi=90) * env(T, 0.12, 1.6) * 0.6
rumble *= 0.55

mono = sub * 0.95 + crack * 0.8 + debris * 0.7 + rumble * 0.5

# 立体声：左右用不同噪声种子做去相关，碎片的左右位置也稍作偏移
left = mono.copy()
right_noise = bandpass(rng.normal(0, 1, N), lo=120, hi=3200) * env(T, 0.001, 0.2) * 0.45
right = mono + right_noise * 0.5
right = np.roll(right, int(0.0012 * SR)) * 0.96

stereo = np.stack([left, right], axis=1)

# 软削波 + 归一化，避免数字爆音
stereo = np.tanh(stereo * 1.7) / np.tanh(1.7)
stereo /= np.max(np.abs(stereo)) / 0.97

pcm = (stereo * 32767).astype('<i2')
out = Path(__file__).resolve().parent.parent / "audio" / "explosion.wav"
with wave.open(str(out), "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())

print(f"{out}  {out.stat().st_size / 1024:.0f} KB  {DUR}s  {SR}Hz stereo")
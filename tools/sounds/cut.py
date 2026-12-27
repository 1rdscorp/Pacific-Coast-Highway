"""How a recording becomes a sound of the game: cut, cleaned, closed to a loop, and made as loud as all the others. build.py says which.

Sounds are arrays of (samples, channels) at RATE. Loudness is that of ITU-R BS.1770 (LUFS), as `ffmpeg -af ebur128` shows it.
"""
import subprocess

import numpy as np
from scipy import signal

RATE = 48000
QUIET = 1e-12


def dB(power):
    return 10 * np.log10(np.maximum(power, QUIET))


def load(path, start, end):
    """Seconds `start` to `end` of a file, in stereo."""
    out = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(start), "-to", str(end), "-i", str(path), "-f", "f32le", "-ac", "2", "-ar", str(RATE), "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(out, np.float32).reshape(-1, 2).astype(np.float64)


def weighted(x):
    """What the ear makes of the pitches: the two filters of BS.1770 at 48 kHz."""
    shelf = signal.lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], x, axis=0)
    return signal.lfilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], shelf, axis=0)


def windows(x, seconds):
    """Loudness of every piece of so many seconds, LUFS."""
    y = weighted(x) ** 2
    n = min(int(seconds * RATE), len(y))
    total = np.vstack([np.zeros(y.shape[1]), np.cumsum(y, axis=0)])
    return -0.691 + dB(((total[n:] - total[:-n]) / n).sum(axis=1))


def loudness(x):
    """Of something that goes on: the mean of all pieces of 0.4 s that are not much quieter than the rest."""
    all_ = windows(x, 0.4)[::RATE // 10]
    mean = lambda l: dB(np.mean(10 ** (l / 10)))
    loud = all_[all_ > -70]
    return float(mean(loud[loud > mean(loud) - 10]))


def loudest(x):
    """Of something short: its loudest eighth of a second, which is how long the ear takes to notice how loud something is."""
    return float(windows(np.pad(x, ((RATE // 8, RATE // 8), (0, 0))), 0.125).max())


def without(x, noise, over=1.8, floor=0.12):
    """Takes out what sounds all the time, such as an engine that idles. `noise` is a piece where nothing else is to be heard."""
    how = dict(fs=RATE, nperseg=2048, noverlap=1536)
    out = []
    for c in range(x.shape[1]):
        usual = np.sqrt(np.mean(np.abs(signal.stft(noise[:, c], **how)[2]) ** 2, axis=1))[:, None]
        spectrum = signal.stft(x[:, c], **how)[2]
        keep = np.sqrt(np.maximum(1 - (over * usual / np.maximum(np.abs(spectrum), QUIET)) ** 2, floor ** 2))
        keep = signal.convolve2d(keep, np.ones((5, 3)) / 15, "same", "symm")  # without this single pitches would twinkle
        y = signal.istft(spectrum * keep, **how)[1]
        out.append(np.pad(y, (0, max(0, len(x) - len(y))))[:len(x)])
    return np.stack(out, 1)


def filtered(x, recipe):
    for kind, name in (("hp", "highpass"), ("lp", "lowpass")):
        if name in recipe:
            x = signal.sosfiltfilt(signal.butter(2, recipe[name], kind, fs=RATE, output="sos"), x, axis=0)
    for hertz, change, q in recipe.get("equalizer", []):  # [Hz, dB, how narrow]
        a, w = 10 ** (change / 40), 2 * np.pi * hertz / RATE
        s, c = np.sin(w) / (2 * q), np.cos(w)
        x = signal.lfilter(np.array([1 + s * a, -2 * c, 1 - s * a]) / (1 + s / a), np.array([1 + s / a, -2 * c, 1 - s / a]) / (1 + s / a), x, axis=0)
    return x


def steadied(x, share, seconds=0.12, most=20):
    """Takes `share` of its ups and downs out of a sound, as they are over so many seconds: a row of screeches becomes one that goes on. No moment gets louder by more than `most` dB."""
    n = int(seconds * RATE)
    window = np.hanning(n) / np.hanning(n).sum()
    level = dB(signal.fftconvolve(np.pad(np.mean(x ** 2, axis=1), n, "reflect"), window, "same")[n:-n])
    return x * 10 ** (np.minimum((np.median(level) - level) * share, most) / 20)[:, None]


def closed(x, seconds):
    """
    A loop: its end is laid over its beginning for so many seconds. The end is moved by up to 25 ms to where its waves fit best, which matters for a squeal, and the two are mixed by how alike
    they are: noise keeps its power that way, and a tone its height. The length comes out as a whole number of hundredths of a second, which every sample rate can hold.
    """
    n = int(seconds * RATE)
    m = x.mean(axis=1)
    reach = min(int(0.025 * RATE), n // 4)
    head, tail = m[:n], m[len(m) - n - reach:]
    fits = signal.correlate(tail, head, "valid", method="fft")[::-1]
    power = np.cumsum(np.concatenate([[0], tail * tail]))
    alike = fits / np.sqrt((head @ head) * (power[n:] - power[:-n])[::-1] + QUIET)
    back = int(alike[:reach].argmax())
    r = max(0.0, float(alike[back]))
    x = x[:len(x) - back]
    t = np.linspace(0, np.pi / 2, n)[:, None]
    come, go = np.sin(t), np.cos(t)
    body = x[:-n].copy()
    body[:n] = (x[:n] * come + x[-n:] * go) / np.sqrt(1 + 2 * r * come * go)
    return signal.resample(body, round(len(body) / (RATE // 100)) * (RATE // 100), axis=0)


def trimmed(x, before=0.006):
    """Begins just before something is to be heard, or the sound would come late."""
    n = RATE // 500
    level = dB(np.array([np.mean(x[k:k + n] ** 2) for k in range(0, len(x) - n, n)]))
    first = int(np.argmax(level > level.max() - 24))
    return x[max(0, first * n - int(before * RATE)):]


def faded(x, come, go):
    for seconds, end in ((come, slice(None, None, 1)), (go, slice(None, None, -1))):
        n = min(int(seconds * RATE), len(x))
        x[end][:n] *= np.sin(np.linspace(0, np.pi / 2, n))[:, None] ** 2
    return x


def seam(x):
    """How much a loop jumps where it closes, against its ordinary steps: above 1.5 one would hear it."""
    m = x.mean(axis=1)
    return abs(m[0] - m[-1]) / (np.percentile(np.abs(np.diff(m)), 99) + QUIET)

import os
import sys
import time

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

from gesture_system.image_enhance import LowLightEnhancer  # noqa: E402


def dark_frame(level=30, seed=0):
    rng = np.random.default_rng(seed)
    base = np.full((480, 640, 3), level, dtype=np.int16)
    noise = rng.integers(-10, 10, size=base.shape)
    # A brighter "hand" patch in the middle
    base[180:300, 260:380] += 25
    return np.clip(base + noise, 0, 255).astype(np.uint8)


def test_dark_frame_gets_brighter():
    enhancer = LowLightEnhancer()
    frame = dark_frame()
    out = enhancer.enhance(frame)
    assert out.shape == frame.shape and out.dtype == np.uint8
    assert out.mean() > frame.mean() + 30
    assert enhancer.last_gamma < 1.0


def test_contrast_between_hand_and_background_grows():
    enhancer = LowLightEnhancer()
    frame = dark_frame()
    out = enhancer.enhance(frame).astype(float)
    before = frame[180:300, 260:380].mean() - frame[:100, :100].mean()
    after = out[180:300, 260:380].mean() - out[:100, :100].mean()
    assert after > before


def test_bright_frame_untouched():
    enhancer = LowLightEnhancer()
    frame = dark_frame(level=150)
    assert enhancer.enhance(frame) is frame
    assert enhancer.last_gamma == 1.0


def test_fast_enough_for_live_video():
    enhancer = LowLightEnhancer()
    frame = dark_frame()
    enhancer.enhance(frame)
    start = time.perf_counter()
    for _ in range(20):
        enhancer.enhance(frame)
    per_frame_ms = (time.perf_counter() - start) / 20 * 1000
    assert per_frame_ms < 15

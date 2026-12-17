"""
Regression tests for the rule-based gesture classifier.

The fixtures are real MediaPipe hand landmarks taken from labelled photos
(fist, thumbs up, pointing, victory, open palms, OK sign), each with rotated,
mirrored, shrunk and horizontally stretched variants. RIGHT (4 fingers) and
LEFT (3 fingers) have no public photos, so they are built by editing an open
palm's landmarks.

Run from the backend folder:  python -m pytest tests
"""
import json
import os
import sys

import numpy as np
import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

from gesture_system.feature_extractor import FeatureExtractor  # noqa: E402
from gesture_system.gesture_classifier import GestureClassifier  # noqa: E402
from gesture_system.temporal_smoother import TemporalSmoother  # noqa: E402

FIXTURES = os.path.join(os.path.dirname(__file__), 'fixtures', 'hand_photos.json')
with open(FIXTURES) as f:
    SAMPLES = json.load(f)['samples']

# Default min_confidence used by config.yaml and the drone simulator
MIN_CONFIDENCE = 0.7


def classify(landmarks, image_size):
    features = FeatureExtractor().extract_features(np.array(landmarks, dtype=float), image_size=image_size)
    return GestureClassifier().classify(features)


def sample(image, aug='orig', hand=0):
    for s in SAMPLES:
        if s['image'] == image and s['aug'] == aug and s['hand'] == hand:
            return np.array(s['landmarks'], dtype=float), tuple(s['image_size'])
    raise KeyError((image, aug, hand))


@pytest.mark.parametrize('s', SAMPLES, ids=lambda s: f"{s['image']}-{s['aug']}-{s['hand']}")
def test_photo_samples(s):
    gesture, confidence = classify(s['landmarks'], s['image_size'])
    assert gesture == s['truth']
    # The thumbs-up rotated 35 deg leaves the thumb ~66 deg off vertical. It
    # should not be confidently acted on, but every other photo should be.
    if not (s['image'] == 'thumb_up.jpg' and s['aug'] == 'rot+35'):
        assert confidence >= MIN_CONFIDENCE


def test_upright_fist_is_land_not_thumbs_up():
    """Regression: the tucked thumb of an upright fist sits above the wrist,
    which the old rule mistook for thumbs up (14 of 16 fist samples)."""
    for aug in ['orig', 'mirror', 'rot+20', 'rot-20', 'small', 'wide']:
        gesture, confidence = classify(*sample('fist.jpg', aug))
        assert gesture == 'land', aug
        assert confidence >= MIN_CONFIDENCE


def test_tilted_thumbs_up_is_not_confident():
    gesture, confidence = classify(*sample('thumb_up.jpg', 'rot+35'))
    assert confidence < MIN_CONFIDENCE


def test_aspect_ratio_does_not_change_result():
    """The same hand on a stretched frame should classify the same way."""
    for image in ['fist.jpg', 'thumb_up.jpg', 'victory.jpg', 'pointing_up.jpg']:
        assert classify(*sample(image, 'wide'))[0] == classify(*sample(image, 'orig'))[0]


# --- Synthetic poses built from an open palm -------------------------------

WRIST, THUMB_MCP, THUMB_IP, THUMB_TIP = 0, 2, 3, 4
INDEX_MCP, MIDDLE_MCP, RING_MCP = 5, 9, 13
PINKY_MCP, PINKY_PIP, PINKY_DIP, PINKY_TIP = 17, 18, 19, 20


def open_palm():
    landmarks, size = sample('left_hands.jpg', 'orig', 0)
    assert classify(landmarks, size)[0] == 'stop'
    return landmarks, size


def tuck_thumb(landmarks, amount=1.0):
    """Fold the thumb across the palm. amount=1 fully tucked, 0 unchanged."""
    out = landmarks.copy()
    tucked_tip = (out[MIDDLE_MCP] + out[RING_MCP]) / 2
    tucked_ip = (out[INDEX_MCP] + tucked_tip) / 2
    out[THUMB_TIP] = landmarks[THUMB_TIP] + amount * (tucked_tip - landmarks[THUMB_TIP])
    out[THUMB_IP] = landmarks[THUMB_IP] + amount * (tucked_ip - landmarks[THUMB_IP])
    return out


def curl_pinky(landmarks):
    """Fold the pinky so its tip comes back down near its knuckle."""
    out = landmarks.copy()
    mcp, pip = out[PINKY_MCP], out[PINKY_PIP]
    out[PINKY_TIP] = mcp + (out[WRIST] - mcp) * 0.15
    out[PINKY_DIP] = (pip + out[PINKY_TIP]) / 2
    return out


def test_four_fingers_thumb_tucked_is_right():
    landmarks, size = open_palm()
    gesture, confidence = classify(tuck_thumb(landmarks), size)
    assert gesture == 'right'
    assert confidence >= MIN_CONFIDENCE


def test_three_fingers_is_left():
    landmarks, size = open_palm()
    gesture, confidence = classify(curl_pinky(tuck_thumb(landmarks)), size)
    assert gesture == 'left'
    assert confidence >= MIN_CONFIDENCE


def test_half_tucked_thumb_is_not_confident():
    """A thumb between 'out' (STOP = take-off) and 'tucked' (RIGHT) must not be
    confident either way: it is the most safety-critical decision."""
    landmarks, size = open_palm()
    low_confidence_seen = False
    for amount in np.linspace(0.0, 1.0, 21):
        gesture, confidence = classify(tuck_thumb(landmarks, amount), size)
        assert gesture in ('stop', 'right')
        if confidence < MIN_CONFIDENCE:
            low_confidence_seen = True
    assert low_confidence_seen


def test_smoother_ignores_low_confidence_frames():
    smoother = TemporalSmoother(min_confidence=MIN_CONFIDENCE, consistency_frames=3, cooldown_time=0.0)
    for _ in range(10):
        gesture, _, is_new = smoother.update('stop', 0.6)
        assert gesture is None and not is_new
    results = [smoother.update('stop', 0.95) for _ in range(3)]
    assert results[-1][0] == 'stop'
    assert sum(is_new for _, _, is_new in results) == 1  # fires exactly once


def test_sensitivity_preset_from_config():
    smoother = TemporalSmoother()
    smoother.adjust_sensitivity('high', {'min_confidence': 0.65, 'consistency_frames': 2, 'cooldown_time': 0.1})
    assert (smoother.min_confidence, smoother.consistency_frames, smoother.cooldown_time) == (0.65, 2, 0.1)

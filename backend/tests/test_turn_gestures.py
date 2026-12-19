import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

from gesture_system.gesture_classifier import GestureClassifier  # noqa: E402


def features(thumb, index, middle, ring, pinky):
    return {
        'finger_scores': [thumb, index, middle, ring, pinky],
        'finger_distances': {'thumb_index_distance': 1.0},
        'palm_size': 1.0,
        'finger_reach': [1.2, 1.2, 1.2, 1.2, 1.2],
        'thumb_vector': {'x': 1.0, 'y': 0.0, 'z': 0.0},
    }


def test_rock_sign_turns_right():
    gesture, conf = GestureClassifier().classify(features(0.0, 1.0, 0.0, 0.0, 1.0))
    assert gesture == 'turn_right' and conf >= 0.9


def test_pinky_only_turns_left_with_or_without_thumb():
    for thumb in (0.0, 1.0):
        gesture, _ = GestureClassifier().classify(features(thumb, 0.0, 0.0, 0.0, 1.0))
        assert gesture == 'turn_left'


def test_existing_poses_unchanged():
    c = GestureClassifier()
    assert c.classify(features(0.0, 1.0, 0.0, 0.0, 0.0))[0] == 'go_forward'
    assert c.classify(features(0.0, 1.0, 1.0, 1.0, 0.0))[0] == 'left'
    assert c.classify(features(0.0, 1.0, 1.0, 1.0, 1.0))[0] == 'right'

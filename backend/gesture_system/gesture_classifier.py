"""
Rule-Based Gesture Classifier
Uses hand geometry and features to accurately classify gestures.

Redesigned around FINGER-COUNT poses instead of thumb-direction poses.
MediaPipe determines how many (and which) fingers are extended very reliably,
whereas discriminating the *angle* a thumb points is fragile. Counting fingers
removes the ambiguity that made forward/back/left/right constantly get confused.
"""
import numpy as np
from typing import Optional, Tuple, Dict
import logging

class GestureClassifier:
    """
    Classify gestures using precise geometric rules.
    Optimized for reliability with distinct, count-based hand poses.

    Gesture Definitions (finger-count based):
    - STOP:       Open palm 🖐  (all 5 fingers extended)
    - LAND:       Fist ✊       (all fingers closed)
    - GO_FORWARD: 1 finger ☝️   (index only)
    - BACK:       2 fingers ✌️  (index + middle)
    - LEFT:       3 fingers 🤟  (index + middle + ring)
    - RIGHT:      4 fingers 🖖  (index + middle + ring + pinky, thumb tucked)
    - UP:         Thumbs up 👍  (thumb only, pointing up)
    - DOWN:       Thumbs down 👎 (thumb only, pointing down)
    - RESET:      OK sign 👌    (thumb + index pinch, other three extended)
    - TURN_LEFT:  Pinky 🤙      (pinky only; thumb may be out, a shaka)
    - TURN_RIGHT: Rock 🤘       (index + pinky, middle and ring curled)
    """
    
    UP = 'up'                    # Thumbs up (other fingers closed)
    DOWN = 'down'                # Thumbs down (other fingers closed)
    BACK = 'back'                # 2 fingers (index + middle)
    GO_FORWARD = 'go_forward'    # 1 finger (index)
    LAND = 'land'                # Fist (thumb tucked)
    STOP = 'stop'                # Open palm (all 5 fingers extended)
    LEFT = 'left'                # 3 fingers (index + middle + ring)
    RIGHT = 'right'              # 4 fingers, thumb tucked
    RESET = 'reset'              # OK sign (thumb + index circle)
    TURN_LEFT = 'turn_left'      # Pinky only / shaka (pinky + thumb)
    TURN_RIGHT = 'turn_right'    # Rock sign (index + pinky)

    # Thumb-tip to index-tip distance (palm lengths) below which it's a pinch
    PINCH_RATIO = 0.45
    # Middle/ring/pinky must all reach at least this far in an OK sign; a fist
    # curls them back to ~0.7, while an OK sign keeps them out at >= ~1.15
    OK_MIN_REACH = 1.0
    # |y| of the thumb's own direction: below the low end it points sideways,
    # above the high end it points clearly up/down
    THUMB_VERTICAL_RAMP = (0.4, 0.7)

    def __init__(self):
        """Initialize gesture classifier"""
        self.gesture_labels = {
            0: self.UP,
            1: self.DOWN,
            2: self.BACK,
            3: self.GO_FORWARD,
            4: self.LAND,
            5: self.STOP,
            6: self.LEFT,
            7: self.RIGHT,
            8: self.RESET,
            9: self.TURN_LEFT,
            10: self.TURN_RIGHT,
        }
        
        # Reverse mapping
        self.gesture_ids = {v: k for k, v in self.gesture_labels.items()}
        
        # Classification statistics
        self.classification_counts = {gesture: 0 for gesture in self.gesture_labels.values()}
        
        logging.info("GestureClassifier initialized with 11 precise gestures")
    
    def classify(self, features: Dict) -> Tuple[Optional[str], float]:
        """
        Classify gesture based on extracted features using count-based rules.

        Strategy: identify WHICH fingers are extended (a very reliable MediaPipe
        signal) and map distinct poses to commands. The thumb's pointing
        direction only separates thumbs-up from thumbs-down, and only once the
        thumb is confirmed to be out of the fist.

        Confidence is no longer a fixed number: each finger has a graded score
        (0 = curled, 1 = extended), and the confidence reflects how clear-cut
        the least certain finger is. A half-bent finger or a thumb in between
        tucked and out gives a low confidence, which the temporal smoother's
        min_confidence then rejects instead of firing a command.

        Args:
            features: Dictionary of extracted hand features

        Returns:
            Tuple of (gesture_name, confidence)
        """
        thumb_s, index_s, middle_s, ring_s, pinky_s = features['finger_scores']
        thumb_out = thumb_s >= 0.5
        index_ext, middle_ext, ring_ext, pinky_ext = (
            s >= 0.5 for s in (index_s, middle_s, ring_s, pinky_s))
        finger_certainty = [self._certainty(s) for s in (index_s, middle_s, ring_s, pinky_s)]

        palm_size = features.get('palm_size', 0.0) or 1e-6
        pinch_ratio = features['finger_distances'].get('thumb_index_distance', 1.0) / palm_size

        # Priority order: most specific / distinct poses first.

        # 1. RESET (OK sign) - thumb & index pinched into a circle, other three
        #    out. Checked first because the three raised fingers would otherwise
        #    look like a partial LEFT pose. A fist also brings the thumb tip
        #    near the index tip, so the other three must actually reach out.
        #    Their reach is used rather than "extended", because in an OK sign
        #    they are often relaxed and bent at the PIP joint.
        other_reach = min(features['finger_reach'][1:])
        if pinch_ratio < self.PINCH_RATIO and not index_ext and other_reach > self.OK_MIN_REACH:
            confidence = self._confidence(
                self._ramp(self.PINCH_RATIO - pinch_ratio, 0.0, 0.10),
                self._ramp(other_reach, self.OK_MIN_REACH, self.OK_MIN_REACH + 0.10))
            return self._result(self.RESET, confidence)

        # 2. Four fingers up -> the thumb decides STOP vs RIGHT:
        #      - thumb ALSO out  = all 5 fingers  = STOP (open palm)
        #      - thumb tucked in = only 4 fingers = RIGHT
        #    The thumb's certainty counts, so a thumb half-way between the two
        #    gives a low confidence rather than a coin-flip take-off.
        if index_ext and middle_ext and ring_ext and pinky_ext:
            confidence = self._confidence(*finger_certainty, self._certainty(thumb_s))
            return self._result(self.STOP if thumb_out else self.RIGHT, confidence)

        # 3. Closed hand (no fingers up) -> UP / DOWN / LAND.
        #    UP/DOWN need the thumb to be clearly OUT of the fist and pointing
        #    up or down along its own axis. Previously only the wrist->thumb
        #    direction was checked, and in an upright fist the tucked thumb sits
        #    above the wrist, so a fist (LAND) was read as thumbs up.
        if not (index_ext or middle_ext or ring_ext or pinky_ext):
            if thumb_out:
                thumb_y = features['thumb_vector']['y']  # <0 up, >0 down (image coords)
                vertical = self._ramp(abs(thumb_y), *self.THUMB_VERTICAL_RAMP)
                if abs(thumb_y) < self.THUMB_VERTICAL_RAMP[0]:
                    return None, 0.0  # thumb out sideways: not a defined gesture
                confidence = self._confidence(*finger_certainty, self._certainty(thumb_s), vertical)
                return self._result(self.UP if thumb_y < 0 else self.DOWN, confidence)
            confidence = self._confidence(*finger_certainty, self._certainty(thumb_s))
            return self._result(self.LAND, confidence)

        # 4. Finger-count movement poses (thumb state ignored for tolerance).
        confidence = self._confidence(*finger_certainty)
        # 1 finger (index) -> FORWARD
        if index_ext and not middle_ext and not ring_ext and not pinky_ext:
            return self._result(self.GO_FORWARD, confidence)

        # 2 fingers (index + middle) -> BACK
        if index_ext and middle_ext and not ring_ext and not pinky_ext:
            return self._result(self.BACK, confidence)

        # 3 fingers (index + middle + ring) -> LEFT
        if index_ext and middle_ext and ring_ext and not pinky_ext:
            return self._result(self.LEFT, confidence)

        # Rock sign (index + pinky, middle and ring curled) -> TURN RIGHT
        if index_ext and not middle_ext and not ring_ext and pinky_ext:
            return self._result(self.TURN_RIGHT, confidence)

        # Pinky only (thumb either way, so a shaka 🤙 works too) -> TURN LEFT
        if not index_ext and not middle_ext and not ring_ext and pinky_ext:
            return self._result(self.TURN_LEFT, confidence)

        # No clear gesture detected
        return None, 0.0

    @staticmethod
    def _ramp(value: float, low: float, high: float) -> float:
        """Map value linearly onto 0..1 between low and high (clamped)."""
        return float(np.clip((value - low) / (high - low), 0.0, 1.0))

    @staticmethod
    def _certainty(score: float) -> float:
        """How far a 0..1 finger score is from the undecided midpoint (0..1)."""
        return abs(2.0 * score - 1.0)

    @staticmethod
    def _confidence(*certainties: float) -> float:
        """Confidence 0.5..1.0, set by the least certain signal."""
        return 0.5 + 0.5 * min(certainties)

    def _result(self, gesture: str, confidence: float) -> Tuple[str, float]:
        self._update_count(gesture)
        return gesture, round(float(confidence), 3)

    def _update_count(self, gesture: str):
        """Update classification statistics"""
        if gesture in self.classification_counts:
            self.classification_counts[gesture] += 1
    
    def get_gesture_description(self, gesture: str) -> str:
        """Get human-readable description of gesture"""
        descriptions = {
            self.UP: "👍 Up - Thumbs up - Increase altitude",
            self.DOWN: "👎 Down - Thumbs down - Decrease altitude",
            self.BACK: "✌️ Back - 2 fingers (index + middle) - Move backward",
            self.GO_FORWARD: "☝️ Go Forward - 1 finger (index up) - Move forward",
            self.LAND: "✊ Land - Fist (all fingers closed) - Land drone",
            self.STOP: "🖐 Stop - Open palm (all 5 fingers) - Hover/Stop",
            self.LEFT: "🤟 Left - 3 fingers (index + middle + ring) - Move left",
            self.RIGHT: "🖖 Right - 4 fingers (no thumb) - Move right",
            self.RESET: "👌 Reset - OK sign (thumb + index circle) - Reset drone position",
            self.TURN_LEFT: "🤙 Turn left - Pinky only (thumb optional) - Rotate left",
            self.TURN_RIGHT: "🤘 Turn right - Rock sign (index + pinky) - Rotate right",
        }
        return descriptions.get(gesture, "Unknown gesture")
    
    def get_all_gestures(self) -> Dict:
        """Get all available gestures with descriptions"""
        return {
            gesture: self.get_gesture_description(gesture)
            for gesture in self.gesture_labels.values()
        }
    
    def get_stats(self) -> Dict:
        """Get classification statistics"""
        total = sum(self.classification_counts.values())
        stats = {
            'total_classifications': total,
            'gesture_counts': self.classification_counts.copy()
        }
        
        if total > 0:
            stats['gesture_percentages'] = {
                gesture: (count / total * 100)
                for gesture, count in self.classification_counts.items()
            }
        
        return stats
    
    def reset_stats(self):
        """Reset classification statistics"""
        self.classification_counts = {gesture: 0 for gesture in self.gesture_labels.values()}

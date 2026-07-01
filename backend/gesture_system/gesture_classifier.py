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
    """
    
    UP = 'up'                    # Index finger up (other fingers closed)
    DOWN = 'down'                # Index finger down (other fingers closed)
    BACK = 'back'                # Thumbs down
    GO_FORWARD = 'go_forward'    # Thumbs up
    LAND = 'land'                # OK sign (thumb + index circle)
    STOP = 'stop'                # Open palm (all fingers extended)
    LEFT = 'left'                # Thumb pointing left
    RIGHT = 'right'              # Thumb pointing right
    RESET = 'reset'              # Peace sign (index + middle up)
    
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
            8: self.RESET
        }
        
        # Reverse mapping
        self.gesture_ids = {v: k for k, v in self.gesture_labels.items()}
        
        # Classification statistics
        self.classification_counts = {gesture: 0 for gesture in self.gesture_labels.values()}
        
        logging.info("GestureClassifier initialized with 9 precise gestures")
    
    def classify(self, features: Dict) -> Tuple[Optional[str], float]:
        """
        Classify gesture based on extracted features using count-based rules.

        Strategy: identify WHICH fingers are extended (a very reliable MediaPipe
        signal) and map distinct poses to commands. Thumb direction is only used
        to separate thumbs-up from thumbs-down; it is never used to tell the four
        movement commands apart (that was the old, fragile design).

        Args:
            features: Dictionary of extracted hand features

        Returns:
            Tuple of (gesture_name, confidence)
        """
        fingers_extended = features['fingers_extended']
        thumb_direction = features.get('thumb_direction', {'x': 0, 'y': 0, 'z': 0})
        finger_distances = features['finger_distances']
        palm_size = features.get('palm_size', 0.0) or 1e-6

        # Individual finger states [thumb, index, middle, ring, pinky]
        thumb_ext, index_ext, middle_ext, ring_ext, pinky_ext = fingers_extended
        non_thumb_count = sum([index_ext, middle_ext, ring_ext, pinky_ext])

        thumb_x = thumb_direction['x']
        thumb_y = thumb_direction['y']  # <0 pointing up, >0 pointing down (image coords)

        # Scale-invariant ratio: dividing by palm size makes the pinch threshold
        # work whether the hand is close to or far from the camera.
        thumb_index_ratio = finger_distances.get('thumb_index_distance', 1.0) / palm_size

        # Priority order: most specific / distinct poses first.

        # 1. RESET (👌 OK sign) - thumb & index pinched into a circle, other 3 out.
        #    Checked first because the three extended fingers would otherwise look
        #    like the "3 fingers" LEFT pose.
        if thumb_index_ratio < 0.55 and middle_ext and ring_ext and pinky_ext and not index_ext:
            self._update_count(self.RESET)
            return self.RESET, 0.95

        # 2. Four fingers up -> the thumb decides STOP vs RIGHT:
        #      - thumb ALSO out  = all 5 fingers  = STOP (open palm)
        #      - thumb tucked in = only 4 fingers = RIGHT
        if index_ext and middle_ext and ring_ext and pinky_ext:
            if thumb_ext:
                self._update_count(self.STOP)         # 🖐 Open palm (5 fingers)
                return self.STOP, 0.96
            self._update_count(self.RIGHT)            # 🖖 4 fingers, thumb tucked
            return self.RIGHT, 0.94

        # 3. Closed hand (no fingers up) -> UP / DOWN / LAND, decided by the
        #    thumb's pointing direction rather than the (unreliable) thumb-extended
        #    flag. This is what made thumbs-up/down misfire before.
        if non_thumb_count == 0:
            if thumb_y < -0.30 and abs(thumb_y) > abs(thumb_x):
                self._update_count(self.UP)           # 👍 Thumbs up
                return self.UP, 0.95
            if thumb_y > 0.30 and abs(thumb_y) > abs(thumb_x):
                self._update_count(self.DOWN)         # 👎 Thumbs down
                return self.DOWN, 0.95
            self._update_count(self.LAND)             # ✊ Fist
            return self.LAND, 0.94

        # 4. Finger-count movement poses (thumb state ignored for tolerance).
        # 1 finger (index) -> FORWARD
        if index_ext and not middle_ext and not ring_ext and not pinky_ext:
            self._update_count(self.GO_FORWARD)
            return self.GO_FORWARD, 0.94

        # 2 fingers (index + middle) -> BACK
        if index_ext and middle_ext and not ring_ext and not pinky_ext:
            self._update_count(self.BACK)
            return self.BACK, 0.94

        # 3 fingers (index + middle + ring) -> LEFT
        if index_ext and middle_ext and ring_ext and not pinky_ext:
            self._update_count(self.LEFT)
            return self.LEFT, 0.94

        # No clear gesture detected
        return None, 0.0
    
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
            self.RESET: "👌 Reset - OK sign (thumb + index circle) - Reset drone position"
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

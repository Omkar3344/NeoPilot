"""
Low-light enhancement for the hand camera.

In a dim room a webcam gives a dark, low-contrast picture and MediaPipe
misses or misreads fingers. Before hand tracking, a dark frame is lifted
with a gamma curve (brightens shadows without blowing out highlights) and
local contrast is restored with CLAHE on the lightness channel only, so
colours stay natural. Bright frames are passed through untouched.
"""
import cv2
import numpy as np


class LowLightEnhancer:
    def __init__(self, target_brightness: float = 115.0, dark_threshold: float = 100.0,
                 clip_limit: float = 2.0, tile_grid: int = 8):
        """
        Args:
            target_brightness: mean lightness (0-255) a dark frame is lifted toward
            dark_threshold: frames with mean lightness below this get enhanced
            clip_limit / tile_grid: CLAHE settings
        """
        self.target = target_brightness
        self.threshold = dark_threshold
        self.clahe = cv2.createCLAHE(clipLimit=clip_limit, tileGridSize=(tile_grid, tile_grid))
        self.last_brightness = None
        self.last_gamma = 1.0
        self._lut_gamma = None
        self._lut = None

    def _gamma_lut(self, gamma: float) -> np.ndarray:
        # Reuse the lookup table while gamma barely changes (cheap per frame)
        if self._lut is None or abs(gamma - self._lut_gamma) > 0.02:
            x = np.arange(256, dtype=np.float32) / 255.0
            self._lut = np.clip((x ** gamma) * 255.0, 0, 255).astype(np.uint8)
            self._lut_gamma = gamma
        return self._lut

    def enhance(self, frame: np.ndarray) -> np.ndarray:
        """Return a brightened copy of a dark BGR frame, or the frame itself."""
        lab = cv2.cvtColor(frame, cv2.COLOR_BGR2LAB)
        lightness = lab[:, :, 0]
        brightness = float(lightness.mean())
        self.last_brightness = brightness

        if brightness >= self.threshold:
            self.last_gamma = 1.0
            return frame

        # gamma < 1 brightens: pick it so the mean moves toward the target
        mean = max(brightness, 1.0) / 255.0
        gamma = float(np.clip(np.log(self.target / 255.0) / np.log(mean), 0.35, 1.0))
        self.last_gamma = gamma

        lightness = cv2.LUT(lightness, self._gamma_lut(gamma))
        lab[:, :, 0] = self.clahe.apply(lightness)
        return cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)

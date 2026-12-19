# NeoPilot: gesture system and 3D environment notes

This file explains how the gesture system and the 3D scene work today and why they are built that way. For setup and running, see [README.md](README.md).

It replaces an older version of this file that described thumb-direction gestures (STOP vs GO_FORWARD told apart by finger spread). That design was dropped because it confused gestures too often.

## 1. Gesture recognition

### No trained model

Gestures are recognised by rules in `backend/gesture_system/`. There is no TensorFlow model and no `best_gesture_model.h5`. Each frame goes through:

1. `hand_detector.py`: MediaPipe Hands returns 21 landmarks for one hand.
2. `feature_extractor.py`: turns the landmarks into features. The important ones are a graded score per finger (0 = curled, 1 = extended), each finger's reach measured in palm lengths, the thumb-to-index distance, the palm size, and the thumb's own direction.
3. `gesture_classifier.py`: maps the features to a gesture and a confidence.
4. `temporal_smoother.py`: only lets a gesture through once it has been seen for `consistency_frames` frames at or above `min_confidence`, with a `cooldown_time` between different gestures.
5. `gesture_pipeline.py`: runs the steps above and draws the landmarks onto the frame sent to the browser.

### Why finger counts

MediaPipe is very reliable at telling which fingers are extended, and unreliable at telling which way a thumb points. So most commands are a number of raised fingers. The thumb's direction is only used to tell thumbs up from thumbs down, and only once the thumb is clearly out of the fist.

The classifier checks poses in this order, most specific first:

| Order | Pose | Gesture |
|---|---|---|
| 1 | Thumb and index pinched, middle, ring and pinky reaching out | `reset` (OK sign) |
| 2 | Index, middle, ring and pinky out, thumb out | `stop` (open palm) |
| 2 | Index, middle, ring and pinky out, thumb tucked | `right` |
| 3 | No fingers out, thumb out and pointing up | `up` |
| 3 | No fingers out, thumb out and pointing down | `down` |
| 3 | No fingers out, thumb tucked | `land` (fist) |
| 4 | Index only | `go_forward` |
| 4 | Index + middle | `back` |
| 4 | Index + middle + ring | `left` |

A thumb pointing sideways out of a fist is deliberately not a gesture.

### Confidence

Confidence is computed from how clear-cut the least certain finger is, not a fixed number per gesture. A half-bent finger, or a thumb halfway between tucked and out, gives a low confidence, and the smoother rejects it instead of firing a command. Both the smoother and `DroneSimulator.execute_gesture_command` require 0.7.

Thresholds that are easy to tune are class constants in `gesture_classifier.py`:

- `PINCH_RATIO = 0.45`: thumb-to-index distance, in palm lengths, that counts as a pinch.
- `OK_MIN_REACH = 1.0`: how far middle, ring and pinky must reach in an OK sign. A fist curls them back to about 0.7, so this stops a fist being read as `reset`.
- `THUMB_VERTICAL_RAMP = (0.4, 0.7)`: below 0.4 the thumb is sideways, above 0.7 it is clearly up or down.

### Regression tests

`backend/tests/test_gesture_classifier.py` runs the extractor, classifier and smoother on real MediaPipe landmarks from labelled photos (`tests/fixtures/hand_photos.json`), plus rotated, mirrored, shrunk and stretched copies. `left` and `right` are built by editing an open palm. The tests also pin down past bugs: an upright fist read as thumbs up, a tilted thumbs up getting high confidence, and a half-tucked thumb flipping between `stop` and `right`.

```bash
cd backend
python -m pytest tests
```

Run them after changing any threshold.

## 2. Drone movement

### Axes

The backend and Three.js use the same coordinates, so `DroneModel.jsx` places the drone at `[x, y, z]` with no swapping:

```
X: left (-) / right (+)
Y: down (-) / up (+), i.e. altitude
Z: back (-) / forward (+)
```

### Physics

`drone_simulator.py` moves the drone with velocity, acceleration and drag instead of fixed steps:

- Forward and back follow the drone's heading. Left and right strafe sideways rather than rotate.
- The body tilts (pitch and roll, up to 22°) toward the direction of travel and eases back when it stops.
- The drone can't go below the ground, and `down` is ignored at ground level.
- `stop` takes off to 2 m when landed and hovers when flying. `land` drops to the ground and clears all movement.
- Gesture control is exclusive: a new movement gesture replaces the old one, so you can change direction without showing `stop` first. Keyboard control adds directions together, so `W` + `A` moves diagonally, and releasing a key calls `POST /drone/stop/{direction}`.
- The UI speed slider sets a multiplier that scales top speed, acceleration and turn rate together.

## 3. 3D environment

All of this lives in `frontend/src`.

### Drone model

`components/DroneModel.jsx`, with `components/drone/droneGeometry.js` and `droneTextures.js`, builds a realistic quadcopter procedurally: body, arms, motors, spinning propellers, a camera gimbal and generated textures. Nothing is loaded from a model file.

### Two scenes

A header button switches between:

- **Grid scene** (default): dark ground, a grid with 1-unit cells and 5-unit sections, and `StudioEnvironment.jsx`, a soft-box reflection rig built from glowing panels and rendered once into a cube map, so the metal and glass look right. It needs no download, so it works offline.
- **Realistic scene**: an HDR sky (`public/bloem_field_sunrise_2k.exr`) for lighting and reflections, and `Scenery.jsx`, a landscape scattered with a fixed random seed so it looks the same every run, with a clear area around the drone.

The realistic scene also gets bloom, vignette and anti-aliasing post-processing.

### Camera modes

`CameraRig` in `App.jsx` has five modes: `default`, `chase`, `first-person` (from the drone's gimbal), `cinematic` and `top-down`. The camera follows the drone smoothly and never drops below 1.5 m outside first-person view.

### Flight HUD

`components/hud/FlightHUD.jsx` and `instruments.jsx` draw a game-style HUD over the 3D view: speed, altitude, climb rate, heading, battery, the flight trail and callouts for events such as take-off and landing. It only reads the telemetry the app already receives and works out the rest (climb rate, trail) in the browser.

### Axis guides

`components/DebugAxes.jsx` draws red, green and blue X, Y and Z arrows with LEFT, RIGHT, FORWARD, BACK and UP labels. They are hidden by default because they clutter the view. Turn them on with the header button or the `G` key; the choice is saved in `localStorage`. The labels use drei's `<Text>`, which fetches its font from a CDN, so they need an internet connection.

## 4. Troubleshooting

- **Two gestures get confused**: watch the confidence in the UI. Low values mean a finger is half bent. Tune the constants above, then run the tests.
- **Drone moves the wrong way**: check the axes with `G`. Backend and frontend should both use `[x, y, z]` as above.
- **Scene is blank**: check the browser console for WebGL or Three.js errors. The realistic scene also needs the `.exr` file in `frontend/public`.

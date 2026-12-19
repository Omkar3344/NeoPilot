# 🛸 NeoPilot

> Fly a simulated 3D drone with hand gestures from your webcam.

NeoPilot is a local web app. A Python backend reads your webcam, finds your hand with MediaPipe, works out which gesture you are making with a set of geometric rules, and drives a drone simulator. A React frontend shows the camera feed, a 3D drone scene and a flight HUD, and talks to the backend over a WebSocket.

There is **no machine learning model to train or download**. Earlier versions used a TensorFlow model (`best_gesture_model.h5`); that is gone. Gestures are now recognised by counting which fingers are extended, which needs no training data and works the same on every machine.

## Features

- **9 gestures**, recognised from finger counts (see the table below), with a graded confidence score and temporal smoothing so a half-made gesture doesn't fire a command.
- **Drone physics**: velocity, acceleration, drag, banking on turns, a ground floor, battery drain and flight telemetry.
- **Keyboard control** as an alternative to gestures.
- **3D scene** (React Three Fiber): a procedurally modelled quadcopter, a grid "studio" scene or a realistic HDR landscape with post-processing, five camera modes, and optional X/Y/Z axis guides.
- **Flight HUD** over the 3D view: speed, altitude, climb rate, heading, battery, trail and event callouts.
- **Laptop or phone camera**: switch to a phone running an IP-webcam app from the UI.
- **Regression tests** for the gesture classifier, built from real MediaPipe landmarks.

## Gestures

Hold the gesture steady, palm toward the camera, in good light.

| Gesture | Hand pose | Drone action |
|---|---|---|
| 🖐 `stop` | Open palm, all 5 fingers out | Take off when landed, hover when flying |
| ✊ `land` | Fist, all fingers closed | Land |
| ☝️ `go_forward` | Index finger only | Move forward |
| ✌️ `back` | Index + middle | Move backward |
| 🤟 `left` | Index + middle + ring | Strafe left |
| 🖖 `right` | Four fingers, thumb tucked in | Strafe right |
| 👍 `up` | Thumbs up | Climb |
| 👎 `down` | Thumbs down | Descend |
| 👌 `reset` | OK sign (thumb and index touching, other three out) | Reset the drone |

A movement gesture keeps the drone moving in that direction until you show another gesture. Show `stop` to hover. Commands only fire at a confidence of 0.7 or higher.

### Keyboard controls

| Key | Action |
|---|---|
| `W` / `↑` | Forward |
| `S` / `↓` | Back |
| `A` / `←` | Left |
| `D` / `→` | Right |
| `Z` | Up |
| `X` | Down |
| `Space` | Take off / hover |
| `L` | Land |
| `G` | Show or hide the axis guides |

Keys can be combined (for example `W` + `A`), and a movement stops when you release its key.

## Requirements

- **Python 3.11 or 3.12.** The backend needs MediaPipe's legacy `mp.solutions.hands` API, which was removed in MediaPipe 0.10.30, so `requirements.txt` pins `mediapipe>=0.10.14,<0.10.30`. Those versions have no wheels for Python 3.13, so `pip install` fails there.
- **Node.js 18 or newer** and npm (Vite 5 needs Node 18+).
- A **webcam**, or a phone running an IP-webcam app on the same network.
- **Windows for the laptop webcam.** `main.py` opens the webcam with OpenCV's DirectShow backend (`cv2.CAP_DSHOW`), which only exists on Windows. On macOS and Linux the laptop camera fails to open; the phone camera and keyboard control still work.

## Project structure

```
NeoPilot/
├── backend/
│   ├── main.py                  # FastAPI app: REST endpoints, /ws stream, camera handling
│   ├── drone_simulator.py       # Drone physics, commands and telemetry
│   ├── config.yaml              # Detection, smoothing, sensitivity and camera settings
│   ├── requirements.txt
│   ├── start_backend.bat        # Windows: create venv, install, run
│   ├── gesture_system/
│   │   ├── hand_detector.py     # MediaPipe hand landmarks
│   │   ├── feature_extractor.py # Finger scores, reach, distances, thumb direction
│   │   ├── gesture_classifier.py# Rule-based, finger-count classifier
│   │   ├── temporal_smoother.py # Consistency window, cooldown, min confidence
│   │   └── gesture_pipeline.py  # Ties the above together per frame
│   └── tests/
│       ├── test_gesture_classifier.py
│       └── fixtures/hand_photos.json   # Real MediaPipe landmarks from labelled photos
└── frontend/
    ├── public/bloem_field_sunrise_2k.exr   # HDR sky for the realistic scene
    ├── start_frontend.bat       # Windows: install and run
    └── src/
        ├── App.jsx              # Layout, WebSocket, keyboard control, 3D canvas, camera rig
        └── components/
            ├── DroneModel.jsx, drone/      # Procedural quadcopter geometry and textures
            ├── hud/                         # Flight HUD and instruments
            ├── Scenery.jsx                  # Realistic landscape
            ├── StudioEnvironment.jsx        # Reflections for the grid scene
            ├── DebugAxes.jsx                # X/Y/Z guides
            ├── WebcamFeed.jsx, TelemetryPanel.jsx, GestureGuide.jsx, FlightControls.jsx
```

## Running the app

Start the backend first, then the frontend, then open http://localhost:5173 and allow camera access if asked.

### 1. Backend

**Windows, one step:**

```bat
cd backend
start_backend.bat
```

The script creates a `myenv` virtual environment with Python 3.12 (`py -3.12`), installs the requirements and starts the server.

**Any platform, by hand:**

```bash
cd backend
python3.12 -m venv myenv          # or python3.11; on Windows: py -3.12 -m venv myenv
source myenv/bin/activate         # Windows: myenv\Scripts\activate
pip install -r requirements.txt
python main.py
```

The backend runs at http://127.0.0.1:8001 with auto-reload on `.py` and `.yaml` changes. Interactive API docs are at http://127.0.0.1:8001/docs. If no camera can be opened, the server still starts and logs an error; you can still fly with the keyboard or switch to a phone camera from the UI.

### 2. Frontend

**Windows, one step:**

```bat
cd frontend
start_frontend.bat
```

**Any platform:**

```bash
cd frontend
npm install
npm run dev
```

Other scripts: `npm run build` (production build into `dist/`), `npm run preview`, `npm run lint`.

The frontend expects the backend at `127.0.0.1:8001`, and the backend only accepts browser requests from `localhost:5173` / `127.0.0.1:5173` (CORS). If you change either port, update `App.jsx` and the CORS list in `main.py`.

### 3. Tests

The tests cover the gesture classifier and smoother. They don't need a camera.

```bash
cd backend
source myenv/bin/activate         # Windows: myenv\Scripts\activate
python -m pytest tests
```

The fixtures are real MediaPipe landmarks from labelled hand photos, each with rotated, mirrored, shrunk and stretched variants. There are no public photos for `left` and `right`, so those are built by editing an open palm's landmarks. Run the tests after changing any threshold in `gesture_classifier.py` or `feature_extractor.py`.

## Configuration

`backend/config.yaml` holds the tunable settings:

- `hand_detection`: MediaPipe detection and tracking confidence, model complexity.
- `gesture_classification.min_confidence`: the confidence a gesture needs (default 0.7).
- `temporal_smoothing`: how many consistent frames a gesture needs (`consistency_frames`), the `cooldown_time` between different gestures, and history length.
- `sensitivity`: `low`, `medium` and `high` presets, which can also be switched at runtime with `POST /sensitivity/{level}`.
- `camera`: laptop device id and resolution, and the phone stream path (`/video`, the IP Webcam app default).

Drone physics (top speed, acceleration, drag, tilt, turn rate) are constants in `DroneSimulator.__init__` in `drone_simulator.py`. The speed slider in the UI scales them together through `POST /drone/speed`.

Gesture thresholds (`PINCH_RATIO`, `OK_MIN_REACH`, `THUMB_VERTICAL_RAMP`) are class constants in `gesture_classifier.py`.

### Using a phone camera

Install an IP-webcam app on your phone (for example "IP Webcam" on Android), start its server, and enter the phone's `ip:port` (such as `192.168.1.100:8080`) in the camera dialog in the app. The phone and computer must be on the same network.

## API

All endpoints are on http://127.0.0.1:8001.

| Method | Path | Purpose |
|---|---|---|
| GET | `/` | Health check |
| GET | `/drone/status` | Position, rotation, speed, altitude, battery, flight time, distance |
| POST | `/drone/reset` | Reset the drone |
| POST | `/drone/command` | Body `{"command": "<gesture name>"}`, as used by keyboard control |
| POST | `/drone/stop/{direction}` | Stop one movement direction (key released) |
| POST | `/drone/speed?multiplier=1.0` | Set the speed multiplier |
| GET | `/gestures` | All gestures and their descriptions |
| GET | `/stats` | Detection and performance statistics |
| POST | `/sensitivity/{low\|medium\|high}` | Switch sensitivity preset |
| GET | `/camera/status` | Current camera source and whether it is open |
| POST | `/camera/switch?source=laptop` or `?source=phone&ip_address=...` | Change camera source |
| WS | `/ws` | Live stream (below) |

Each WebSocket message from the server looks like this:

```json
{
  "frame": "<base64 JPEG with hand landmarks drawn>",
  "gesture": { "name": "go_forward", "confidence": 0.91 },
  "drone_status": { "position": {"x": 0, "y": 2, "z": 1.4}, "is_flying": true, "...": "..." },
  "timestamp": 1734627600.0
}
```

### Coordinate system

The backend and the 3D scene use the same axes: **X** is left (−) / right (+), **Y** is altitude, and **Z** is back (−) / forward (+). Press `G` in the app to see them.

## Troubleshooting

- **`pip install` can't find mediapipe**: you are on Python 3.13 or newer. Create the venv with Python 3.11 or 3.12.
- **`AttributeError` about `mp.solutions`, or NumPy errors at startup**: a MediaPipe 0.10.30+ or NumPy 2 got installed. Reinstall with `pip install -r requirements.txt` in a clean venv.
- **No camera feed**: check that no other app is using the webcam, and try another `device_id` in `config.yaml`. On macOS and Linux the laptop camera won't open because of the DirectShow backend (see Requirements); use a phone camera there.
- **Gestures flicker or don't fire**: improve the lighting, keep your palm facing the camera and your whole hand in frame, or try the `low` sensitivity preset. The confidence shown in the UI tells you how clear-cut the pose is.
- **Frontend can't connect**: make sure the backend is running on port 8001 and you opened the app on port 5173.
- **Axis labels missing**: drei's `<Text>` loads its font from a CDN, so the axis labels need an internet connection.

## Privacy

Everything runs on your machine. The backend binds to `127.0.0.1`, camera frames are only sent to your local browser, and nothing is stored.

## License

Educational use. See the repository owner for other uses.

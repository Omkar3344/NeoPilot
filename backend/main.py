from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
from pydantic import BaseModel
import cv2
import asyncio
import logging
import base64
import copy
import threading
import time
from typing import List
import yaml

from gesture_system.gesture_pipeline import GesturePipeline
from gesture_system.image_enhance import LowLightEnhancer
from drone_simulator import DroneSimulator

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Global instances
gesture_pipeline = None
drone_simulator = DroneSimulator()
camera = None
connected_clients: List[WebSocket] = []
config = None
camera_source = "laptop"  # "laptop" or "phone"
phone_camera_url = None

# Update rates. The drone's physics and the status stream run on their own
# clocks so the 3D drone moves smoothly even when the camera and hand
# tracking are slow (a dim room can drop a webcam to a few frames a second).
PHYSICS_HZ = 60
STATUS_HZ = 30

# The simulator is touched by the physics task, the capture thread (gesture
# commands) and the REST endpoints (keyboard), so every access takes this lock.
sim_lock = threading.Lock()
# Guards swapping the camera object against the capture thread reading it.
camera_lock = threading.Lock()

# Latest result from the capture thread, shared by every connected client.
latest_lock = threading.Lock()
latest = {
    "frame": None,
    "frame_id": 0,
    "gesture": {"name": None, "confidence": 0.0},
    "error": None,
}
capture_stop = threading.Event()
capture_thread = None


def drone_status_snapshot():
    """A deep copy of the drone status, safe to serialize outside the lock."""
    with sim_lock:
        return copy.deepcopy(drone_simulator.get_status())

# Load configuration
def load_config():
    global config
    try:
        with open('config.yaml', 'r') as f:
            config = yaml.safe_load(f)
        logger.info("Configuration loaded successfully")
    except Exception as e:
        logger.warning(f"Could not load config.yaml: {e}. Using defaults.")
        config = {
            'hand_detection': {
                'min_detection_confidence': 0.8,
                'min_tracking_confidence': 0.7
            },
            'gesture_classification': {
                'min_confidence': 0.7
            },
            'temporal_smoothing': {
                'consistency_frames': 5,
                'cooldown_time': 0.5
            },
            'visualization': {
                'enable': True
            }
        }
    return config

# Initialize camera based on source
def initialize_camera(source="laptop", ip_address=None):
    with camera_lock:
        return _initialize_camera_locked(source, ip_address)


def _initialize_camera_locked(source="laptop", ip_address=None):
    global camera, camera_source, phone_camera_url

    # Release existing camera if any
    if camera is not None:
        camera.release()
        camera = None
        # Small delay to ensure proper release
        time.sleep(0.1)
    
    try:
        if source == "laptop":
            # Use laptop camera with optimized settings
            device_id = config.get('camera', {}).get('laptop', {}).get('device_id', 0)
            camera = cv2.VideoCapture(device_id, cv2.CAP_DSHOW)  # DirectShow for Windows - faster
            
            # Set properties BEFORE opening to avoid lag
            camera.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
            camera.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
            camera.set(cv2.CAP_PROP_FPS, 30)
            camera.set(cv2.CAP_PROP_BUFFERSIZE, 1)  # Minimal buffer
            camera.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc('M', 'J', 'P', 'G'))  # MJPEG codec - faster
            
            camera_source = "laptop"
            logger.info("Laptop camera initialized with optimized settings")
        elif source == "phone" and ip_address:
            # Use phone camera via IP Webcam with optimized settings
            stream_path = config.get('camera', {}).get('phone', {}).get('stream_path', '/video')
            phone_camera_url = f"http://{ip_address}{stream_path}"
            
            # Use FFMPEG backend for better network streaming
            camera = cv2.VideoCapture(phone_camera_url, cv2.CAP_FFMPEG)
            
            # Optimize for network streaming
            camera.set(cv2.CAP_PROP_BUFFERSIZE, 1)  # Minimal buffer - critical for reducing lag
            camera.set(cv2.CAP_PROP_FPS, 30)
            
            camera_source = "phone"
            logger.info(f"Phone camera initialized with FFMPEG: {phone_camera_url}")
        else:
            raise ValueError(f"Invalid camera source: {source}")
        
        # Verify camera opened
        if not camera.isOpened():
            raise Exception(f"Failed to open {source} camera")
        
        # Warm up camera - grab and discard first few frames (often corrupted)
        for _ in range(5):
            camera.grab()
        
        logger.info(f"Camera warmed up and ready: {source}")
        return True
    except Exception as e:
        logger.error(f"Error initializing {source} camera: {e}")
        camera = None
        return False

# Initialize camera and gesture pipeline
def initialize_systems():
    global gesture_pipeline, camera, config, camera_source
    
    try:
        # Load configuration
        config = load_config()
        
        # Initialize gesture pipeline with improved detection system
        gesture_pipeline = GesturePipeline(
            min_detection_confidence=config['hand_detection']['min_detection_confidence'],
            min_tracking_confidence=config['hand_detection']['min_tracking_confidence'],
            min_gesture_confidence=config['gesture_classification']['min_confidence'],
            consistency_frames=config['temporal_smoothing']['consistency_frames'],
            cooldown_time=config['temporal_smoothing']['cooldown_time'],
            enable_visualization=config['visualization']['enable'],
            model_complexity=config['hand_detection'].get('model_complexity', 1),
            sensitivity_presets=config.get('sensitivity')
        )
        logger.info("Improved gesture pipeline initialized successfully")
        
        # Initialize camera based on config
        default_source = config.get('camera', {}).get('default_source', 'laptop')
        camera_source = default_source
        initialize_camera(default_source)
        
    except Exception as e:
        logger.error(f"Error initializing systems: {e}")
        raise e

def capture_loop():
    """
    Background thread: read the camera, run hand tracking, act on new
    gestures and publish the latest annotated frame. One thread serves every
    client, so opening a second browser tab no longer halves the frame rate,
    and the slow work stays off the event loop.
    """
    frame_id = 0
    fps_frames = 0
    fps_start = time.time()
    encode_params = [cv2.IMWRITE_JPEG_QUALITY, 80]
    boost = (config or {}).get('camera', {}).get('low_light_boost', True)
    enhancer = LowLightEnhancer() if boost else None

    while not capture_stop.is_set():
        with camera_lock:
            cam = camera
            if cam is None or not cam.isOpened():
                ok, frame, error = False, None, "Camera not available"
            else:
                ok, frame = cam.read()
                error = None if ok else "Failed to capture frame"

        if not ok:
            with latest_lock:
                latest["error"] = error
                latest["gesture"] = {"name": None, "confidence": 0.0}
            time.sleep(0.05)
            continue

        frame = cv2.flip(frame, 1)

        # Lift dark frames so hand tracking sees the fingers in a dim room
        if enhancer is not None:
            try:
                frame = enhancer.enhance(frame)
            except Exception as e:
                logger.error(f"Low-light enhancement failed: {e}")

        gesture_name, confidence, is_new_gesture = None, 0.0, False
        if gesture_pipeline is not None:
            try:
                gesture_name, confidence, is_new_gesture, frame = gesture_pipeline.process_frame(frame)
            except Exception as e:
                logger.error(f"Error in gesture detection: {e}")

        if gesture_name and is_new_gesture:
            logger.info(f"Executing command for new gesture: {gesture_name} (confidence: {confidence:.2f})")
            with sim_lock:
                drone_simulator.execute_gesture_command(gesture_name, confidence, exclusive=True)

        height, width = frame.shape[:2]
        if width > 640:
            scale = 640 / width
            frame = cv2.resize(frame, (640, int(height * scale)), interpolation=cv2.INTER_LINEAR)
        _, buffer = cv2.imencode('.jpg', frame, encode_params)
        frame_base64 = base64.b64encode(buffer.tobytes()).decode('utf-8')

        frame_id += 1
        with latest_lock:
            latest["frame"] = frame_base64
            latest["frame_id"] = frame_id
            latest["gesture"] = {"name": gesture_name, "confidence": confidence}
            latest["error"] = None

        fps_frames += 1
        if fps_frames >= 100:
            now = time.time()
            light = ""
            if enhancer is not None and enhancer.last_brightness is not None:
                light = f", brightness {enhancer.last_brightness:.0f}/255, gamma {enhancer.last_gamma:.2f}"
            logger.info(f"Camera / hand tracking FPS: {fps_frames / (now - fps_start):.1f}{light}")
            fps_frames, fps_start = 0, now


async def physics_loop():
    """Advance the drone simulation at a steady rate, independent of the camera."""
    interval = 1.0 / PHYSICS_HZ
    while True:
        with sim_lock:
            drone_simulator.update_physics()
        await asyncio.sleep(interval)


def cleanup_systems():
    """Cleanup systems on shutdown"""
    global camera, gesture_pipeline
    capture_stop.set()
    if capture_thread is not None:
        capture_thread.join(timeout=2.0)
    if camera:
        camera.release()
    if gesture_pipeline:
        gesture_pipeline.close()
    cv2.destroyAllWindows()
    logger.info("Systems cleaned up successfully")

@asynccontextmanager
async def lifespan(app: FastAPI):
    global capture_thread
    # Startup
    initialize_systems()
    capture_stop.clear()
    capture_thread = threading.Thread(target=capture_loop, name="capture", daemon=True)
    capture_thread.start()
    physics_task = asyncio.create_task(physics_loop())
    yield
    # Shutdown
    physics_task.cancel()
    cleanup_systems()

# Initialize FastAPI app with lifespan
app = FastAPI(
    title="NeoPilot",
    description="Real-time ML-based hand gesture recognition for drone control",
    version="1.0.0",
    lifespan=lifespan
)

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],  # Vite dev server
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
async def root():
    """Health check endpoint"""
    return {
        "message": "NeoPilot API",
        "status": "active",
        "endpoints": {
            "websocket": "/ws",
            "drone_status": "/drone/status",
            "drone_reset": "/drone/reset"
        }
    }

@app.get("/drone/status")
async def get_drone_status():
    """Get current drone status"""
    return drone_status_snapshot()

@app.post("/drone/reset")
async def reset_drone():
    """Reset drone to initial state"""
    with sim_lock:
        return copy.deepcopy(drone_simulator.reset())

@app.get("/gestures")
async def get_available_gestures():
    """Get list of all available gestures with descriptions"""
    if gesture_pipeline is None:
        raise HTTPException(status_code=503, detail="Gesture system not initialized")
    return gesture_pipeline.get_all_gestures()

@app.get("/stats")
async def get_statistics():
    """Get performance and detection statistics"""
    if gesture_pipeline is None:
        raise HTTPException(status_code=503, detail="Gesture system not initialized")
    return gesture_pipeline.get_statistics()

@app.post("/sensitivity/{level}")
async def set_sensitivity(level: str):
    """
    Set gesture detection sensitivity
    Levels: low (stable), medium (balanced), high (responsive)
    """
    if gesture_pipeline is None:
        raise HTTPException(status_code=503, detail="Gesture system not initialized")
    
    if level not in ['low', 'medium', 'high']:
        raise HTTPException(status_code=400, detail="Invalid sensitivity level")
    
    gesture_pipeline.adjust_sensitivity(level)
    return {"message": f"Sensitivity set to {level}", "level": level}

class DroneCommand(BaseModel):
    command: str

@app.post("/drone/command")
async def execute_drone_command(cmd: DroneCommand):
    """
    Execute a drone command via keyboard input
    Accepts commands: "go_forward", "back", "left", "right", "up", "down",
    "turn_left", "turn_right", "stop", "land", "reset"
    """
    valid_commands = ["go_forward", "back", "left", "right", "up", "down",
                      "turn_left", "turn_right", "stop", "land", "reset"]
    command = cmd.command
    
    if command not in valid_commands:
        raise HTTPException(
            status_code=400, 
            detail=f"Invalid command. Valid commands are: {', '.join(valid_commands)}"
        )
    
    # Handle reset command specially
    if command == "reset":
        with sim_lock:
            result = copy.deepcopy(drone_simulator.reset())
        logger.info(f"Drone reset via command")
        return result
    
    # Execute command with confidence 1.0 (keyboard input is reliable)
    with sim_lock:
        result = copy.deepcopy(drone_simulator.execute_gesture_command(command, confidence=1.0))
    logger.info(f"Keyboard command executed: {command}")
    
    return result

class KnockBack(BaseModel):
    x: float
    y: float = 0.0
    z: float

@app.post("/drone/knockback")
async def knock_back_drone(hit: KnockBack):
    """
    Game mode collision: bounce the drone away from the obstacle it hit.
    The vector points from the obstacle toward the drone.
    """
    with sim_lock:
        return copy.deepcopy(drone_simulator.knock_back(hit.x, hit.y, hit.z))

@app.post("/drone/stop/{direction}")
async def stop_drone_movement(direction: str):
    """
    Stop movement in a specific direction
    Accepts: "go_forward", "back", "left", "right", "up", "down"
    """
    valid_directions = ["go_forward", "back", "left", "right", "up", "down", "turn_left", "turn_right"]
    if direction not in valid_directions:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid direction. Valid directions are: {', '.join(valid_directions)}"
        )
    
    with sim_lock:
        drone_simulator.stop_movement(direction)
    return {"message": f"Stopped movement: {direction}", **drone_status_snapshot()}

@app.post("/drone/speed")
async def set_drone_speed(multiplier: float):
    """
    Set the global drone speed multiplier.
    Typical values: 0.5 (slow), 1.0 (normal), 1.75 (fast), 2.5 (turbo).
    """
    with sim_lock:
        result = copy.deepcopy(drone_simulator.set_speed_multiplier(multiplier))
    logger.info(f"Speed multiplier set to {multiplier}x")
    return {"message": f"Speed set to {result['speed_multiplier']}x", **result}

@app.get("/camera/status")
async def get_camera_status():
    """Get current camera source and status"""
    global camera_source, phone_camera_url
    return {
        "source": camera_source,
        "is_connected": camera is not None and camera.isOpened(),
        "phone_url": phone_camera_url if camera_source == "phone" else None
    }

@app.post("/camera/switch")
async def switch_camera(source: str, ip_address: str = None):
    """
    Switch camera source between laptop and phone
    
    Args:
        source: "laptop" or "phone"
        ip_address: Required for phone camera (e.g., "192.168.1.100:8080")
    """
    if source not in ['laptop', 'phone']:
        raise HTTPException(status_code=400, detail="Invalid camera source. Use 'laptop' or 'phone'")
    
    if source == "phone" and not ip_address:
        raise HTTPException(status_code=400, detail="IP address required for phone camera")
    
    success = initialize_camera(source, ip_address)
    
    if success:
        return {
            "message": f"Switched to {source} camera",
            "source": camera_source,
            "is_connected": camera is not None and camera.isOpened()
        }
    else:
        raise HTTPException(status_code=500, detail=f"Failed to initialize {source} camera")

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    """
    WebSocket stream for the UI. Drone status goes out at a steady STATUS_HZ
    so the 3D drone moves smoothly; a camera frame is attached only when the
    capture thread has produced a new one.
    """
    await websocket.accept()
    connected_clients.append(websocket)
    logger.info(f"Client connected. Total clients: {len(connected_clients)}")

    interval = 1.0 / STATUS_HZ
    last_frame_id = -1

    try:
        while True:
            tick_start = time.time()

            with latest_lock:
                frame_id = latest["frame_id"]
                frame = latest["frame"]
                gesture = dict(latest["gesture"])
                error = latest["error"]

            message = {
                "drone_status": drone_status_snapshot(),
                "gesture": gesture,
                "timestamp": time.time(),
            }
            if frame is not None and frame_id != last_frame_id:
                message["frame"] = frame
                last_frame_id = frame_id
            if error:
                message["error"] = error

            await websocket.send_json(message)

            elapsed = time.time() - tick_start
            await asyncio.sleep(max(0.001, interval - elapsed))

    except WebSocketDisconnect:
        logger.info("Client disconnected")
    except Exception as e:
        logger.error(f"WebSocket error: {e}")
    finally:
        if websocket in connected_clients:
            connected_clients.remove(websocket)
        logger.info(f"Client removed. Total clients: {len(connected_clients)}")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "main:app",
        host="127.0.0.1",
        port=8001,
        reload=True,
        reload_includes=["*.py", "*.yaml"],
        reload_excludes=["__pycache__", "*.pyc", "venv"],
        log_level="info",
        use_colors=True,
        access_log=False  # Disable access logs for better performance
    )

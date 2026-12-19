import React, { useState, useEffect, useRef } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera, Grid, Line, Environment } from '@react-three/drei';
import { motion, useDragControls } from 'framer-motion';
import * as THREE from 'three';
import { EffectComposer, Bloom, Vignette, SMAA } from '@react-three/postprocessing';
import DroneModel from './components/DroneModel';
import Scenery from './components/Scenery';
import StudioEnvironment from './components/StudioEnvironment';
import FlightHUD from './components/hud/FlightHUD';
import DebugAxes from './components/DebugAxes';
import WebcamFeed from './components/WebcamFeed';
import TelemetryPanel from './components/TelemetryPanel';
import GestureGuide from './components/GestureGuide';
import FlightControls from './components/FlightControls';
import GameWorld from './components/game/GameWorld';
import GameHUD from './components/game/GameHUD';
import useGame from './components/game/useGame';
import { sound } from './audio/sound';
import {
  Volume2,
  VolumeX,
  Video,
  VideoOff,
  Activity,
  Gamepad2,
  Keyboard,
  Hand,
  Minimize2,
  Move,
  Axis3d,
  RotateCcw,
  X,
  Laptop,
  Smartphone,
} from 'lucide-react';

// Drone speed presets exposed in the UI
const SPEED_LEVELS = [
  { label: 'Slow', value: 0.5 },
  { label: 'Normal', value: 1.0 },
  { label: 'Fast', value: 1.75 },
  { label: 'Turbo', value: 2.5 },
];

const VIEW_OPTIONS = [
  { value: 'default', label: 'Follow', title: 'Camera follows the drone from above and behind' },
  { value: 'chase', label: 'Chase', title: 'Camera sits right behind the drone' },
  { value: 'first-person', label: 'FPV', title: "Pilot's view from the drone's camera" },
  { value: 'top-down', label: 'Top', title: 'Look straight down on the drone' },
  { value: 'cinematic', label: 'Orbit', title: 'Slow cinematic orbit around the drone' },
  { value: 'free', label: 'Free', title: 'Move the camera yourself with the mouse' },
];

/**
 * Main sun light. Follows the drone so its shadow (and nearby obstacles'
 * shadows) stay sharp wherever it flies, not just around the home pad.
 */
function SunLight({ target, ...props }) {
  const light = useRef();
  useFrame(() => {
    if (!light.current) return;
    const [x, y, z] = target;
    light.current.position.set(x + 20, y + 25, z + 15);
    light.current.target.position.set(x, y, z);
    light.current.target.updateMatrixWorld();
  });
  return <directionalLight ref={light} castShadow {...props} />;
}

const SCENE_OPTIONS = [
  { value: 'grid', label: 'Grid', title: 'Simple grid floor' },
  { value: 'game', label: 'Game', title: 'Game mode: realistic outdoor world with a ring course and obstacles' },
];

const SIDEBAR_TABS = [
  { id: 'telemetry', label: 'Flight', icon: Activity },
  { id: 'gestures', label: 'Gestures', icon: Hand },
  { id: 'keys', label: 'Keyboard', icon: Keyboard },
];

/** Labelled pill group: one option is always selected. */
function Segmented({ label, value, onChange, options }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">{label}</span>
      <div className="flex rounded-lg bg-slate-900/80 p-0.5 ring-1 ring-white/5">
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button
              key={o.value}
              onClick={() => onChange(o.value)}
              title={o.title}
              aria-pressed={active}
              className={`h-7 rounded-md px-2.5 text-xs font-medium ${
                active ? 'bg-slate-700 text-white shadow-sm ring-1 ring-white/10' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Square icon button that shows whether its feature is on. */
function IconToggle({ active, onClick, title, children }) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={active}
      className={`grid h-8 w-8 place-items-center rounded-lg border ${
        active ? 'border-cyan-400/30 bg-cyan-400/10 text-cyan-300' : 'border-white/10 bg-white/5 text-slate-400 hover:text-slate-200'
      }`}
    >
      {children}
    </button>
  );
}

// Camera Follow Component - Enhanced with multiple camera modes
function CameraRig({ dronePosition, follow, cameraMode, droneRotation }) {
  const { camera } = useThree();
  const targetPosition = useRef(new THREE.Vector3(0, 6.5, -13));
  const targetLookAt = useRef(new THREE.Vector3(0, 0, 0));
  const smoothedLookAt = useRef(new THREE.Vector3(0, 0, 0));
  const prevCameraMode = useRef(cameraMode);
  const transitionProgress = useRef(1.0);
  
  useFrame((state, delta) => {
    if (follow && dronePosition) {
      // Detect camera mode change for smooth transition
      if (prevCameraMode.current !== cameraMode) {
        transitionProgress.current = 0;
        prevCameraMode.current = cameraMode;
      }
      transitionProgress.current = Math.min(1.0, transitionProgress.current + delta * 2);
      
      const yawRad = (droneRotation?.yaw || 0) * Math.PI / 180;
      const pitchRad = (droneRotation?.pitch || 0) * Math.PI / 180;
      
      let baseOffset;
      let lookAtOffset = new THREE.Vector3(0, 0, 0);
      let lerpSpeed;
      
      // Calculate camera position based on mode
      switch (cameraMode) {
        case 'first-person':
          // FPV: Camera at front of drone where camera gimbal is, looking forward
          // Position camera at the front camera location (matching DroneModel gimbal position)
          const fpvForwardOffset = 1.2; // In front of drone (where camera gimbal is at z=0.7 + lens offset)
          const fpvHeight = 0.0; // Slightly below drone center (gimbal is at y=-0.15)
          
          // Calculate forward direction based on drone's yaw
          baseOffset = new THREE.Vector3(
            Math.sin(yawRad) * fpvForwardOffset,
            fpvHeight,
            Math.cos(yawRad) * fpvForwardOffset
          );
          
          // Look far ahead in the direction the drone is facing
          const lookDistance = 50;
          lookAtOffset = new THREE.Vector3(
            Math.sin(yawRad) * lookDistance,
            -Math.sin(pitchRad) * lookDistance * 0.5, // Slight pitch influence
            Math.cos(yawRad) * lookDistance
          );
          lerpSpeed = 0.5; // Very responsive for FPV
          break;
          
        case 'chase':
          // Chase camera: Behind and above the drone, following its direction
          const chaseDistance = 10;
          const chaseHeight = 4;
          const chaseLookAhead = 5;
          
          // Position camera behind the drone based on yaw
          baseOffset = new THREE.Vector3(
            -Math.sin(yawRad) * chaseDistance,
            chaseHeight,
            -Math.cos(yawRad) * chaseDistance
          );
          
          // Look slightly ahead of the drone
          lookAtOffset = new THREE.Vector3(
            Math.sin(yawRad) * chaseLookAhead,
            0,
            Math.cos(yawRad) * chaseLookAhead
          );
          lerpSpeed = 0.08; // Smooth chase following
          break;
          
        case 'cinematic':
          // Smooth orbiting camera with dynamic angles
          const orbitRadius = 18;
          const orbitAngle = state.clock.elapsedTime * 0.2; // Slower orbit
          const orbitHeight = 10 + Math.sin(state.clock.elapsedTime * 0.3) * 3;
          baseOffset = new THREE.Vector3(
            Math.cos(orbitAngle) * orbitRadius,
            orbitHeight,
            Math.sin(orbitAngle) * orbitRadius
          );
          lookAtOffset = new THREE.Vector3(0, 1, 0); // Look slightly above drone center
          lerpSpeed = 0.03; // Very slow for smooth cinematic
          break;
          
        case 'top-down':
          // Directly above drone with slight offset for better view
          baseOffset = new THREE.Vector3(0, 25, 0.1);
          lookAtOffset = new THREE.Vector3(0, 0, 0);
          lerpSpeed = 0.1;
          break;
          
        case 'default':
        default:
          // Follow: straight behind the drone and a little higher than Chase,
          // looking ahead past it so you can see what's in front. Forward flies
          // away from you and left/right match the screen.
          const followDistance = 13;
          const followHeight = 6.5;
          const followLookAhead = 8;
          baseOffset = new THREE.Vector3(
            -Math.sin(yawRad) * followDistance,
            followHeight,
            -Math.cos(yawRad) * followDistance
          );
          lookAtOffset = new THREE.Vector3(
            Math.sin(yawRad) * followLookAhead,
            0.5,
            Math.cos(yawRad) * followLookAhead
          );
          lerpSpeed = 0.06;
          break;
      }
      
      // Calculate target camera position
      targetPosition.current.set(
        dronePosition[0] + baseOffset.x,
        dronePosition[1] + baseOffset.y,
        dronePosition[2] + baseOffset.z
      );
      
      // Calculate look-at target
      targetLookAt.current.set(
        dronePosition[0] + lookAtOffset.x,
        dronePosition[1] + lookAtOffset.y,
        dronePosition[2] + lookAtOffset.z
      );
      
      // Ground constraints (except FPV which can be at drone level)
      if (cameraMode !== 'first-person') {
        if (targetPosition.current.y < 2.0) {
          targetPosition.current.y = 2.0;
        }
      } else {
        // For FPV, allow camera to be at drone altitude but not below ground
        if (targetPosition.current.y < 0.5) {
          targetPosition.current.y = 0.5;
        }
      }
      
      // Apply position interpolation with frame-rate independent smoothing
      const smoothFactor = 1 - Math.pow(1 - lerpSpeed, delta * 60);
      camera.position.lerp(targetPosition.current, smoothFactor);
      
      // Keep camera above ground
      if (cameraMode !== 'first-person' && camera.position.y < 1.5) {
        camera.position.y = 1.5;
      }
      
      // Smooth look-at interpolation
      const lookAtSmooth = cameraMode === 'first-person' ? 0.4 : lerpSpeed * 1.5;
      const lookAtFactor = 1 - Math.pow(1 - lookAtSmooth, delta * 60);
      smoothedLookAt.current.lerp(targetLookAt.current, lookAtFactor);
      camera.lookAt(smoothedLookAt.current);
    }
  });
  
  return null;
}

function App() {
  const [wsConnection, setWsConnection] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [droneData, setDroneData] = useState({
    position: { x: 0, y: 0, z: 0 },
    rotation: { pitch: 0, yaw: 0, roll: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    is_flying: false,
    battery_level: 100,
    speed: 0,
    altitude: 0,
    total_distance: 0,
    flight_time: 0
  });
  const [currentGesture, setCurrentGesture] = useState(null);
  const [webcamFrame, setWebcamFrame] = useState(null);
  const [showWebcam, setShowWebcam] = useState(true);
  const [cameraFollow, setCameraFollow] = useState(true);
  const [cameraMode, setCameraMode] = useState('default');
  const [activeTab, setActiveTab] = useState('telemetry');
  const [cameraSource, setCameraSource] = useState('laptop');
  const [phoneIpAddress, setPhoneIpAddress] = useState('');
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [realisticBackground, setRealisticBackground] = useState(false);
  const [isCameraDetached, setIsCameraDetached] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState(1.0);
  // Developer axis guides: hidden by default, choice remembered between visits
  const [showAxes, setShowAxes] = useState(() => {
    try { return localStorage.getItem('neopilot.showAxes') === '1'; } catch { return false; }
  });

  useEffect(() => {
    try { localStorage.setItem('neopilot.showAxes', showAxes ? '1' : '0'); } catch { /* storage unavailable */ }
  }, [showAxes]);

  // G toggles the axis guides (ignored while typing in a text field)
  useEffect(() => {
    const onKey = (event) => {
      const tag = event.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || event.target?.isContentEditable) return;
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'g' || event.key === 'G') setShowAxes((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const wsRef = useRef(null);
  const pressedKeysRef = useRef(new Set());
  const cameraDragControls = useDragControls();

  // WebSocket connection
  useEffect(() => {
    const connectWebSocket = () => {
      try {
        const ws = new WebSocket('ws://127.0.0.1:8001/ws');
        
        ws.onopen = () => {
          console.log('WebSocket connected');
          setIsConnected(true);
          setWsConnection(ws);
          wsRef.current = ws;
        };
        
        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            
            if (data.drone_status) {
              setDroneData(data.drone_status);
            }
            
            if (data.gesture) {
              setCurrentGesture(data.gesture);
            }
            
            if (data.frame) {
              setWebcamFrame(`data:image/jpeg;base64,${data.frame}`);
            }
          } catch (error) {
            console.error('Error parsing WebSocket data:', error);
          }
        };
        
        ws.onclose = () => {
          console.log('WebSocket disconnected');
          setIsConnected(false);
          setWsConnection(null);
          wsRef.current = null;
          
          // Attempt to reconnect after 3 seconds
          setTimeout(connectWebSocket, 3000);
        };
        
        ws.onerror = (error) => {
          console.error('WebSocket error:', error);
        };
        
      } catch (error) {
        console.error('Error creating WebSocket connection:', error);
        setTimeout(connectWebSocket, 3000);
      }
    };

    connectWebSocket();

    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, []);

  // Send keyboard command to backend
  const sendKeyboardCommand = async (command) => {
    try {
      const response = await fetch('http://127.0.0.1:8001/drone/command', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ command }),
      });
      
      if (response.ok) {
        const data = await response.json();
        // Update drone data if status is returned
        if (data.position) {
          setDroneData(data);
        }
      } else {
        const error = await response.json();
        console.error('Failed to execute command:', error);
      }
    } catch (error) {
      console.error('Error sending keyboard command:', error);
    }
  };

  // Stop movement in a specific direction
  const stopMovement = async (direction) => {
    try {
      const response = await fetch(`http://127.0.0.1:8001/drone/stop/${direction}`, {
        method: 'POST',
      });
      
      if (response.ok) {
        const data = await response.json();
        if (data.position) {
          setDroneData(data);
        }
      }
    } catch (error) {
      console.error('Error stopping movement:', error);
    }
  };

  // Keyboard controls
  useEffect(() => {
    const keyMap = {
      'w': 'go_forward',
      'W': 'go_forward',
      'ArrowUp': 'go_forward',
      's': 'back',
      'S': 'back',
      'ArrowDown': 'back',
      'a': 'left',
      'A': 'left',
      'ArrowLeft': 'left',
      'd': 'right',
      'D': 'right',
      'ArrowRight': 'right',
      'q': 'turn_left',
      'Q': 'turn_left',
      'e': 'turn_right',
      'E': 'turn_right',
      ' ': 'stop', // Space key
      'Space': 'stop', // Space code
      'z': 'up',
      'Z': 'up',
      'x': 'down',
      'X': 'down',
      'l': 'land',
      'L': 'land',
    };

    const handleKeyDown = (event) => {
      const key = event.key;
      const code = event.code;
      
      // Skip if key is already pressed (prevent repeat)
      if (pressedKeysRef.current.has(key) || pressedKeysRef.current.has(code)) {
        return;
      }

      // Map key to command (check code first for special keys like Space, Shift)
      let command = null;
      if (keyMap[code]) {
        command = keyMap[code];
      } else if (keyMap[key]) {
        command = keyMap[key];
      }

      if (command) {
        // Prevent default browser behavior for these keys
        event.preventDefault();
        
        // Add key to pressed set
        pressedKeysRef.current.add(key);
        pressedKeysRef.current.add(code);

        // Send command (starts continuous movement for movement commands)
        sendKeyboardCommand(command);
      }
    };

    const handleKeyUp = (event) => {
      const key = event.key;
      const code = event.code;
      
      // Map key to command
      let command = null;
      if (keyMap[code]) {
        command = keyMap[code];
      } else if (keyMap[key]) {
        command = keyMap[key];
      }

      // Stop movement for movement commands (not for stop/land)
      if (command && ['go_forward', 'back', 'left', 'right', 'up', 'down', 'turn_left', 'turn_right'].includes(command)) {
        stopMovement(command);
      }
      
      // Remove key from pressed set
      pressedKeysRef.current.delete(key);
      pressedKeysRef.current.delete(code);
    };

    // Add event listeners
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('keyup', handleKeyUp);

    // Cleanup
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  const resetDrone = async () => {
    try {
      const response = await fetch('http://127.0.0.1:8001/drone/reset', {
        method: 'POST',
      });
      const data = await response.json();
      setSpeedMultiplier(1.0); // reset re-initialises the drone at 1x speed
      restartGame(); // back on the pad: the next take-off starts a fresh run
      console.log('Drone reset:', data);
    } catch (error) {
      console.error('Error resetting drone:', error);
    }
  };

  const setDroneSpeed = async (multiplier) => {
    setSpeedMultiplier(multiplier);
    try {
      const url = new URL('http://127.0.0.1:8001/drone/speed');
      url.searchParams.append('multiplier', multiplier);
      await fetch(url, { method: 'POST' });
    } catch (error) {
      console.error('Error setting drone speed:', error);
    }
  };

  const switchCamera = async (source, ipAddress = null) => {
    setCameraError('');
    try {
      const url = new URL('http://127.0.0.1:8001/camera/switch');
      url.searchParams.append('source', source);
      if (source === 'phone' && ipAddress) {
        url.searchParams.append('ip_address', ipAddress);
      }

      const response = await fetch(url, { method: 'POST' });
      const data = await response.json();

      if (response.ok) {
        setCameraSource(source);
        setShowCameraModal(false);
      } else {
        setCameraError(data.detail || 'Could not switch camera.');
      }
    } catch (error) {
      console.error('Error switching camera:', error);
      setCameraError('Could not reach the backend. Is it running on port 8001?');
    }
  };

  const handlePhoneCameraSubmit = () => {
    if (!phoneIpAddress.trim()) {
      setCameraError('Enter the address shown in the IP Webcam app first.');
      return;
    }
    switchCamera('phone', phoneIpAddress.trim());
  };

  // Game mode: rings, obstacles, score and lives
  const postDrone = (path, body) =>
    fetch(`http://127.0.0.1:8001${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).catch((error) => console.error(`Error calling ${path}:`, error));

  const { game, leaderboard, ghost, restart: restartGame, setDifficulty } = useGame({
    active: realisticBackground,
    droneData,
    onCrash: (hit) => postDrone('/drone/knockback', { x: hit.x, y: hit.y, z: hit.z }),
    onGameOver: () => postDrone('/drone/command', { command: 'land' }),
  });

  // ---- Sound: motor hum follows the flight, one-shots for events ----
  const [muted, setMuted] = useState(sound.muted);
  useEffect(() => sound.onMuteChange(setMuted), []);
  const prevFlyingRef = useRef(false);
  useEffect(() => {
    const flying = !!droneData.is_flying;
    sound.setFlight(flying, droneData.speed || 0, 0);
    if (flying !== prevFlyingRef.current) sound.play(flying ? 'takeoff' : 'land');
    prevFlyingRef.current = flying;
  }, [droneData]);
  const gameEventAt = realisticBackground ? game.event?.at : undefined;
  useEffect(() => {
    if (!gameEventAt) return;
    const kind = game.event?.kind;
    if (['ring', 'crash', 'win', 'over', 'go'].includes(kind)) sound.play(kind);
    else if (kind === 'count') sound.play('countdown');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameEventAt]);

  const viewValue = cameraFollow ? cameraMode : 'free';
  const setView = (id) => {
    if (id === 'free') {
      setCameraFollow(false);
    } else {
      setCameraFollow(true);
      setCameraMode(id);
    }
  };

  return (
    <div className="h-screen flex flex-col bg-[#070b14] text-white overflow-hidden">
      {/* Top bar */}
      <header className="flex-none flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 bg-slate-950/80 backdrop-blur-md border-b border-white/5">
        <div className="flex items-center gap-3 mr-auto">
          <div className="flex items-center gap-2">
            <div className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-cyan-400 to-blue-600 shadow-[0_0_16px_rgba(34,211,238,0.35)]">
              <Gamepad2 className="h-4.5 w-4.5 text-slate-950" style={{ width: 18, height: 18 }} />
            </div>
            <span className="text-base font-semibold tracking-tight">NeoPilot</span>
          </div>
          <span
            className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
              isConnected ? 'bg-emerald-400/10 text-emerald-300' : 'bg-rose-500/10 text-rose-300'
            }`}
            title={isConnected ? 'Connected to the flight backend' : 'Trying to reach the backend on port 8001'}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${isConnected ? 'bg-emerald-400' : 'bg-rose-400 animate-pulse'}`} />
            {isConnected ? 'Connected' : 'Connecting…'}
          </span>
        </div>

        <Segmented label="View" value={viewValue} onChange={setView} options={VIEW_OPTIONS} />
        <Segmented label="Speed" value={speedMultiplier} onChange={setDroneSpeed} options={SPEED_LEVELS} />
        <Segmented
          label="Scene"
          value={realisticBackground ? 'game' : 'grid'}
          onChange={(v) => {
            setRealisticBackground(v === 'game');
            // Racing reads best from behind the drone, looking down the course
            if (v === 'game') {
              setCameraFollow(true);
              setCameraMode('chase');
            }
          }}
          options={SCENE_OPTIONS}
        />

        <div className="flex items-center gap-1.5">
          <IconToggle
            active={showWebcam}
            onClick={() => setShowWebcam(!showWebcam)}
            title={showWebcam ? 'Hide camera feed' : 'Show camera feed'}
          >
            {showWebcam ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
          </IconToggle>
          <IconToggle
            active={!muted}
            onClick={() => { sound.start(); sound.setMuted(!muted); }}
            title={muted ? 'Turn sound on' : 'Mute sound'}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </IconToggle>
          <IconToggle
            active={showAxes}
            onClick={() => setShowAxes((v) => !v)}
            title={showAxes ? 'Hide axis guides (G)' : 'Show axis guides (G)'}
          >
            <Axis3d className="h-4 w-4" />
          </IconToggle>
          <button
            onClick={resetDrone}
            className="ml-1 flex h-8 items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 text-xs font-medium text-slate-200 hover:border-rose-400/40 hover:bg-rose-500/10 hover:text-rose-200"
            title="Put the drone back on the home pad"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* 3D view */}
        <div className="flex-1 relative bg-gradient-to-br from-slate-950 to-slate-900">
          <Canvas
            shadows
            gl={{ toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
            className="bg-transparent"
          >
            <PerspectiveCamera makeDefault position={[0, 6.5, -13]} fov={60} far={20000} />

            {/* Atmospheric depth haze (realistic mode only) */}
            {realisticBackground && <fog attach="fog" args={['#c4d0d8', 140, 820]} />}
            <OrbitControls 
              enablePan={true} 
              enableZoom={true} 
              enableRotate={!cameraFollow}
              maxDistance={5000}
              minDistance={3}
              minPolarAngle={0}
              maxPolarAngle={Math.PI / 2.1}
            />
            
            {/* Camera Follow System with Multiple Modes */}
            <CameraRig 
              dronePosition={[
                droneData.position.x || 0,
                droneData.position.y || 0,
                droneData.position.z || 0
              ]}
              follow={cameraFollow}
              cameraMode={cameraMode}
              droneRotation={droneData.rotation}
            />
            
            {/* Enhanced Lighting - Better atmosphere */}
            <ambientLight intensity={realisticBackground ? 0.8 : 0.6} />
            <SunLight
              target={[
                droneData.position.x || 0,
                droneData.position.y || 0,
                droneData.position.z || 0
              ]}
              intensity={realisticBackground ? 2.0 : 1.5}
              shadow-mapSize-width={2048}
              shadow-mapSize-height={2048}
              shadow-camera-far={60}
              shadow-camera-left={-25}
              shadow-camera-right={25}
              shadow-camera-top={25}
              shadow-camera-bottom={-25}
            />
            <directionalLight position={[-15, 15, -15]} intensity={0.5} color={realisticBackground ? "#fbbf24" : "#8b5cf6"} />
            <pointLight position={[0, 15, 0]} intensity={realisticBackground ? 0.5 : 0.8} color={realisticBackground ? "#fef3c7" : "#60a5fa"} />
            <hemisphereLight 
              skyColor={realisticBackground ? "#87CEEB" : "#60a5fa"}
              groundColor={realisticBackground ? "#8B7355" : "#1e293b"}
              intensity={realisticBackground ? 0.6 : 0.4}
            />
            
            {/* Realistic Sky with EXR Environment Map (only in realistic mode) */}
            {realisticBackground && (
              <Environment 
                files="/bloem_field_sunrise_2k.exr" 
                background
              />
            )}
            
            {/* Studio reflections for the drone's paint, metal and glass in grid mode */}
            {!realisticBackground && <StudioEnvironment />}

            {/* Full realistic outdoor environment (ground, mountains, trees, clouds) */}
            {realisticBackground && <Scenery clearCourse />}

            {/* Game mode course: rings, towers, mines */}
            {realisticBackground && (
              <GameWorld
                game={game}
                ghost={ghost}
                dronePosition={[
                  droneData.position.x || 0,
                  droneData.position.y || 0,
                  droneData.position.z || 0
                ]}
              />
            )}
            
            {/* Ground Plane - Only for grid mode */}
            {!realisticBackground && (
              <mesh 
                receiveShadow 
                rotation={[-Math.PI / 2, 0, 0]} 
                position={[0, -0.01, 0]}
              >
                <planeGeometry args={[10000, 10000]} />
                <meshStandardMaterial 
                  color="#0f172a"
                  roughness={0.8}
                  metalness={0.2}
                />
              </mesh>
            )}
            
            {/* Enhanced Grid (only in grid mode) - Infinite grid that follows camera */}
            {!realisticBackground && (
              <Grid
                renderOrder={-1}
                position={[0, 0.01, 0]}
                infiniteGrid={true}
                cellSize={2}
                cellThickness={0.5}
                sectionSize={10}
                sectionThickness={1.5}
                sectionColor={[0.5, 0.7, 1]}
                cellColor={[0.2, 0.3, 0.5]}
                fadeDistance={200}
                fadeStrength={1}
                followCamera={true}
              />
            )}
            
            {/* Developer axis guides (off by default; header button or G key) */}
            {showAxes && <DebugAxes />}

            {/* Drone Model - Hide in FPV mode to prevent seeing the drone body */}
            {cameraMode !== 'first-person' && (
              <DroneModel 
                position={droneData.position}
                rotation={droneData.rotation}
                isFlying={droneData.is_flying}
                batteryLevel={droneData.battery_level}
              />
            )}
            
            {/* FPV Mode - Show camera frame/cockpit overlay effect */}
            {cameraMode === 'first-person' && cameraFollow && (
              <group
                position={[
                  droneData.position.x || 0,
                  droneData.position.y || 0,
                  droneData.position.z || 0
                ]}
                rotation={[
                  (droneData.rotation.pitch || 0) * Math.PI / 180,
                  (droneData.rotation.yaw || 0) * Math.PI / 180,
                  (droneData.rotation.roll || 0) * Math.PI / 180
                ]}
              >
                {/* Minimal cockpit frame for FPV immersion - just corner indicators */}
                {/* These are positioned behind the camera so they won't be visible */}
              </group>
            )}

            {/* Cinematic post-processing (realistic mode only) */}
            {realisticBackground && (
              <EffectComposer disableNormalPass multisampling={0}>
                <Bloom
                  intensity={0.55}
                  luminanceThreshold={0.85}
                  luminanceSmoothing={0.25}
                  mipmapBlur
                />
                <Vignette eskil={false} offset={0.2} darkness={0.65} />
                <SMAA />
              </EffectComposer>
            )}
          </Canvas>

          {/* Flight HUD (instruments, radar, gesture input, alerts) */}
          <FlightHUD
            droneData={droneData}
            gesture={currentGesture}
            isConnected={isConnected}
            cameraMode={cameraMode}
            cameraFollow={cameraFollow}
          />

          {realisticBackground && <GameHUD game={game} drone={droneData} ghost={ghost} leaderboard={leaderboard} onPlayAgain={resetDrone} onDifficulty={setDifficulty} />}

          {/* Floating camera: drag by its title bar, resize from the corner */}
          {showWebcam && isCameraDetached && (
            <motion.div
              drag
              dragControls={cameraDragControls}
              dragListener={false}
              dragMomentum={false}
              initial={{ x: 24, y: 24 }}
              className="absolute top-0 left-0 z-30 rounded-xl overflow-hidden border border-white/10 shadow-2xl bg-slate-950/90 backdrop-blur-md flex flex-col"
              style={{ width: 380, height: 300, resize: 'both', minWidth: 240, minHeight: 200 }}
            >
              <div
                onPointerDown={(e) => cameraDragControls.start(e)}
                className="cursor-move flex items-center justify-between px-3 py-1.5 border-b border-white/5 select-none flex-shrink-0"
              >
                <span className="text-xs text-slate-300 font-medium flex items-center gap-1.5">
                  <Move className="h-3.5 w-3.5" /> Hand camera
                </span>
                <button
                  onClick={() => setIsCameraDetached(false)}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-100 hover:bg-white/5"
                  title="Dock camera in the sidebar"
                >
                  <Minimize2 className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0">
                <WebcamFeed frame={webcamFrame} gesture={currentGesture} isFlying={!!droneData.is_flying} compact />
              </div>
            </motion.div>
          )}
        </div>

        {/* Sidebar */}
        <aside className="w-[400px] flex-shrink-0 bg-slate-950/60 backdrop-blur-md border-l border-white/5 flex flex-col">
          {showWebcam && !isCameraDetached && (
            <div className="h-[300px] flex-shrink-0">
              <WebcamFeed
                frame={webcamFrame}
                gesture={currentGesture}
                isFlying={!!droneData.is_flying}
                onDetach={() => setIsCameraDetached(true)}
                onSettings={() => { setCameraError(''); setShowCameraModal(true); }}
              />
            </div>
          )}

          {/* Tabs */}
          <div className="px-4 pt-1">
            <div className="flex rounded-lg bg-slate-900/70 p-1 ring-1 ring-white/5" role="tablist">
              {SIDEBAR_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative flex-1 flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium ${
                      active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="sidebarTab"
                        className="absolute inset-0 rounded-md bg-slate-700/70 ring-1 ring-white/10"
                        transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                      />
                    )}
                    <Icon className="relative h-3.5 w-3.5" />
                    <span className="relative">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {activeTab === 'telemetry' && <TelemetryPanel droneData={droneData} />}
            {activeTab === 'gestures' && (
              <GestureGuide activeGesture={currentGesture?.name} isFlying={!!droneData.is_flying} />
            )}
            {activeTab === 'keys' && <FlightControls />}
          </div>
        </aside>
      </div>

      {/* Camera source dialog */}
      {showCameraModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => setShowCameraModal(false)}
        >
          <div
            className="w-[400px] rounded-2xl border border-white/10 bg-slate-900 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold">Camera source</h2>
              <button
                onClick={() => setShowCameraModal(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-white/5 hover:text-white"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <button
                onClick={() => switchCamera('laptop')}
                className={`w-full rounded-xl border p-3.5 text-left ${
                  cameraSource === 'laptop' ? 'border-cyan-400/50 bg-cyan-400/10' : 'border-white/10 hover:border-white/20 bg-white/[0.02]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Laptop className="h-5 w-5 text-cyan-300" />
                  <div>
                    <div className="text-sm font-medium">Computer webcam</div>
                    <div className="text-xs text-slate-400">The camera built into or plugged into this computer</div>
                  </div>
                </div>
              </button>

              <div className={`rounded-xl border p-3.5 ${
                cameraSource === 'phone' ? 'border-cyan-400/50 bg-cyan-400/10' : 'border-white/10 bg-white/[0.02]'
              }`}>
                <div className="mb-3 flex items-center gap-3">
                  <Smartphone className="h-5 w-5 text-cyan-300" />
                  <div>
                    <div className="text-sm font-medium">Phone camera</div>
                    <div className="text-xs text-slate-400">Through the free IP Webcam app on the same Wi-Fi</div>
                  </div>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={phoneIpAddress}
                    onChange={(e) => setPhoneIpAddress(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') handlePhoneCameraSubmit(); }}
                    placeholder="192.168.1.100:8080"
                    className="min-w-0 flex-1 rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-600 focus:border-cyan-400/60 focus:outline-none"
                  />
                  <button
                    onClick={handlePhoneCameraSubmit}
                    className="rounded-lg bg-cyan-500 px-3.5 py-2 text-sm font-medium text-slate-950 hover:bg-cyan-400"
                  >
                    Connect
                  </button>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
                  In the app tap <span className="text-slate-300">Start server</span>, then type the address it shows.
                </p>
              </div>

              {cameraError && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  {cameraError}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;

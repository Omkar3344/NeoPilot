import logging
from typing import Dict, List
import time
import math

class DroneSimulator:
    def __init__(self):
        """
        Initialize the virtual drone with starting parameters
        """
        # Drone position (x, y, z)
        self.position = {"x": 0.0, "y": 0.0, "z": 0.0}
        
        # Drone rotation (pitch, yaw, roll)
        self.rotation = {"pitch": 0.0, "yaw": 0.0, "roll": 0.0}
        
        # Drone state
        self.is_flying = False
        self.battery_level = 100.0
        self.speed = 0.0
        self.altitude = 0.0

        # Velocity vector (units/second) - drives inertia/momentum
        self.velocity = {"x": 0.0, "y": 0.0, "z": 0.0}

        # Physics parameters (motion model: velocity + acceleration + drag)
        self.max_speed = 8.0            # max horizontal speed (units/s)
        self.max_vertical_speed = 5.0   # max climb/descent speed (units/s)
        self.acceleration = 14.0        # horizontal thrust (units/s^2)
        self.vertical_acceleration = 10.0
        self.drag = 2.2                 # velocity damping coefficient (per second)
        self.yaw_speed = 60.0           # turn rate for turn_left/turn_right (deg/s)

        # Global speed multiplier controlled from the UI (scales top speed,
        # thrust and turn rate together). 1.0 = normal.
        self.speed_multiplier = 1.0

        # Movement directions that are mutually managed for gesture control
        self.MOVEMENT_KEYS = {"go_forward", "back", "left", "right", "up", "down",
                              "turn_left", "turn_right"}
        self.max_tilt = 22.0            # max banking/pitch angle (degrees)
        self.tilt_smoothing = 8.0       # how fast the body eases toward target tilt
        self.ground_level = 0.0         # collision floor for the drone

        # Legacy movement parameters (kept for compatibility)
        self.movement_increment = 0.5
        self.rotation_increment = 15.0
        
        # Continuous movement tracking
        self.active_movements = set()  # Track active movement directions
        
        # Telemetry
        self.total_distance = 0.0
        self.flight_time = 0.0
        self.start_time = None
        self.last_position = {"x": 0.0, "y": 0.0, "z": 0.0}
        self.last_update_time = time.time()
        
        # Movement history for smooth animations
        self.movement_history: List[Dict] = []
        
        # Drone orientation for forward/backward movement
        self.yaw_angle = 0.0  # Drone facing direction in degrees
        
        logging.info("Drone simulator initialized")
    
    def calculate_distance(self, pos1: Dict, pos2: Dict) -> float:
        """Calculate 3D distance between two positions"""
        return math.sqrt(
            (pos1["x"] - pos2["x"]) ** 2 +
            (pos1["y"] - pos2["y"]) ** 2 +
            (pos1["z"] - pos2["z"]) ** 2
        )
    
    def update_physics(self):
        """
        Advance the velocity-based physics simulation by one time step and
        update telemetry.

        Model: thrust accelerates the velocity vector, drag continuously bleeds
        it off (momentum/inertia so the drone coasts to a stop), left/right turn
        the heading (yaw), forward/back move relative to that heading, and the
        body banks into motion. A ground plane stops downward travel.
        """
        current_time = time.time()
        dt = current_time - self.last_update_time
        self.last_update_time = current_time

        # Clamp dt so a stalled frame can't teleport the drone
        dt = max(0.0, min(dt, 0.1))

        if self.is_flying and dt > 0:
            # Effective performance scaled by the UI speed multiplier
            m = self.speed_multiplier
            eff_max_speed = self.max_speed * m
            eff_max_vspeed = self.max_vertical_speed * m
            eff_accel = self.acceleration * m
            eff_vaccel = self.vertical_acceleration * m

            # --- Turning (yaw) ---
            # yaw is the counter-clockwise turn seen from above: +yaw swings the
            # nose toward +X, which is the drone's LEFT. So turning right lowers
            # yaw. (The HUD shows the compass heading as -yaw.)
            turn_input = 0
            if "turn_left" in self.active_movements:
                turn_input += 1
            if "turn_right" in self.active_movements:
                turn_input -= 1
            if turn_input:
                # Kept continuous (not wrapped to +-180) so the 3D model eases
                # smoothly instead of spinning the long way round at the seam.
                self.rotation["yaw"] += turn_input * self.yaw_speed * m * dt

            # Heading unit vector (drone faces +Z by default). Left/right STRAFE
            # (translate sideways) instead of rotating, so the drone actually
            # moves in that direction rather than spinning in place.
            yaw_rad = math.radians(self.rotation["yaw"])
            heading_x = math.sin(yaw_rad)
            heading_z = math.cos(yaw_rad)
            # The drone's own right, perpendicular to its heading. With Y up and
            # the nose along +Z, the drone's right side faces -X (yaw=0), so a
            # camera behind the drone sees "right" move to the right of the screen.
            right_x = -math.cos(yaw_rad)
            right_z = math.sin(yaw_rad)

            # --- Translation inputs ---
            fwd_input = 0
            if "go_forward" in self.active_movements:
                fwd_input += 1
            if "back" in self.active_movements:
                fwd_input -= 1

            strafe_input = 0
            if "right" in self.active_movements:
                strafe_input += 1   # drone's right: -X at yaw 0 (RIGHT axis label)
            if "left" in self.active_movements:
                strafe_input -= 1   # drone's left: +X at yaw 0 (LEFT axis label)

            vert_input = 0
            if "up" in self.active_movements:
                vert_input += 1
            if "down" in self.active_movements:
                if self.position["y"] > self.ground_level + 0.05:
                    vert_input -= 1
                else:
                    self.active_movements.discard("down")

            # Combine forward/back (along heading) with left/right (strafe)
            accel_x = (heading_x * fwd_input + right_x * strafe_input) * eff_accel
            accel_z = (heading_z * fwd_input + right_z * strafe_input) * eff_accel
            accel_y = vert_input * eff_vaccel

            # Integrate acceleration into velocity
            self.velocity["x"] += accel_x * dt
            self.velocity["y"] += accel_y * dt
            self.velocity["z"] += accel_z * dt

            # Drag / damping -> inertia and smooth coast to a stop
            damping = math.exp(-self.drag * dt)
            self.velocity["x"] *= damping
            self.velocity["y"] *= damping
            self.velocity["z"] *= damping

            # Clamp horizontal speed to the effective max
            h_speed = math.hypot(self.velocity["x"], self.velocity["z"])
            if h_speed > eff_max_speed:
                scale = eff_max_speed / h_speed
                self.velocity["x"] *= scale
                self.velocity["z"] *= scale
            # Clamp vertical speed
            if abs(self.velocity["y"]) > eff_max_vspeed:
                self.velocity["y"] = math.copysign(eff_max_vspeed, self.velocity["y"])

            # Integrate velocity into position
            self.position["x"] += self.velocity["x"] * dt
            self.position["y"] += self.velocity["y"] * dt
            self.position["z"] += self.velocity["z"] * dt

            # --- Ground collision ---
            if self.position["y"] < self.ground_level:
                self.position["y"] = self.ground_level
                if self.velocity["y"] < 0:
                    self.velocity["y"] = 0.0

            # --- Banking / tilt tied to velocity (nose down when advancing,
            #     roll into the turn) ---
            fwd_speed = self.velocity["x"] * heading_x + self.velocity["z"] * heading_z
            lateral_speed = self.velocity["x"] * right_x + self.velocity["z"] * right_z
            target_pitch = (fwd_speed / eff_max_speed) * self.max_tilt
            # Bank (roll) into the strafe direction
            # Convention used by the HUD: roll < 0 means banking right
            target_roll = -(lateral_speed / eff_max_speed) * self.max_tilt
            self._ease_tilt(target_pitch, target_roll, dt)

        elif not self.is_flying:
            # On the ground: shed any residual velocity and level out
            self.velocity["x"] = 0.0
            self.velocity["y"] = 0.0
            self.velocity["z"] = 0.0
            self._ease_tilt(0.0, 0.0, dt)

        # Update telemetry
        self.update_telemetry(dt)

    def _ease_tilt(self, target_pitch: float, target_roll: float, dt: float):
        """Smoothly move the body's pitch/roll toward the target angles."""
        t = min(1.0, self.tilt_smoothing * dt)
        self.rotation["pitch"] += (target_pitch - self.rotation["pitch"]) * t
        self.rotation["roll"] += (target_roll - self.rotation["roll"]) * t

    def update_telemetry(self, dt: float = 0.0):
        """Update flight telemetry data"""
        if self.is_flying:
            # Calculate distance traveled
            distance_increment = self.calculate_distance(self.position, self.last_position)
            self.total_distance += distance_increment
            self.last_position = self.position.copy()

            # Derive speed (units/second) from distance covered over this time step
            self.speed = distance_increment / dt if dt > 0 else 0.0
            
            # Update altitude (using y-axis as altitude)
            self.altitude = max(0, self.position["y"])
            
            # Update flight time
            if self.start_time:
                self.flight_time = time.time() - self.start_time
            
            # Battery simulation (decreases with flight time)
            if self.flight_time > 0:
                self.battery_level = max(0, 100 - (self.flight_time / 600) * 100)  # 10 min flight time
    
    def set_speed_multiplier(self, multiplier: float) -> Dict:
        """Set the global speed multiplier (clamped to a sane range)."""
        self.speed_multiplier = max(0.25, min(3.0, float(multiplier)))
        logging.info(f"Speed multiplier set to {self.speed_multiplier:.2f}x")
        return self.get_status()

    def execute_gesture_command(self, gesture: str, confidence: float, exclusive: bool = False) -> Dict:
        """
        Execute drone command based on recognized gesture.

        Args:
            gesture: command name
            confidence: detection confidence (0-1)
            exclusive: when True (gesture control), a movement command REPLACES
                any previous movement so the drone changes direction instantly
                without needing a 'stop' first. Keyboard control passes False so
                multiple keys (e.g. W+A) can combine.
        """
        if confidence < 0.7:  # Confidence threshold
            return self.get_status()
        
        command_executed = True
        message = f"Executing {gesture}"
        
        # STOP/HOVER - Takeoff or hover
        if gesture == "stop":
            if not self.is_flying:
                # Takeoff if not flying
                self.is_flying = True
                self.position["y"] = 2.0
                self.start_time = time.time()
                self.active_movements.clear()
                self.velocity = {"x": 0.0, "y": 0.0, "z": 0.0}
                message = "Drone taking off"
            else:
                # Stop all movement
                self.active_movements.clear()
                message = "Drone hovering (stopped)"
                
        # LAND - Land the drone
        elif gesture == "land":
            if self.is_flying:
                self.is_flying = False
                self.position["y"] = 0.0
                self.active_movements.clear()
                self.velocity = {"x": 0.0, "y": 0.0, "z": 0.0}
                self.rotation["pitch"] = 0.0
                self.rotation["roll"] = 0.0
                message = "Drone landing"
            else:
                message = "Drone already on ground"
                command_executed = False
                
        # Movement gestures - set continuous movement direction
        elif gesture in self.MOVEMENT_KEYS and self.is_flying:
            if gesture == "down" and self.position["y"] <= 0.1:
                message = "Cannot move below ground level"
                command_executed = False
            else:
                # Exclusive (gesture) control replaces any prior movement so a new
                # direction takes effect immediately - no need to 'stop' first and
                # no opposing directions cancelling each other out.
                if exclusive:
                    self.active_movements = {gesture}
                else:
                    self.active_movements.add(gesture)
                message = f"Moving {gesture.replace('go_forward', 'forward')} continuously"

        # RESET - Reset drone to initial position
        elif gesture == "reset":
            self.__init__()
            message = "Drone reset to initial position"
            
        else:
            command_executed = False
            if not self.is_flying and gesture not in ["stop", "land"]:
                message = f"Drone not flying. Use 'stop' gesture to take off"
            else:
                message = f"Command '{gesture}' not recognized"
        
        # Add to movement history
        if command_executed:
            self.movement_history.append({
                "timestamp": time.time(),
                "gesture": gesture,
                "position": self.position.copy(),
                "rotation": self.rotation.copy()
            })
            
            # Keep only last 50 movements
            if len(self.movement_history) > 50:
                self.movement_history.pop(0)
        
        return {
            **self.get_status(),
            "command_executed": command_executed,
            "message": message
        }
    
    def knock_back(self, nx: float, ny: float, nz: float, strength: float = 6.0) -> Dict:
        """
        Bounce the drone away from an obstacle it hit (game mode). (nx, ny, nz)
        points from the obstacle toward the drone. Any active movement is
        cancelled so the pilot has to steer again after a crash.
        """
        if not self.is_flying:
            return self.get_status()
        length = math.sqrt(nx * nx + ny * ny + nz * nz)
        if length < 1e-6:
            return self.get_status()
        self.active_movements.clear()
        self.velocity["x"] = nx / length * strength
        self.velocity["y"] = ny / length * strength
        self.velocity["z"] = nz / length * strength
        return self.get_status()

    def stop_movement(self, direction: str):
        """Stop movement in a specific direction"""
        self.active_movements.discard(direction)
    
    def get_status(self) -> Dict:
        """Get current drone status and telemetry"""
        return {
            "position": self.position,
            "rotation": self.rotation,
            "is_flying": self.is_flying,
            "battery_level": round(self.battery_level, 1),
            "speed": round(self.speed, 2),
            "altitude": round(self.altitude, 2),
            "total_distance": round(self.total_distance, 2),
            "flight_time": round(self.flight_time, 2) if self.flight_time else 0,
            "speed_multiplier": round(self.speed_multiplier, 2),
            "movement_history": self.movement_history[-10:]  # Last 10 movements
        }
    
    def reset(self):
        """Reset drone to initial state"""
        self.__init__()
        return {"message": "Drone reset to initial state", **self.get_status()}

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

from drone_simulator import DroneSimulator  # noqa: E402


def flying_drone():
    drone = DroneSimulator()
    drone.execute_gesture_command('stop', 1.0)  # take off
    return drone


def test_knock_back_pushes_away_and_cancels_movement():
    drone = flying_drone()
    drone.execute_gesture_command('go_forward', 1.0)
    drone.knock_back(0.0, 0.0, -2.0, strength=5.0)
    assert drone.active_movements == set()
    assert drone.velocity['z'] == -5.0
    assert drone.velocity['x'] == 0.0


def test_knock_back_ignored_on_ground():
    drone = DroneSimulator()
    drone.knock_back(1.0, 0.0, 0.0)
    assert drone.velocity == {"x": 0.0, "y": 0.0, "z": 0.0}


def test_knock_back_ignores_zero_vector():
    drone = flying_drone()
    drone.knock_back(0.0, 0.0, 0.0)
    assert drone.velocity == {"x": 0.0, "y": 0.0, "z": 0.0}


def _fly(drone, command, seconds=0.5, steps=25):
    import time as _time
    drone.execute_gesture_command(command, 1.0)
    for _ in range(steps):
        drone.last_update_time = _time.time() - seconds / steps
        drone.update_physics()


def test_right_moves_to_the_drones_right_side():
    # Nose along +Z with Y up: the drone's right side faces -X
    drone = flying_drone()
    _fly(drone, 'right')
    assert drone.position['x'] < -0.1
    assert abs(drone.position['z']) < 1e-6
    assert drone.rotation['roll'] < 0  # HUD convention: roll < 0 = banking right


def test_left_moves_to_the_drones_left_side():
    drone = flying_drone()
    _fly(drone, 'left')
    assert drone.position['x'] > 0.1
    assert drone.rotation['roll'] > 0


def test_turn_right_raises_compass_heading_and_flies_that_way():
    # Compass heading is -yaw: turning right lowers yaw
    drone = flying_drone()
    _fly(drone, 'turn_right', seconds=1.5)
    assert drone.rotation['yaw'] < -45
    drone.position = {"x": 0.0, "y": 2.0, "z": 0.0}
    _fly(drone, 'go_forward')
    # Nose now points toward the drone's old right (-X)
    assert drone.position['x'] < -0.1


def test_turn_left_lowers_compass_heading():
    drone = flying_drone()
    _fly(drone, 'turn_left', seconds=1.0)
    assert drone.rotation['yaw'] > 30

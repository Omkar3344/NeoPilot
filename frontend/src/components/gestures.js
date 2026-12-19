/*
 * The eleven hand gestures the backend recognises, in the order a new pilot
 * learns them. `command` matches the gesture name the backend sends.
 */
export const GESTURES = [
  { command: 'stop', emoji: '🖐️', name: 'Take off / Hover', how: 'Open palm, all five fingers', group: 'basics' },
  { command: 'land', emoji: '✊', name: 'Land', how: 'Closed fist', group: 'basics' },
  { command: 'reset', emoji: '👌', name: 'Reset', how: 'OK sign, other fingers up', group: 'basics' },
  { command: 'go_forward', emoji: '☝️', name: 'Forward', how: '1 finger (index)', group: 'move' },
  { command: 'back', emoji: '✌️', name: 'Back', how: '2 fingers', group: 'move' },
  { command: 'left', emoji: '🤟', name: 'Left', how: '3 fingers', group: 'move' },
  { command: 'right', emoji: '🖖', name: 'Right', how: '4 fingers, thumb tucked', group: 'move' },
  { command: 'up', emoji: '👍', name: 'Climb', how: 'Thumbs up', group: 'move' },
  { command: 'down', emoji: '👎', name: 'Descend', how: 'Thumbs down', group: 'move' },
  { command: 'turn_left', emoji: '🤙', name: 'Turn left', how: 'Pinky only (thumb optional)', group: 'move' },
  { command: 'turn_right', emoji: '🤘', name: 'Turn right', how: 'Rock sign: index + pinky', group: 'move' },
];

export const GESTURE_BY_COMMAND = Object.fromEntries(GESTURES.map((g) => [g.command, g]));

/** Friendly name for a recognised gesture, taking off when grounded. */
export function gestureTitle(command, isFlying) {
  if (command === 'stop') return isFlying ? 'Hover' : 'Take off';
  return GESTURE_BY_COMMAND[command]?.name ?? command?.replace(/_/g, ' ');
}

export const MIN_CONFIDENCE = 0.7; // matches backend/config.yaml

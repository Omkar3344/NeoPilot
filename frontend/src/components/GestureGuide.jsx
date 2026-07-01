import React from 'react';
import { 
  Hand, 
  ArrowUp, 
  ArrowDown, 
  ArrowLeft, 
  ArrowRight,
  MoveUp,
  MoveDown,
  CircleDot,
  AlertTriangle,
  RotateCcw,
  ThumbsUp,
  ThumbsDown
} from 'lucide-react';

const GestureGuide = () => {
  const gestures = [
    {
      name: 'Stop / Hover',
      icon: Hand,
      color: 'text-orange-400',
      description: '🖐 Open palm — all 5 fingers extended',
      details: 'Hold your open hand up to hover in place',
      command: 'stop'
    },
    {
      name: 'Land',
      icon: CircleDot,
      color: 'text-red-400',
      description: '✊ Fist — all fingers closed',
      details: 'Make a fist to bring the drone down to land',
      command: 'land'
    },
    {
      name: 'Go Forward',
      icon: ArrowUp,
      color: 'text-green-400',
      description: '☝️ 1 finger — index up',
      details: 'Point one finger up (index only)',
      command: 'go_forward'
    },
    {
      name: 'Back',
      icon: ArrowDown,
      color: 'text-blue-400',
      description: '✌️ 2 fingers — index + middle',
      details: 'Hold up two fingers',
      command: 'back'
    },
    {
      name: 'Left',
      icon: ArrowLeft,
      color: 'text-yellow-400',
      description: '🤟 3 fingers — index + middle + ring',
      details: 'Hold up three fingers',
      command: 'left'
    },
    {
      name: 'Right',
      icon: ArrowRight,
      color: 'text-pink-400',
      description: '🖖 4 fingers — no thumb',
      details: 'Hold up four fingers with the thumb tucked in',
      command: 'right'
    },
    {
      name: 'Up (Altitude)',
      icon: ThumbsUp,
      color: 'text-cyan-400',
      description: '👍 Thumbs up',
      details: 'Closed fist with thumb pointing up — climb',
      command: 'up'
    },
    {
      name: 'Down (Altitude)',
      icon: ThumbsDown,
      color: 'text-purple-400',
      description: '👎 Thumbs down',
      details: 'Closed fist with thumb pointing down — descend',
      command: 'down'
    },
    {
      name: 'Reset Drone',
      icon: RotateCcw,
      color: 'text-emerald-400',
      description: '👌 OK sign — thumb + index circle',
      details: 'Thumb and index form a circle, other 3 fingers extended',
      command: 'reset'
    }
  ];

  return (
    <div className="p-4 h-full overflow-y-auto">
      <div className="mb-6">
        <div className="flex items-center space-x-3 mb-4">
          <Hand className="h-6 w-6 text-blue-400" />
          <h3 className="text-lg font-semibold text-slate-200">Hand Gestures (9 Commands)</h3>
        </div>
        <p className="text-sm text-slate-400 leading-relaxed">
          Count-based gestures for rock-solid detection. Hold your hand anywhere in
          the camera view and count fingers for movement — no aiming for a tiny box.
        </p>
      </div>

      <div className="space-y-3">
        {gestures.map((gesture, index) => {
          const Icon = gesture.icon;
          return (
            <div key={index} className="glass-panel p-4 hover:bg-slate-700/30 transition-colors">
              <div className="flex items-start space-x-3">
                <div className={`p-2 rounded-lg bg-slate-700/50 ${gesture.color}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between mb-1">
                    <h4 className="font-semibold text-slate-200">{gesture.name}</h4>
                    <span className="text-xs text-slate-500 font-mono">
                      {gesture.command}
                    </span>
                  </div>
                  <p className="text-sm text-slate-400">{gesture.description}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-6 p-4 bg-blue-500/10 border border-blue-500/30 rounded-lg">
        <div className="flex items-start space-x-3">
          <div className="w-2 h-2 bg-blue-400 rounded-full mt-2 flex-shrink-0"></div>
          <div>
            <h4 className="font-semibold text-blue-400 mb-1">Pro Tips</h4>
            <ul className="text-sm text-slate-300 space-y-1">
              <li>• Ensure good lighting for better recognition</li>
              <li>• Hold each pose for about a second</li>
              <li>• Your hand can be anywhere in the frame</li>
              <li>• Movement = finger count (1→forward, 2→back, 3→left, 4→right)</li>
            </ul>
          </div>
        </div>
      </div>

      <div className="mt-4 p-4 bg-yellow-500/10 border border-yellow-500/30 rounded-lg">
        <div className="flex items-start space-x-3">
          <AlertTriangle className="h-5 w-5 text-yellow-400 flex-shrink-0 mt-0.5" />
          <div>
            <h4 className="font-semibold text-yellow-400 mb-1">Safety Notice</h4>
            <p className="text-sm text-slate-300">
              Emergency stop gesture will immediately land the drone. 
              Use it when you need to stop all operations quickly.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default GestureGuide;

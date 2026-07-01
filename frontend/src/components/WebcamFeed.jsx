import React, { useRef, useEffect } from 'react';
import { Camera, Hand, CheckCircle, Maximize2, Minimize2 } from 'lucide-react';

const WebcamFeed = ({ frame, gesture, onDetach, isDetached, compact = false }) => {
  const imgRef = useRef(null);
  const prevFrameRef = useRef(null);

  useEffect(() => {
    // Only update image if frame actually changed (prevents unnecessary re-renders)
    if (frame && frame !== prevFrameRef.current && imgRef.current) {
      imgRef.current.src = frame;
      prevFrameRef.current = frame;
    }
  }, [frame]);

  const handDetected = !!(gesture && gesture.name);
  const confidence = gesture && gesture.confidence ? Math.round(gesture.confidence * 100) : 0;
  const gestureLabel = handDetected ? gesture.name.replace(/_/g, ' ') : null;

  return (
    <div className={`${compact ? 'p-2' : 'p-4'} bg-slate-900/30 h-full flex flex-col`}>
      <div className="flex items-center justify-between mb-2 flex-shrink-0">
        <div className="flex items-center space-x-2">
          <Camera className="h-5 w-5 text-cyan-400" />
          <span className="text-base font-semibold text-slate-200">Hand Gesture Camera</span>
        </div>
        <div className="flex items-center space-x-3">
          <div className="flex items-center space-x-1">
            <div className={`w-2 h-2 rounded-full ${handDetected ? 'bg-cyan-400' : 'bg-green-500'} animate-pulse`}></div>
            <span className={`text-xs font-medium ${handDetected ? 'text-cyan-400' : 'text-green-400'}`}>
              {handDetected ? 'TRACKING' : 'LIVE'}
            </span>
          </div>
          {onDetach && (
            <button
              onClick={onDetach}
              className="p-1 rounded text-slate-400 hover:text-cyan-400 hover:bg-slate-700/50 transition-colors"
              title={isDetached ? 'Dock camera' : 'Pop out camera'}
            >
              {isDetached ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          )}
        </div>
      </div>

      <div className="relative flex-1 min-h-0">
        <div className="w-full h-full bg-slate-950 rounded-xl overflow-hidden border-2 border-slate-700/50 shadow-xl flex items-center justify-center">
          {frame ? (
            <img
              ref={imgRef}
              alt="Webcam Feed"
              /* object-contain shows the FULL frame uncropped so your hand is
                 detectable anywhere in view, not just a small center box */
              className="w-full h-full object-contain"
              loading="eager"
              decoding="async"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <div className="text-center">
                <Camera className="h-12 w-12 text-slate-700 mx-auto mb-3" />
                <p className="text-base text-slate-400 font-medium">No camera feed</p>
                <p className="text-sm text-slate-600 mt-1">Check camera connection</p>
              </div>
            </div>
          )}
        </div>

        {/* Full-frame active-zone guide — the WHOLE view is the detection area */}
        {frame && (
          <div className="absolute inset-0 pointer-events-none p-1">
            {/* Corner brackets pushed to the edges to signal the full frame is active */}
            <div className={`absolute top-1 left-1 w-10 h-10 border-t-2 border-l-2 rounded-tl-lg transition-colors ${handDetected ? 'border-cyan-400/80' : 'border-slate-400/40'}`}></div>
            <div className={`absolute top-1 right-1 w-10 h-10 border-t-2 border-r-2 rounded-tr-lg transition-colors ${handDetected ? 'border-cyan-400/80' : 'border-slate-400/40'}`}></div>
            <div className={`absolute bottom-1 left-1 w-10 h-10 border-b-2 border-l-2 rounded-bl-lg transition-colors ${handDetected ? 'border-cyan-400/80' : 'border-slate-400/40'}`}></div>
            <div className={`absolute bottom-1 right-1 w-10 h-10 border-b-2 border-r-2 rounded-br-lg transition-colors ${handDetected ? 'border-cyan-400/80' : 'border-slate-400/40'}`}></div>

            {/* Detection status pill */}
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2">
              {handDetected ? (
                <div className="bg-cyan-500/90 backdrop-blur-md rounded-full px-4 py-1.5 shadow-lg border border-cyan-300/40">
                  <div className="flex items-center space-x-2">
                    <CheckCircle className="h-4 w-4 text-white" />
                    <span className="text-xs text-white font-semibold capitalize">{gestureLabel}</span>
                    <span className="text-xs text-cyan-100 font-mono">{confidence}%</span>
                  </div>
                </div>
              ) : (
                <div className="bg-slate-800/80 backdrop-blur-md rounded-full px-4 py-1.5 shadow-lg border border-slate-500/30">
                  <div className="flex items-center space-x-2">
                    <Hand className="h-4 w-4 text-slate-300" />
                    <span className="text-xs text-slate-200 font-medium">Show your hand anywhere in view</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Tips section — hidden in compact/detached mode to save space */}
      {!compact && (
        <div className="mt-3 space-y-1.5 flex-shrink-0">
          <div className="flex items-start space-x-2 text-xs">
            <CheckCircle className="h-4 w-4 text-green-400 mt-0.5 flex-shrink-0" />
            <span className="text-slate-400">Your hand works anywhere in the frame — no need to aim for a box</span>
          </div>
          <div className="flex items-start space-x-2 text-xs">
            <CheckCircle className="h-4 w-4 text-green-400 mt-0.5 flex-shrink-0" />
            <span className="text-slate-400">Good lighting + palm toward the camera improves counting</span>
          </div>
          <div className="flex items-start space-x-2 text-xs">
            <CheckCircle className="h-4 w-4 text-green-400 mt-0.5 flex-shrink-0" />
            <span className="text-slate-400">Hold a pose briefly — count fingers for movement</span>
          </div>
        </div>
      )}
    </div>
  );
};

export default WebcamFeed;

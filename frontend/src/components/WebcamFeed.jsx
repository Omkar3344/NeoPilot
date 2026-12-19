import React, { useRef, useEffect } from 'react';
import { Camera, Hand, PictureInPicture2, Settings2 } from 'lucide-react';
import { GESTURE_BY_COMMAND, gestureTitle, MIN_CONFIDENCE } from './gestures';

const WebcamFeed = ({ frame, gesture, isFlying, onDetach, onSettings, compact = false }) => {
  const imgRef = useRef(null);
  const prevFrameRef = useRef(null);
  const seqRef = useRef(0);
  const shownRef = useRef(0);

  useEffect(() => {
    // Swap the image source directly so a new frame never re-renders the card.
    // Decode the new frame off-screen first: setting src straight away blanks
    // the <img> while the JPEG decodes, which shows up as flicker.
    if (!frame || frame === prevFrameRef.current) return;
    prevFrameRef.current = frame;
    const seq = ++seqRef.current;
    const next = new Image();
    next.src = frame;
    next.decode()
      .catch(() => {}) // a bad frame is skipped; the next one replaces it
      .then(() => {
        // Never let a slow, older frame overwrite a newer one
        const canvas = imgRef.current;
        if (seq > shownRef.current && canvas && next.naturalWidth) {
          shownRef.current = seq;
          // Paint onto a canvas: it keeps the old picture until the new one
          // is drawn, so there is never a blank frame in between.
          if (canvas.width !== next.naturalWidth) canvas.width = next.naturalWidth;
          if (canvas.height !== next.naturalHeight) canvas.height = next.naturalHeight;
          canvas.getContext('2d').drawImage(next, 0, 0);
        }
      });
  }, [frame]);

  const command = gesture?.name || null;
  const confidence = gesture?.confidence ?? 0;
  const confident = confidence >= MIN_CONFIDENCE;
  const meta = command ? GESTURE_BY_COMMAND[command] : null;

  return (
    <div className={`${compact ? 'p-2' : 'p-4 pb-3'} h-full flex flex-col`}>
      {!compact && (
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-100">Hand camera</span>
            <span className={`flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
              frame ? 'bg-emerald-400/10 text-emerald-300' : 'bg-slate-700/60 text-slate-400'
            }`}>
              <span className={`h-1.5 w-1.5 rounded-full ${frame ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}`} />
              {frame ? 'Live' : 'Off'}
            </span>
          </div>
          <div className="flex items-center gap-1">
            {onSettings && (
              <button onClick={onSettings} title="Camera source" aria-label="Camera source"
                className="rounded-md p-1.5 text-slate-400 hover:bg-white/5 hover:text-slate-100">
                <Settings2 className="h-4 w-4" />
              </button>
            )}
            {onDetach && (
              <button onClick={onDetach} title="Pop out camera" aria-label="Pop out camera"
                className="rounded-md p-1.5 text-slate-400 hover:bg-white/5 hover:text-slate-100">
                <PictureInPicture2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="relative flex-1 min-h-0 overflow-hidden rounded-xl border border-white/5 bg-black">
        {frame ? (
          <canvas
            ref={imgRef}
            role="img"
            aria-label="Camera feed"
            width={640}
            height={480}
            /* object-contain shows the full frame: the hand counts anywhere in view */
            className="h-full w-full object-contain"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center px-6 text-center">
            <Camera className="mb-2 h-8 w-8 text-slate-600" />
            <p className="text-sm font-medium text-slate-300">Waiting for the camera</p>
            <p className="mt-1 text-xs text-slate-500">Start the backend, or pick a camera source with the gear icon.</p>
          </div>
        )}

        {frame && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 p-2.5">
            {meta ? (
              <div className="flex items-center gap-2.5 rounded-lg bg-slate-950/80 px-3 py-2 backdrop-blur-md ring-1 ring-white/10">
                <span className="text-xl leading-none" aria-hidden>{meta.emoji}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm font-semibold text-white">{gestureTitle(command, isFlying)}</span>
                    <span className={`text-[11px] font-medium tabular-nums ${confident ? 'text-cyan-300' : 'text-amber-300'}`}>
                      {confident ? `${Math.round(confidence * 100)}%` : 'Hold steady…'}
                    </span>
                  </div>
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/10">
                    <div className={`h-full rounded-full ${confident ? 'bg-cyan-400' : 'bg-amber-400'}`}
                      style={{ width: `${Math.round(confidence * 100)}%`, transition: 'width 0.25s ease' }} />
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-center gap-2 rounded-lg bg-slate-950/70 px-3 py-2 backdrop-blur-md ring-1 ring-white/10">
                <Hand className="h-4 w-4 text-slate-300" />
                <span className="text-xs text-slate-200">Show your hand anywhere in view</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default WebcamFeed;

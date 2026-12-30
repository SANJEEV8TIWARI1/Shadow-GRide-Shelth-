import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CloudFog,
  Eye,
  Pause,
  Play,
  Radio,
  Shield,
  Zap,
} from 'lucide-react';

interface TouchControlsDeckProps {
  disabled: boolean;
  isPaused: boolean;
  playerHidden: boolean;
  playerCrouched: boolean;
  decoysRemaining: number;
  smokesRemaining: number;
  showHeatmap: boolean;
  /** Which segment to render: full bottom dock (portrait/desktop), left rail or right rail (compact landscape phone) */
  slot?: 'full' | 'left' | 'right';
  onMoveVector: (x: number, y: number) => void;
  onKeyHold: (key: string, pressed: boolean) => void;
  onSprintHold: (pressed: boolean) => void;
  onToggleHide: () => void;
  onThrowDecoy: () => void;
  onDeploySmoke: () => void;
  onToggleHeatmap: () => void;
  onTogglePause: () => void;
  onUnlockAudio?: () => void;
}

const JOYSTICK_RADIUS = 36;
const DEADZONE_PX = 5;

function tapHaptic(ms = 8) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore unsupported vibration APIs (e.g. iOS Safari)
  }
}

export const TouchControlsDeck: React.FC<TouchControlsDeckProps> = ({
  disabled,
  isPaused,
  playerHidden,
  playerCrouched,
  decoysRemaining,
  smokesRemaining,
  showHeatmap,
  slot = 'full',
  onMoveVector,
  onKeyHold,
  onSprintHold,
  onToggleHide,
  onThrowDecoy,
  onDeploySmoke,
  onToggleHeatmap,
  onTogglePause,
  onUnlockAudio,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [stickActive, setStickActive] = useState<boolean>(false);
  const [sprintLocked, setSprintLocked] = useState<boolean>(false);
  const [padLayout, setPadLayout] = useState<'both' | 'stick' | 'dpad'>(() =>
    slot === 'left' ? 'stick' : 'both'
  );

  // If moving between portrait full dock and landscape left rail, default stick neatly
  const effectiveLayout = slot === 'left' && padLayout === 'both' ? 'stick' : padLayout;

  const onMoveVectorRef = useRef(onMoveVector);
  onMoveVectorRef.current = onMoveVector;
  const onKeyHoldRef = useRef(onKeyHold);
  onKeyHoldRef.current = onKeyHold;
  const onSprintHoldRef = useRef(onSprintHold);
  onSprintHoldRef.current = onSprintHold;

  const resetStick = useCallback(() => {
    activePointerId.current = null;
    setStickActive(false);
    setKnobOffset({ x: 0, y: 0 });
    onMoveVectorRef.current(0, 0);
  }, []);

  const releaseAllHeldKeys = useCallback(() => {
    onKeyHoldRef.current('arrowup', false);
    onKeyHoldRef.current('arrowdown', false);
    onKeyHoldRef.current('arrowleft', false);
    onKeyHoldRef.current('arrowright', false);
  }, []);

  // Ensure inputs never stick on pause or round end
  useEffect(() => {
    if (disabled || isPaused) {
      resetStick();
      releaseAllHeldKeys();
      if (disabled) {
        setSprintLocked(false);
        onSprintHoldRef.current(false);
      }
    }
  }, [disabled, isPaused, releaseAllHeldKeys, resetStick]);

  // Clear stuck touch inputs on app switch, blur, or real unmount
  useEffect(() => {
    const onAbort = () => {
      resetStick();
      releaseAllHeldKeys();
    };
    window.addEventListener('blur', onAbort);
    document.addEventListener('visibilitychange', onAbort);
    return () => {
      window.removeEventListener('blur', onAbort);
      document.removeEventListener('visibilitychange', onAbort);
      onAbort();
      onSprintHoldRef.current(false);
    };
  }, [releaseAllHeldKeys, resetStick]);

  const updateStickFromPointer = (clientX: number, clientY: number) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const rawX = clientX - cx;
    const rawY = clientY - cy;
    const dist = Math.hypot(rawX, rawY);
    const radius = Math.min(JOYSTICK_RADIUS, rect.width * 0.34);
    const clampedDist = Math.min(radius, dist);
    const angle = Math.atan2(rawY, rawX);
    const kx = dist > 0.5 ? Math.cos(angle) * clampedDist : 0;
    const ky = dist > 0.5 ? Math.sin(angle) * clampedDist : 0;

    setKnobOffset({ x: kx, y: ky });

    if (clampedDist < DEADZONE_PX) {
      onMoveVector(0, 0);
    } else {
      // Smooth normalized output after deadzone for finer sneak-to-walk feel
      const mag = (clampedDist - DEADZONE_PX) / Math.max(1, radius - DEADZONE_PX);
      onMoveVector(Math.cos(angle) * mag, Math.sin(angle) * mag);
    }
  };

  const handleToggleSprintLock = () => {
    onUnlockAudio?.();
    tapHaptic(6);
    const next = !sprintLocked;
    setSprintLocked(next);
    onSprintHold(next);
  };

  const cycleLayout = () => {
    onUnlockAudio?.();
    tapHaptic(5);
    setPadLayout((prev) =>
      slot === 'left'
        ? prev === 'dpad'
          ? 'stick'
          : 'dpad'
        : prev === 'both'
        ? 'stick'
        : prev === 'stick'
        ? 'dpad'
        : 'both'
    );
  };

  const renderMovementControls = (isSideRail: boolean) => (
    <div
      className={`flex ${
        isSideRail ? 'flex-col gap-2' : 'items-center justify-center gap-3 sm:gap-4'
      }`}
    >
      {effectiveLayout !== 'dpad' && (
        <div className="flex flex-col items-center gap-1">
          <div
            ref={padRef}
            role="application"
            aria-label="Touch movement joystick"
            onPointerDown={(e) => {
              if (disabled) return;
              e.preventDefault();
              onUnlockAudio?.();
              tapHaptic(5);
              activePointerId.current = e.pointerId;
              setStickActive(true);
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore pointer capture errors on older mobile browsers
              }
              updateStickFromPointer(e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (activePointerId.current !== e.pointerId) return;
              e.preventDefault();
              updateStickFromPointer(e.clientX, e.clientY);
            }}
            onPointerUp={(e) => {
              if (activePointerId.current === e.pointerId) {
                resetStick();
              }
            }}
            onPointerCancel={resetStick}
            className={`relative rounded-full border-2 bg-[#101215]/95 flex items-center justify-center touch-none select-none cursor-grab active:cursor-grabbing transition-colors shadow-inner ${
              stickActive ? 'border-[#7FB08E]' : 'border-[#333840]'
            } ${isSideRail ? 'h-32 w-32' : 'h-24 w-24 sm:h-28 sm:w-28'}`}
          >
            {/* 16 subtle radial compass dial ticks matching Prototype Screen 04 */}
            {Array.from({ length: 16 }).map((_, i) => (
              <div
                key={i}
                style={{
                  transform: `rotate(${i * 22.5}deg)`,
                }}
                className="absolute inset-0 flex justify-center pointer-events-none"
              >
                <div
                  className={`mt-1.5 rounded-full ${
                    i % 4 === 0 ? 'h-2 w-[1.5px] bg-[#555D66]' : 'h-1.5 w-[1px] bg-[#363C42]'
                  }`}
                />
              </div>
            ))}
            <div className="h-14 w-14 sm:h-16 sm:w-16 rounded-full border border-[#252A30] bg-[#13161A]/60 pointer-events-none" />
            <div
              style={{
                transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
              }}
              className={`absolute h-12 w-12 rounded-full border-2 shadow-lg pointer-events-none will-change-transform transition-colors ${
                stickActive
                  ? 'border-[#A2CFAF] bg-[#558A69]'
                  : 'border-[#7FB08E] bg-[#4A7C5E]'
              }`}
            />
          </div>
          {!isSideRail && (
            <span className="text-[10px] sm:text-[11px] font-mono text-[#8E8C86]">
              Touch Stick
            </span>
          )}
        </div>
      )}

      {effectiveLayout !== 'stick' && (
        <div className="flex flex-col items-center gap-1">
          <div className="grid grid-cols-3 gap-1">
            <div />
            <button
              type="button"
              aria-label="Move Up"
              disabled={disabled}
              onPointerDown={(e) => {
                e.preventDefault();
                onUnlockAudio?.();
                tapHaptic(4);
                onKeyHold('arrowup', true);
              }}
              onPointerUp={() => onKeyHold('arrowup', false)}
              onPointerLeave={() => onKeyHold('arrowup', false)}
              onPointerCancel={() => onKeyHold('arrowup', false)}
              className="h-11 w-11 rounded border border-[#32363C] bg-[#121417] flex items-center justify-center text-[#DEDAD2] hover:bg-[#1E2126] active:bg-[#223328] active:border-[#6B9E7E] touch-none select-none cursor-pointer disabled:opacity-40"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
            <div />

            <button
              type="button"
              aria-label="Move Left"
              disabled={disabled}
              onPointerDown={(e) => {
                e.preventDefault();
                onUnlockAudio?.();
                tapHaptic(4);
                onKeyHold('arrowleft', true);
              }}
              onPointerUp={() => onKeyHold('arrowleft', false)}
              onPointerLeave={() => onKeyHold('arrowleft', false)}
              onPointerCancel={() => onKeyHold('arrowleft', false)}
              className="h-11 w-11 rounded border border-[#32363C] bg-[#121417] flex items-center justify-center text-[#DEDAD2] hover:bg-[#1E2126] active:bg-[#223328] active:border-[#6B9E7E] touch-none select-none cursor-pointer disabled:opacity-40"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <button
              type="button"
              aria-label="Move Down"
              disabled={disabled}
              onPointerDown={(e) => {
                e.preventDefault();
                onUnlockAudio?.();
                tapHaptic(4);
                onKeyHold('arrowdown', true);
              }}
              onPointerUp={() => onKeyHold('arrowdown', false)}
              onPointerLeave={() => onKeyHold('arrowdown', false)}
              onPointerCancel={() => onKeyHold('arrowdown', false)}
              className="h-11 w-11 rounded border border-[#32363C] bg-[#121417] flex items-center justify-center text-[#DEDAD2] hover:bg-[#1E2126] active:bg-[#223328] active:border-[#6B9E7E] touch-none select-none cursor-pointer disabled:opacity-40"
            >
              <ArrowDown className="w-4 h-4" />
            </button>

            <button
              type="button"
              aria-label="Move Right"
              disabled={disabled}
              onPointerDown={(e) => {
                e.preventDefault();
                onUnlockAudio?.();
                tapHaptic(4);
                onKeyHold('arrowright', true);
              }}
              onPointerUp={() => onKeyHold('arrowright', false)}
              onPointerLeave={() => onKeyHold('arrowright', false)}
              onPointerCancel={() => onKeyHold('arrowright', false)}
              className="h-11 w-11 rounded border border-[#32363C] bg-[#121417] flex items-center justify-center text-[#DEDAD2] hover:bg-[#1E2126] active:bg-[#223328] active:border-[#6B9E7E] touch-none select-none cursor-pointer disabled:opacity-40"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
          {!isSideRail && (
            <span className="text-[10px] sm:text-[11px] font-mono text-[#8E8C86]">
              Button Pad
            </span>
          )}
        </div>
      )}

      {isSideRail && (
        <button
          type="button"
          onClick={cycleLayout}
          className="text-[10px] font-mono text-[#8BC49E] hover:text-[#A9D6B8] underline underline-offset-2 py-1 cursor-pointer touch-manipulation"
        >
          {effectiveLayout === 'stick' ? 'Use D-Pad' : 'Use Stick'}
        </button>
      )}
    </div>
  );

  const renderActionButtons = (isSideRail: boolean) => (
    <div className={isSideRail ? 'w-full space-y-1.5' : 'w-full sm:w-auto space-y-1.5'}>
      <div className={`grid gap-1.5 ${isSideRail ? 'grid-cols-2' : 'grid-cols-3 sm:gap-2'}`}>
        <button
          type="button"
          disabled={disabled}
          onClick={handleToggleSprintLock}
          className={`min-h-[44px] inline-flex items-center justify-center gap-1 rounded border px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium transition-colors touch-manipulation select-none cursor-pointer disabled:opacity-40 whitespace-nowrap ${
            sprintLocked
              ? 'border-[#9E7D44] bg-[#2B2416] text-[#E6CCA0]'
              : 'border-[#32363C] bg-[#121417] text-[#DEDAD2] hover:bg-[#1E2126]'
          }`}
        >
          <Zap className="w-3.5 h-3.5 shrink-0" />
          <span>{sprintLocked ? 'Run On' : 'Sprint'}</span>
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            onUnlockAudio?.();
            tapHaptic(6);
            onToggleHide();
          }}
          className={`min-h-[44px] inline-flex items-center justify-center gap-1 rounded border px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium transition-colors touch-manipulation select-none cursor-pointer disabled:opacity-40 whitespace-nowrap ${
            playerHidden || playerCrouched
              ? 'border-[#6A8899] bg-[#1F2A30] text-[#D0E0E8]'
              : 'border-[#32363C] bg-[#121417] text-[#DEDAD2] hover:bg-[#1E2126]'
          }`}
        >
          <Shield className="w-3.5 h-3.5 shrink-0" />
          <span>{playerHidden ? 'Hidden' : playerCrouched ? 'Crouch' : 'Hide'}</span>
        </button>

        <button
          type="button"
          disabled={disabled || decoysRemaining <= 0}
          onClick={() => {
            onUnlockAudio?.();
            tapHaptic(10);
            onThrowDecoy();
          }}
          className="min-h-[44px] inline-flex items-center justify-center gap-1 rounded border border-[#6E5C3A] bg-[#241F16] px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium text-[#DCC492] hover:bg-[#2F281C] disabled:opacity-40 disabled:cursor-not-allowed transition-colors touch-manipulation select-none cursor-pointer whitespace-nowrap"
        >
          <Radio className="w-3.5 h-3.5 shrink-0" />
          <span>{isSideRail ? `D:${decoysRemaining}` : `Decoy (${decoysRemaining})`}</span>
        </button>

        <button
          type="button"
          disabled={disabled || smokesRemaining <= 0}
          onClick={() => {
            onUnlockAudio?.();
            tapHaptic(10);
            onDeploySmoke();
          }}
          className="min-h-[44px] inline-flex items-center justify-center gap-1 rounded border border-[#3B4046] bg-[#1C2024] px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium text-[#D2CEC6] hover:bg-[#262B30] disabled:opacity-40 disabled:cursor-not-allowed transition-colors touch-manipulation select-none cursor-pointer whitespace-nowrap"
        >
          <CloudFog className="w-3.5 h-3.5 shrink-0" />
          <span>{isSideRail ? `S:${smokesRemaining}` : `Smoke (${smokesRemaining})`}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onUnlockAudio?.();
            tapHaptic(5);
            onToggleHeatmap();
          }}
          className={`min-h-[44px] inline-flex items-center justify-center gap-1 rounded border px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold transition-colors touch-manipulation select-none cursor-pointer whitespace-nowrap ${
            showHeatmap
              ? 'border-[#E5B15B] bg-[#D99B3D] text-[#131517]'
              : 'border-[#32363C] bg-[#121417] text-[#DEDAD2] hover:bg-[#1E2126]'
          }`}
        >
          <Eye className="w-3.5 h-3.5 shrink-0" />
          <span>{isSideRail ? 'Heat' : 'Heatmap'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onUnlockAudio?.();
            tapHaptic(5);
            onTogglePause();
          }}
          className="min-h-[44px] inline-flex items-center justify-center gap-1 rounded border border-[#32363C] bg-[#121417] px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium text-[#DEDAD2] hover:bg-[#1E2126] transition-colors touch-manipulation select-none cursor-pointer whitespace-nowrap"
        >
          {isPaused ? <Play className="w-3.5 h-3.5 shrink-0" /> : <Pause className="w-3.5 h-3.5 shrink-0" />}
          <span>{isPaused ? 'Resume' : 'Pause'}</span>
        </button>
      </div>

      {!isSideRail && (
        <div className="flex items-center justify-between text-[10px] font-mono text-[#8E8C86] px-0.5">
          <span>Tap map to aim decoy</span>
          <button
            type="button"
            onClick={cycleLayout}
            className="text-[#8BC49E] hover:text-[#A9D6B8] underline underline-offset-2 cursor-pointer"
          >
            Pad:{' '}
            {effectiveLayout === 'both'
              ? 'Stick + Buttons'
              : effectiveLayout === 'stick'
              ? 'Stick Only'
              : 'Buttons Only'}
          </button>
        </div>
      )}
    </div>
  );

  if (slot === 'left') {
    return (
      <section
        aria-label="Touch Movement Controls"
        className="w-[156px] shrink-0 h-full flex flex-col items-center justify-center rounded border border-[#2A2E33] bg-[#15171A]/95 p-2 touch-none select-none"
      >
        {renderMovementControls(true)}
      </section>
    );
  }

  if (slot === 'right') {
    return (
      <section
        aria-label="Touch Action Controls"
        className="w-[172px] shrink-0 h-full flex flex-col items-center justify-center rounded border border-[#2A2E33] bg-[#15171A]/95 p-2 touch-none select-none"
      >
        {renderActionButtons(true)}
      </section>
    );
  }

  return (
    <section
      aria-label="Touch and On-Screen Button Controls"
      className="rounded border border-[#2A2E33] bg-[#15171A]/95 p-2.5 sm:p-3.5 touch-none select-none"
    >
      <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 sm:gap-4">
        {renderMovementControls(false)}
        {renderActionButtons(false)}
      </div>
    </section>
  );
};

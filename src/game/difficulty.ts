import { BeliefHeatmap } from './heatmap';
import { findPathAStar, manhattanDist } from './pathfinding';
import {
  Cell,
  ChaosEvent,
  ChaosEventType,
  DifficultyMode,
  GuardState,
  LevelData,
  ScannerBeam,
  SoundEvent,
} from './types';

export interface DifficultyProfile {
  id: DifficultyMode;
  label: string;
  shortDesc: string;
  guardSpeedMult: number;
  visionRange: number;
  visionAngleDeg: number;
  hearingRange: number;
  edgeChargeRate: number;
  startingDecoys: number;
  startingSmokes: number;
  patrolReverseChance: number;
  cornerScanChance: number;
  chaosMinIntervalMs: number;
  chaosMaxIntervalMs: number;
}

export const DIFFICULTY_PROFILES: Readonly<Record<DifficultyMode, DifficultyProfile>> = Object.freeze({
  easy: Object.freeze({
    id: 'easy',
    label: 'Easy',
    shortDesc: 'Slower guards, narrow vision cones, predictable patrol loops.',
    guardSpeedMult: 0.78,
    visionRange: 5.0,
    visionAngleDeg: 60,
    hearingRange: 5.2,
    edgeChargeRate: 1.85,
    startingDecoys: 4,
    startingSmokes: 3,
    patrolReverseChance: 0,
    cornerScanChance: 0,
    chaosMinIntervalMs: 0,
    chaosMaxIntervalMs: 0,
  }),
  medium: Object.freeze({
    id: 'medium',
    label: 'Medium',
    shortDesc: 'Standard patrol speed with occasional route reversals.',
    guardSpeedMult: 1.0,
    visionRange: 6.2,
    visionAngleDeg: 74,
    hearingRange: 6.8,
    edgeChargeRate: 2.9,
    startingDecoys: 3,
    startingSmokes: 2,
    patrolReverseChance: 0.16,
    cornerScanChance: 0.18,
    chaosMinIntervalMs: 0,
    chaosMaxIntervalMs: 0,
  }),
  hard: Object.freeze({
    id: 'hard',
    label: 'Hard',
    shortDesc: 'Alert guards, wider sightlines, frequent route shifts & random sweeps.',
    guardSpeedMult: 1.16,
    visionRange: 7.2,
    visionAngleDeg: 86,
    hearingRange: 8.0,
    edgeChargeRate: 4.3,
    startingDecoys: 2,
    startingSmokes: 1,
    patrolReverseChance: 0.38,
    cornerScanChance: 0.45,
    chaosMinIntervalMs: 7500,
    chaosMaxIntervalMs: 12000,
  }),
  dangerous: Object.freeze({
    id: 'dangerous',
    label: 'Dangerous',
    shortDesc: 'Unpredictable sector chaos: blackouts, laser sweeps, phantom alarms & route scrambles.',
    guardSpeedMult: 1.28,
    visionRange: 7.8,
    visionAngleDeg: 94,
    hearingRange: 8.8,
    edgeChargeRate: 5.5,
    startingDecoys: 2,
    startingSmokes: 1,
    patrolReverseChance: 0.52,
    cornerScanChance: 0.65,
    chaosMinIntervalMs: 3600,
    chaosMaxIntervalMs: 6800,
  }),
});

export function getDifficultyProfile(mode: DifficultyMode): DifficultyProfile {
  return DIFFICULTY_PROFILES[mode];
}

function getWalkableCells(level: LevelData, minDistFromSpawn = 4): Cell[] {
  const cells: Cell[] = [];
  for (let y = 1; y < level.height - 1; y++) {
    for (let x = 1; x < level.width - 1; x++) {
      if (!level.walls[y][x] && manhattanDist({ x, y }, level.spawn) >= minDistFromSpawn) {
        cells.push({ x, y });
      }
    }
  }
  return cells;
}

export function nextChaosIntervalMs(mode: DifficultyMode): number {
  const prof = DIFFICULTY_PROFILES[mode];
  if (prof.chaosMaxIntervalMs <= 0) return Number.POSITIVE_INFINITY;
  const span = prof.chaosMaxIntervalMs - prof.chaosMinIntervalMs;
  return prof.chaosMinIntervalMs + Math.random() * span;
}

export interface ChaosTriggerResult {
  event: ChaosEvent;
  soundEvent?: SoundEvent;
  scannerBeam?: ScannerBeam;
  blackoutUntil?: number;
  overclockUntil?: number;
}

/**
 * Unpredictable Chaos Director for Hard & Dangerous modes.
 * Strictly obeys the Anti-Cheating Rule: chooses random map cells, guard swaps,
 * blackouts, or scanner beams WITHOUT ever inspecting hidden player coordinates.
 */
export function triggerUnpredictableEvent(
  difficulty: DifficultyMode,
  guards: GuardState[],
  level: LevelData,
  heatmap: BeliefHeatmap,
  nowMs: number,
  lastEventType?: ChaosEventType
): ChaosTriggerResult {
  const pool: ChaosEventType[] =
    difficulty === 'dangerous'
      ? [
          'PATROL_SCRAMBLE',
          'PHANTOM_ALARM',
          'BLACKOUT_SURGE',
          'SCANNER_SWEEP',
          'OVERCLOCK_SURGE',
        ]
      : ['PATROL_SCRAMBLE', 'PHANTOM_ALARM'];

  const filtered = pool.filter((t) => t !== lastEventType);
  const chosenType = filtered[Math.floor(Math.random() * filtered.length)] ?? pool[0];
  const walkable = getWalkableCells(level, 4);
  const randomCell =
    walkable[Math.floor(Math.random() * walkable.length)] ?? { x: 11, y: 7 };

  switch (chosenType) {
    case 'PATROL_SCRAMBLE': {
      // Unexpectedly shuffle patrol routes / redirect idle guards to random map waypoints
      const patrolGuards = guards.filter(
        (g) => g.state === 'PATROL' || g.state === 'RETURN'
      );
      if (patrolGuards.length > 0) {
        patrolGuards.forEach((g) => {
          g.patrolPath.reverse();
          const randTarget =
            walkable[Math.floor(Math.random() * walkable.length)] ?? randomCell;
          g.lastKnownCell = { ...randTarget };
          g.state = 'SUSPICIOUS';
          g.stateTimer = 0;
          g.inspectPauseTimer = 0;
          g.activePath = findPathAStar(
            g.currentCell,
            randTarget,
            level.walls,
            level.width,
            level.height
          );
          g.alertPopAt = nowMs;
          g.alertPopSymbol = '?';
        });
      }
      return {
        event: {
          id: `chaos-${nowMs}-scramble`,
          type: 'PATROL_SCRAMBLE',
          label: 'Route Scramble',
          detail: 'Guards unpredictably reversed patrols and split to random sectors.',
          cell: null,
          createdAt: nowMs,
          expiresAt: nowMs + 3200,
        },
      };
    }

    case 'PHANTOM_ALARM': {
      // Electrical short / phantom noise anywhere on the grid pulls nearby guards
      const soundEvent: SoundEvent = {
        id: `chaos-sound-${nowMs}`,
        sourceCell: { ...randomCell },
        type: 'decoy',
        radius: difficulty === 'dangerous' ? 8.5 : 6.5,
        createdAt: nowMs,
        durationMs: 1400,
      };
      heatmap.injectClue(randomCell, 'sound', 0.72, level, nowMs);
      return {
        event: {
          id: `chaos-${nowMs}-alarm`,
          type: 'PHANTOM_ALARM',
          label: 'Sector Sensor Trip',
          detail: `Unexpected surge noise emitted at (${randomCell.x}, ${randomCell.y}).`,
          cell: { ...randomCell },
          createdAt: nowMs,
          expiresAt: nowMs + 2800,
        },
        soundEvent,
      };
    }

    case 'BLACKOUT_SURGE': {
      // Power flicker: lights drop for 3.2s while guards spin-scan aggressively
      guards.forEach((g) => {
        if (g.state !== 'CHASE') {
          g.facingDirection += (Math.random() > 0.5 ? 1 : -1) * Math.PI * 0.75;
        }
      });
      return {
        event: {
          id: `chaos-${nowMs}-blackout`,
          type: 'BLACKOUT_SURGE',
          label: 'Blackout Surge',
          detail: 'Sector power dropped — flashlight cones narrow while guards sweep rapidly.',
          cell: null,
          createdAt: nowMs,
          expiresAt: nowMs + 3200,
        },
        blackoutUntil: nowMs + 3200,
      };
    }

    case 'SCANNER_SWEEP': {
      const axis: 'row' | 'col' = Math.random() < 0.5 ? 'row' : 'col';
      const index =
        axis === 'row'
          ? 2 + Math.floor(Math.random() * (level.height - 4))
          : 3 + Math.floor(Math.random() * (level.width - 6));
      const scannerBeam: ScannerBeam = {
        id: `beam-${nowMs}`,
        axis,
        index,
        warnUntil: nowMs + 950,
        expiresAt: nowMs + 3600,
        triggered: false,
      };
      return {
        event: {
          id: `chaos-${nowMs}-scanner`,
          type: 'SCANNER_SWEEP',
          label: 'Security Laser Sweep',
          detail: `Laser barrier charging across ${axis === 'row' ? `Row ${index}` : `Col ${index}`}!`,
          cell: null,
          createdAt: nowMs,
          expiresAt: nowMs + 3600,
        },
        scannerBeam,
      };
    }

    case 'OVERCLOCK_SURGE': {
      // Sudden guard overclock: guards accelerate for 4s and inspect random corridor
      const candidate = guards[Math.floor(Math.random() * guards.length)];
      if (candidate && candidate.state !== 'CHASE') {
        candidate.lastKnownCell = { ...randomCell };
        candidate.state = 'SEARCH';
        candidate.stateTimer = 0;
        candidate.suspicion = Math.max(candidate.suspicion, 78);
        candidate.activePath = [];
        candidate.alertPopAt = nowMs;
        candidate.alertPopSymbol = '!';
        heatmap.injectClue(randomCell, 'sound', 0.85, level, nowMs);
      }
      return {
        event: {
          id: `chaos-${nowMs}-overclock`,
          type: 'OVERCLOCK_SURGE',
          label: 'Guard Overclock Surge',
          detail: `${candidate?.id ?? 'Guard'} boosted speed and swept toward (${randomCell.x}, ${randomCell.y}).`,
          cell: { ...randomCell },
          createdAt: nowMs,
          expiresAt: nowMs + 4000,
        },
        overclockUntil: nowMs + 4000,
      };
    }
  }
}

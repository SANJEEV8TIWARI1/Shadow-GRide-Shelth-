import { getDifficultyProfile } from './difficulty';
import { BeliefHeatmap } from './heatmap';
import { findPathAStar, manhattanDist, sameCell } from './pathfinding';
import { RadioSystem } from './radio';
import {
  Cell,
  DifficultyMode,
  GuardAIState,
  GuardFootstepMode,
  GuardMode,
  GuardObservation,
  GuardState,
  LevelData,
} from './types';

interface StepCadence {
  mode: GuardFootstepMode;
  strideCells: number;
  intensity: number;
}

const GUARD_STEP_CADENCE: Record<GuardAIState, StepCadence> = {
  PATROL: { mode: 'patrol', strideCells: 0.88, intensity: 0.42 },
  RETURN: { mode: 'return', strideCells: 0.86, intensity: 0.4 },
  SUSPICIOUS: { mode: 'suspicious', strideCells: 0.72, intensity: 0.65 },
  SEARCH: { mode: 'search', strideCells: 0.62, intensity: 0.84 },
  CHASE: { mode: 'chase', strideCells: 0.5, intensity: 1.0 },
};

function lerpAngle(current: number, target: number, t: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, t);
}

export function createGuardsForLevel(
  level: LevelData,
  difficulty: DifficultyMode = 'medium'
): GuardState[] {
  const profile = getDifficultyProfile(difficulty);
  return level.patrolPaths.map((patrolPath, idx) => {
    const start = patrolPath[0] ?? { x: 2, y: 2 };
    const next = patrolPath[1] ?? start;
    const initialAngle = Math.atan2(next.y - start.y, next.x - start.x);
    return {
      id: `G${idx + 1}`,
      label: `Guard ${idx + 1}`,
      currentCell: { ...start },
      posX: start.x + 0.5,
      posY: start.y + 0.5,
      facingDirection: initialAngle,
      patrolPath: patrolPath.map((c) => ({ ...c })),
      patrolIndex: 1 % patrolPath.length,
      state: 'PATROL',
      lastKnownCell: null,
      suspicion: 0,
      detectionProgress: 0,
      assignedSearchCells: [],
      activePath: [],
      stateTimer: 0,
      visionRange: profile.visionRange,
      visionAngleDeg: profile.visionAngleDeg,
      hearingRange: profile.hearingRange,
      inspectPauseTimer: 0,
      regionBias: idx % 4,
      lastClueType: null,
      alertPopAt: 0,
      alertPopSymbol: null,
      strideAccum: (idx * 0.27) % 0.6, // Offset phases so guards don't march in robotic unison
      strideFoot: idx % 2 === 0 ? 'left' : 'right',
      pendingFootstep: null,
    };
  });
}

function moveGuardAlongPath(
  guard: GuardState,
  targetCell: Cell | null,
  speedCellsPerSec: number,
  dtSec: number,
  level: LevelData
): boolean {
  if (!targetCell) return true;

  if (sameCell(guard.currentCell, targetCell)) {
    const cx = targetCell.x + 0.5;
    const cy = targetCell.y + 0.5;
    const dx = cx - guard.posX;
    const dy = cy - guard.posY;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.08) {
      guard.posX = cx;
      guard.posY = cy;
      return true;
    }
    const step = Math.min(dist, speedCellsPerSec * dtSec);
    guard.posX += (dx / dist) * step;
    guard.posY += (dy / dist) * step;
    return false;
  }

  const pathEnd = guard.activePath[guard.activePath.length - 1];
  if (guard.activePath.length === 0 || !sameCell(pathEnd ?? null, targetCell)) {
    guard.activePath = findPathAStar(
      guard.currentCell,
      targetCell,
      level.walls,
      level.width,
      level.height
    );
  }

  const nextWaypoint = guard.activePath[0];
  if (!nextWaypoint) {
    return true;
  }

  const tx = nextWaypoint.x + 0.5;
  const ty = nextWaypoint.y + 0.5;
  const dx = tx - guard.posX;
  const dy = ty - guard.posY;
  const dist = Math.hypot(dx, dy);

  if (dist > 0.001) {
    const desiredAngle = Math.atan2(dy, dx);
    guard.facingDirection = lerpAngle(guard.facingDirection, desiredAngle, dtSec * 9.5);
  }

  const step = speedCellsPerSec * dtSec;
  if (dist <= step) {
    guard.posX = tx;
    guard.posY = ty;
    guard.currentCell = { ...nextWaypoint };
    guard.activePath.shift();
    return guard.activePath.length === 0 && sameCell(guard.currentCell, targetCell);
  }

  guard.posX += (dx / dist) * step;
  guard.posY += (dy / dist) * step;
  guard.currentCell = {
    x: Math.floor(guard.posX),
    y: Math.floor(guard.posY),
  };
  return false;
}

/**
 * Guard State Machine & Decision Logic (Section 4.3, 5.5 Anti-Cheating Rule)
 *
 * Strictly receives ONLY `GuardObservation`, NEVER `PlayerState`.
 * Includes edge-cone detection tension (`detectionProgress`) at far range (> 4.2 cells)
 * for exciting near-miss stealth moments while preserving immediate CHASE inside 4.2 cells.
 */
export function updateGuard(
  guard: GuardState,
  observations: GuardObservation,
  allGuardCells: Cell[],
  mode: GuardMode,
  heatmap: BeliefHeatmap,
  radio: RadioSystem,
  level: LevelData,
  dtSec: number,
  nowMs: number,
  difficulty: DifficultyMode = 'medium',
  extraSpeedMult = 1
): void {
  const profile = getDifficultyProfile(difficulty);
  const speedScale = profile.guardSpeedMult * extraSpeedMult;
  const prevX = guard.posX;
  const prevY = guard.posY;
  guard.pendingFootstep = null;
  guard.stateTimer += dtSec;

  // 1. Direct Sighting
  if (observations.visibleTarget) {
    const observedCell = observations.visibleTarget.cell;
    const dist = observations.visibleTarget.distance;

    // Immediate CHASE if already chasing/searching or within 4.2 cells;
    // otherwise builds tension scaled by difficulty so edge-peeking feels fair and thrilling!
    const chargeRate = dist <= 4.2 || guard.state === 'CHASE' ? 100 : profile.edgeChargeRate;
    guard.detectionProgress = Math.min(1, guard.detectionProgress + chargeRate * dtSec);

    if (guard.detectionProgress >= 1) {
      const wasChasing = guard.state === 'CHASE';
      guard.lastKnownCell = { ...observedCell };
      guard.state = 'CHASE';
      guard.suspicion = 100;
      guard.lastClueType = 'sighting';
      guard.inspectPauseTimer = 0;
      if (!wasChasing) {
        guard.stateTimer = 0;
        guard.alertPopAt = nowMs;
        guard.alertPopSymbol = '!';
      }

      if (mode === 'smart') {
        heatmap.injectClue(observedCell, 'sighting', 1.0, level, nowMs);
        radio.broadcast(
          guard.id,
          guard.currentCell,
          observedCell,
          'sighting',
          1.0,
          nowMs,
          allGuardCells
        );
      }
    } else {
      // Edge-cone spot: turn toward observed silhouette as SUSPICIOUS first
      guard.lastKnownCell = { ...observedCell };
      if (guard.state === 'PATROL' || guard.state === 'RETURN') {
        guard.state = 'SUSPICIOUS';
        guard.stateTimer = 0;
        guard.alertPopAt = nowMs;
        guard.alertPopSymbol = '?';
      }
      guard.suspicion = Math.max(guard.suspicion, Math.round(guard.detectionProgress * 95));
      const lookAngle = Math.atan2(
        observedCell.y + 0.5 - guard.posY,
        observedCell.x + 0.5 - guard.posX
      );
      guard.facingDirection = lerpAngle(guard.facingDirection, lookAngle, dtSec * 8);
    }
  } else {
    guard.detectionProgress = Math.max(0, guard.detectionProgress - 1.4 * dtSec);

    if (observations.soundClue) {
      // 2. Direct Sound Clue within hearing range
      const clue = observations.soundClue;
      const shouldReact =
        guard.state === 'PATROL' ||
        guard.state === 'RETURN' ||
        guard.state === 'SUSPICIOUS' ||
        guard.state === 'SEARCH';

      if (shouldReact) {
        const distToNew = manhattanDist(guard.currentCell, clue.sourceCell);
        const distToOld = guard.lastKnownCell
          ? manhattanDist(guard.currentCell, guard.lastKnownCell)
          : Infinity;

        if (
          guard.state === 'PATROL' ||
          guard.state === 'RETURN' ||
          !guard.lastKnownCell ||
          distToNew <= distToOld + 2
        ) {
          guard.lastKnownCell = { ...clue.sourceCell };
          guard.activePath = [];
        }

        if (guard.state !== 'CHASE') {
          if (guard.state === 'PATROL' || guard.state === 'RETURN') {
            guard.alertPopAt = nowMs;
            guard.alertPopSymbol = '?';
          }
          guard.state = 'SUSPICIOUS';
          guard.suspicion = Math.max(guard.suspicion, Math.round(clue.confidence * 85));
          guard.lastClueType = 'sound';
          guard.stateTimer = 0;
          guard.inspectPauseTimer = 0;
        }

        if (mode === 'smart') {
          heatmap.injectClue(clue.sourceCell, 'sound', clue.confidence, level, nowMs);
          radio.broadcast(
            guard.id,
            guard.currentCell,
            clue.sourceCell,
            'sound',
            clue.confidence,
            nowMs,
            allGuardCells
          );
        }
      }
    } else if (mode === 'smart' && observations.radioClues.length > 0 && guard.state !== 'CHASE') {
      // 3. Radio Alerts (Smart Mode only)
      const latestRadio = observations.radioClues[observations.radioClues.length - 1];
      const isFresh = nowMs - latestRadio.timestamp < 1400;
      if (isFresh && (guard.state === 'PATROL' || guard.state === 'RETURN')) {
        guard.state = latestRadio.clueType === 'sighting' ? 'SEARCH' : 'SUSPICIOUS';
        guard.lastKnownCell = { ...latestRadio.observedCell };
        guard.suspicion = Math.max(guard.suspicion, Math.round(latestRadio.confidence * 75));
        guard.lastClueType = 'radio';
        guard.stateTimer = 0;
        guard.activePath = [];
        guard.alertPopAt = nowMs;
        guard.alertPopSymbol = '?';
      }
    }
  }

  // 4. Execute current state behavior
  switch (guard.state) {
    case 'PATROL': {
      guard.suspicion = Math.max(0, guard.suspicion - 15 * dtSec);
      const waypoint = guard.patrolPath[guard.patrolIndex] ?? guard.patrolPath[0];
      const arrived = moveGuardAlongPath(guard, waypoint, 2.05 * speedScale, dtSec, level);
      if (arrived) {
        if (guard.inspectPauseTimer <= 0) {
          guard.inspectPauseTimer = difficulty === 'easy' ? 0.65 : difficulty === 'dangerous' ? 0.35 : 0.45;
        } else {
          if (profile.cornerScanChance > 0) {
            guard.facingDirection += Math.sin(guard.stateTimer * 6.2 + guard.regionBias) * dtSec * 3.1 * profile.cornerScanChance * 2;
          }
          guard.inspectPauseTimer -= dtSec;
          if (guard.inspectPauseTimer <= 0) {
            if (profile.patrolReverseChance > 0 && Math.random() < profile.patrolReverseChance) {
              guard.patrolPath.reverse();
              guard.patrolIndex = Math.floor(Math.random() * guard.patrolPath.length);
            } else {
              guard.patrolIndex = (guard.patrolIndex + 1) % guard.patrolPath.length;
            }
            guard.activePath = [];
          }
        }
      }
      break;
    }

    case 'CHASE': {
      if (observations.visibleTarget) {
        moveGuardAlongPath(guard, guard.lastKnownCell, 3.25 * speedScale, dtSec, level);
        guard.stateTimer = 0;
      } else {
        const reachedLastKnown = moveGuardAlongPath(
          guard,
          guard.lastKnownCell,
          3.1 * speedScale,
          dtSec,
          level
        );
        if (reachedLastKnown || guard.stateTimer > 1.3) {
          if (mode === 'smart') {
            guard.state = 'SEARCH';
            guard.stateTimer = 0;
            guard.inspectPauseTimer = 0.3;
            guard.activePath = [];
          } else {
            guard.state = 'RETURN';
            guard.stateTimer = 0;
            guard.suspicion = 15;
            guard.activePath = [];
          }
        }
      }
      break;
    }

    case 'SUSPICIOUS': {
      const target = guard.lastKnownCell;
      const arrived = moveGuardAlongPath(guard, target, 2.45 * speedScale, dtSec, level);
      if (arrived) {
        guard.facingDirection += Math.sin(guard.stateTimer * 4.5) * dtSec * 2.4;
        if (guard.inspectPauseTimer <= 0) {
          guard.inspectPauseTimer = mode === 'smart' ? 1.5 : 1.1;
        } else {
          guard.inspectPauseTimer -= dtSec;
          if (guard.inspectPauseTimer <= 0) {
            if (mode === 'smart') {
              guard.state = 'SEARCH';
              guard.stateTimer = 0;
              guard.activePath = [];
            } else {
              guard.state = 'RETURN';
              guard.stateTimer = 0;
              guard.suspicion = 0;
              guard.activePath = [];
            }
          }
        }
      } else if (guard.stateTimer > 6.5) {
        guard.state = mode === 'smart' ? 'SEARCH' : 'RETURN';
        guard.stateTimer = 0;
        guard.activePath = [];
      }
      break;
    }

    case 'SEARCH': {
      if (mode === 'simple') {
        guard.state = 'RETURN';
        guard.stateTimer = 0;
        guard.activePath = [];
        break;
      }

      const searchTarget =
        guard.assignedSearchCells[0] ??
        heatmap.getHighestSuspicionCell()?.cell ??
        guard.lastKnownCell;

      guard.suspicion = Math.max(25, 90 - guard.stateTimer * 7);

      if (!searchTarget || guard.stateTimer > 9.5) {
        guard.state = 'RETURN';
        guard.stateTimer = 0;
        guard.suspicion = 10;
        guard.assignedSearchCells = [];
        guard.activePath = [];
        break;
      }

      const arrived = moveGuardAlongPath(guard, searchTarget, 2.55 * speedScale, dtSec, level);
      if (arrived) {
        guard.facingDirection += Math.sin(guard.stateTimer * 5.2) * dtSec * 3.0;
        if (guard.inspectPauseTimer <= 0) {
          guard.inspectPauseTimer = 0.65;
        } else {
          guard.inspectPauseTimer -= dtSec;
          if (guard.inspectPauseTimer <= 0) {
            guard.assignedSearchCells.shift();
            guard.activePath = [];
            if (
              guard.assignedSearchCells.length === 0 &&
              heatmap.getTotalSuspicionMass() < 0.8
            ) {
              guard.state = 'RETURN';
              guard.stateTimer = 0;
              guard.activePath = [];
            }
          }
        }
      }
      break;
    }

    case 'RETURN': {
      guard.suspicion = Math.max(0, guard.suspicion - 22 * dtSec);
      const returnWaypoint = guard.patrolPath[guard.patrolIndex] ?? guard.patrolPath[0];
      const arrived = moveGuardAlongPath(guard, returnWaypoint, 2.1 * speedScale, dtSec, level);
      if (arrived || guard.stateTimer > 12) {
        guard.state = 'PATROL';
        guard.stateTimer = 0;
        guard.suspicion = 0;
        guard.lastKnownCell = null;
        guard.lastClueType = null;
        guard.activePath = [];
      }
      break;
    }
  }

  // 5. Emit physical boot footstep events purely from guard locomotion (no player knowledge)
  const movedDist = Math.hypot(guard.posX - prevX, guard.posY - prevY);
  if (movedDist > 0.0005) {
    const cadence = GUARD_STEP_CADENCE[guard.state];
    const nextAccum = guard.strideAccum + movedDist;
    if (nextAccum >= cadence.strideCells) {
      guard.strideAccum = nextAccum % cadence.strideCells;
      const foot = guard.strideFoot;
      guard.strideFoot = foot === 'left' ? 'right' : 'left';
      guard.pendingFootstep = {
        guardId: guard.id,
        x: guard.posX,
        y: guard.posY,
        mode: cadence.mode,
        intensity: cadence.intensity,
        foot,
      };
    } else {
      guard.strideAccum = nextAccum;
    }
  } else {
    // Partially prime stride so the first step after pausing plays briskly
    const cadence = GUARD_STEP_CADENCE[guard.state];
    guard.strideAccum = Math.min(guard.strideAccum, cadence.strideCells * 0.72);
  }
}

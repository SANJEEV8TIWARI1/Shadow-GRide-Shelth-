import { euclideanDist, hasLineOfSight, inBounds } from './pathfinding';
import {
  Cell,
  GuardObservation,
  GuardState,
  LevelData,
  PlayerState,
  RadioMessage,
  SmokeCloud,
  SoundEvent,
} from './types';

function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function isPointInsideSmoke(px: number, py: number, smokes: SmokeCloud[]): boolean {
  for (const s of smokes) {
    const cx = s.centerCell.x + 0.5;
    const cy = s.centerCell.y + 0.5;
    if (Math.hypot(px - cx, py - cy) <= s.radius) {
      return true;
    }
  }
  return false;
}

function rayBlockedBySmoke(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  smokes: SmokeCloud[]
): boolean {
  if (smokes.length === 0) return false;
  const steps = Math.ceil(Math.hypot(bx - ax, by - ay) * 3);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const sx = ax + (bx - ax) * t;
    const sy = ay + (by - ay) * t;
    if (isPointInsideSmoke(sx, sy, smokes)) {
      return true;
    }
  }
  return false;
}

/**
 * Computes all grid cells currently inside the guard's vision cone and unobstructed by walls/smoke.
 */
export function computeGuardVisibleCells(
  guard: GuardState,
  level: LevelData,
  smokes: SmokeCloud[] = []
): Cell[] {
  const visible: Cell[] = [];
  const halfConeRad = ((guard.visionAngleDeg / 2) * Math.PI) / 180;
  const maxR = Math.ceil(guard.visionRange);

  const minX = Math.max(0, guard.currentCell.x - maxR);
  const maxX = Math.min(level.width - 1, guard.currentCell.x + maxR);
  const minY = Math.max(0, guard.currentCell.y - maxR);
  const maxY = Math.min(level.height - 1, guard.currentCell.y + maxR);

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (level.walls[y][x]) continue;
      const dist = euclideanDist(guard.posX, guard.posY, x + 0.5, y + 0.5);
      if (dist > guard.visionRange) continue;

      if (dist > 0.75) {
        const angleToCell = Math.atan2(y + 0.5 - guard.posY, x + 0.5 - guard.posX);
        const diff = Math.abs(normalizeAngle(angleToCell - guard.facingDirection));
        if (diff > halfConeRad) continue;
      }

      if (
        hasLineOfSight(guard.currentCell, { x, y }, level.walls, level.width, level.height) &&
        !rayBlockedBySmoke(guard.posX, guard.posY, x + 0.5, y + 0.5, smokes)
      ) {
        visible.push({ x, y });
      }
    }
  }

  return visible;
}

/**
 * Perception Boundary (Section 5.1, 5.2, 5.5 Anti-Cheating Rule)
 *
 * This module is the ONLY place where player coordinates are evaluated against
 * guard vision cones, Bresenham LOS, smoke concealment, and sound hearing radii.
 * It outputs a sanitized GuardObservation object — never the PlayerState itself.
 */
export function gatherGuardObservation(
  guard: GuardState,
  player: PlayerState,
  soundEvents: SoundEvent[],
  radioInbox: RadioMessage[],
  level: LevelData,
  nowMs: number,
  smokes: SmokeCloud[] = []
): GuardObservation {
  const visibleCells = computeGuardVisibleCells(guard, level, smokes);

  // 1. Vision Detection (FR-03): range + cone + unobstructed Bresenham LOS + smoke/hide check
  let visibleTarget: GuardObservation['visibleTarget'] = null;
  const distToPlayer = euclideanDist(guard.posX, guard.posY, player.posX, player.posY);

  const playerInSmoke = isPointInsideSmoke(player.posX, player.posY, smokes);

  // Hide Sections ('H') provide complete stealth cover: guards cannot spot the player inside
  if (!player.isHidden) {
    const effectiveVisionRange = playerInSmoke
      ? 0.9
      : player.isCrouched
      ? Math.min(guard.visionRange, 4.9)
      : guard.visionRange;

    if (distToPlayer <= effectiveVisionRange) {
      const halfConeRad = ((guard.visionAngleDeg / 2) * Math.PI) / 180;
      const angleToPlayer = Math.atan2(player.posY - guard.posY, player.posX - guard.posX);
      const angleDiff = Math.abs(normalizeAngle(angleToPlayer - guard.facingDirection));

      const insideCone = distToPlayer < 0.85 || angleDiff <= halfConeRad;

      if (
        insideCone &&
        inBounds(player.currentCell.x, player.currentCell.y, level.width, level.height) &&
        hasLineOfSight(guard.currentCell, player.currentCell, level.walls, level.width, level.height) &&
        !rayBlockedBySmoke(guard.posX, guard.posY, player.posX, player.posY, smokes)
      ) {
        visibleTarget = {
          cell: { ...player.currentCell },
          distance: distToPlayer,
          timestamp: nowMs,
        };
      }
    }
  }

  // 2. Sound Detection (FR-04): sound event within event radius + guard hearing sensitivity
  let soundClue: GuardObservation['soundClue'] = null;
  let bestConfidence = -1;

  for (const ev of soundEvents) {
    const age = nowMs - ev.createdAt;
    if (age < 0 || age > 1600) continue;

    const distToSound = euclideanDist(
      guard.posX,
      guard.posY,
      ev.sourceCell.x + 0.5,
      ev.sourceCell.y + 0.5
    );

    const maxHearDist = Math.min(ev.radius, guard.hearingRange);
    if (distToSound <= maxHearDist) {
      const confidence = Math.max(0.25, 1 - distToSound / (maxHearDist + 0.5));
      if (confidence > bestConfidence) {
        bestConfidence = confidence;
        soundClue = {
          sourceCell: { ...ev.sourceCell },
          type: ev.type,
          confidence,
          timestamp: ev.createdAt,
        };
      }
    }
  }

  return Object.freeze({
    guardId: guard.id,
    visibleTarget: visibleTarget
      ? Object.freeze({ ...visibleTarget, cell: Object.freeze({ ...visibleTarget.cell }) })
      : null,
    soundClue: soundClue
      ? Object.freeze({ ...soundClue, sourceCell: Object.freeze({ ...soundClue.sourceCell }) })
      : null,
    radioClues: Object.freeze(
      radioInbox.map((msg) =>
        Object.freeze({
          ...msg,
          observedCell: Object.freeze({ ...msg.observedCell }),
        })
      )
    ) as RadioMessage[],
    visibleCells,
  });
}

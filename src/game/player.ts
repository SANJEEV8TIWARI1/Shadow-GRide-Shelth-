import { getDifficultyProfile } from './difficulty';
import { hasLineOfSight, inBounds } from './pathfinding';
import { Cell, DifficultyMode, LevelData, MovementMode, PlayerState, SmokeCloud, SoundEvent, ThrownDecoy } from './types';

export function createInitialPlayer(level: LevelData, difficulty: DifficultyMode = 'medium'): PlayerState {
  const spawn = level.spawn;
  const profile = getDifficultyProfile(difficulty);
  return {
    currentCell: { ...spawn },
    previousCell: { ...spawn },
    posX: spawn.x + 0.5,
    posY: spawn.y + 0.5,
    facingAngle: 0,
    movementMode: 'walk',
    isHidden: level.grid[spawn.y][spawn.x] === 'hiding',
    isCrouched: false,
    decoysRemaining: profile.startingDecoys,
    smokesRemaining: profile.startingSmokes,
    stepSoundCooldown: 0,
    stepSide: 1,
    trail: [],
    footstepParticles: [],
  };
}

function isWalkableAt(px: number, py: number, radius: number, level: LevelData): boolean {
  const corners = [
    { x: Math.floor(px - radius), y: Math.floor(py - radius) },
    { x: Math.floor(px + radius), y: Math.floor(py - radius) },
    { x: Math.floor(px - radius), y: Math.floor(py + radius) },
    { x: Math.floor(px + radius), y: Math.floor(py + radius) },
  ];

  for (const c of corners) {
    if (!inBounds(c.x, c.y, level.width, level.height)) return false;
    if (level.walls[c.y][c.x]) return false;
  }
  return true;
}

export function updatePlayer(
  player: PlayerState,
  inputDir: { x: number; y: number },
  mode: MovementMode,
  level: LevelData,
  dtSec: number,
  nowMs: number,
  emitSound: (ev: SoundEvent) => void
): void {
  player.movementMode = mode;
  player.stepSoundCooldown = Math.max(0, player.stepSoundCooldown - dtSec);

  // Prune motion trail & advance subtle footstep particles
  player.trail = player.trail.filter((pt) => nowMs - pt.bornAt < 420);
  player.footstepParticles = player.footstepParticles.filter((p) => {
    if (nowMs - p.bornAt >= p.lifeMs) return false;
    p.x += p.vx * dtSec;
    p.y += p.vy * dtSec;
    p.vx *= Math.max(0, 1 - 4.5 * dtSec);
    p.vy *= Math.max(0, 1 - 4.5 * dtSec);
    return true;
  });

  const mag = Math.hypot(inputDir.x, inputDir.y);
  if (mag < 0.01) {
    player.isHidden = level.grid[player.currentCell.y][player.currentCell.x] === 'hiding';
    return;
  }

  const nx = inputDir.x / mag;
  const ny = inputDir.y / mag;
  player.facingAngle = Math.atan2(ny, nx);

  const speed = mode === 'sneak' ? 2.25 : mode === 'sprint' ? 5.25 : 3.65;
  const collisionRadius = 0.28;

  const tryX = player.posX + nx * speed * dtSec;
  if (isWalkableAt(tryX, player.posY, collisionRadius, level)) {
    player.posX = tryX;
  }

  const tryY = player.posY + ny * speed * dtSec;
  if (isWalkableAt(player.posX, tryY, collisionRadius, level)) {
    player.posY = tryY;
  }

  const lastTrail = player.trail[player.trail.length - 1];
  if (
    !lastTrail ||
    Math.hypot(player.posX - lastTrail.x, player.posY - lastTrail.y) > 0.28
  ) {
    player.trail.push({ x: player.posX, y: player.posY, bornAt: nowMs });
  }

  const newCellX = Math.floor(player.posX);
  const newCellY = Math.floor(player.posY);
  let crossedCell = false;

  if (
    inBounds(newCellX, newCellY, level.width, level.height) &&
    !level.walls[newCellY][newCellX]
  ) {
    if (newCellX !== player.currentCell.x || newCellY !== player.currentCell.y) {
      player.previousCell = { ...player.currentCell };
      player.currentCell = { x: newCellX, y: newCellY };
      crossedCell = true;
    }
  }

  // Spawn subtle footstep print + dust particles on stride or grid cell crossing
  const lastPrint = [...player.footstepParticles].reverse().find((p) => p.kind === 'print');
  const distSincePrint = lastPrint
    ? Math.hypot(player.posX - lastPrint.x, player.posY - lastPrint.y)
    : Infinity;
  const strideDist = mode === 'sneak' ? 0.44 : mode === 'sprint' ? 0.36 : 0.4;

  if (crossedCell || distSincePrint >= strideDist) {
    const perpX = -ny;
    const perpY = nx;
    const sideOffset = player.stepSide * 0.13;
    player.stepSide = player.stepSide === 1 ? -1 : 1;

    const footX = player.posX + perpX * sideOffset;
    const footY = player.posY + perpY * sideOffset;

    player.footstepParticles.push({
      x: footX,
      y: footY,
      vx: 0,
      vy: 0,
      angle: player.facingAngle,
      kind: 'print',
      mode,
      bornAt: nowMs,
      lifeMs: mode === 'sneak' ? 560 : mode === 'sprint' ? 760 : 680,
    });

    const dustCount = mode === 'sneak' ? 1 : mode === 'sprint' ? 3 : 2;
    for (let i = 0; i < dustCount; i++) {
      const spread = (Math.random() - 0.5) * 1.1;
      const backAngle = player.facingAngle + Math.PI + spread;
      const puffSpeed = (mode === 'sneak' ? 0.25 : mode === 'sprint' ? 0.75 : 0.45) * (0.6 + Math.random() * 0.7);
      player.footstepParticles.push({
        x: footX + (Math.random() - 0.5) * 0.08,
        y: footY + (Math.random() - 0.5) * 0.08,
        vx: Math.cos(backAngle) * puffSpeed,
        vy: Math.sin(backAngle) * puffSpeed,
        angle: backAngle,
        kind: 'dust',
        mode,
        bornAt: nowMs,
        lifeMs: mode === 'sneak' ? 380 : mode === 'sprint' ? 560 : 480,
      });
    }

    if (player.footstepParticles.length > 64) {
      player.footstepParticles.splice(0, player.footstepParticles.length - 64);
    }
  }

  player.isHidden = level.grid[player.currentCell.y][player.currentCell.x] === 'hiding';

  // Emit footstep sound events unless sneaking or quietly stepping inside a Hide Section
  const shouldEmitStep = mode === 'sprint' || (mode !== 'sneak' && !player.isHidden);
  if (shouldEmitStep && player.stepSoundCooldown <= 0) {
    const isSprint = mode === 'sprint';
    player.stepSoundCooldown = isSprint ? 0.34 : 0.56;
    emitSound({
      id: `snd-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
      sourceCell: { ...player.currentCell },
      type: isSprint ? 'sprint' : 'footstep',
      radius: isSprint ? 5.6 : 3.1,
      createdAt: nowMs,
      durationMs: isSprint ? 950 : 720,
    });
  }
}

export function resolveDecoyTarget(
  player: PlayerState,
  targetCell: Cell | null,
  level: LevelData
): Cell | null {
  const maxRange = 6.5;

  if (targetCell) {
    const dx = targetCell.x + 0.5 - player.posX;
    const dy = targetCell.y + 0.5 - player.posY;
    const dist = Math.hypot(dx, dy);

    if (
      dist <= maxRange &&
      inBounds(targetCell.x, targetCell.y, level.width, level.height) &&
      !level.walls[targetCell.y][targetCell.x] &&
      hasLineOfSight(player.currentCell, targetCell, level.walls, level.width, level.height)
    ) {
      return { ...targetCell };
    }

    // Ray-march toward clicked cell up to maxRange, stopping before any wall
    if (dist > 0.25) {
      const dirX = dx / dist;
      const dirY = dy / dist;
      const steps = Math.min(maxRange, dist);
      let bestCell: Cell | null = null;
      for (let d = 1.0; d <= steps; d += 0.5) {
        const cx = Math.floor(player.posX + dirX * d);
        const cy = Math.floor(player.posY + dirY * d);
        if (!inBounds(cx, cy, level.width, level.height) || level.walls[cy][cx]) {
          break;
        }
        if (hasLineOfSight(player.currentCell, { x: cx, y: cy }, level.walls, level.width, level.height)) {
          bestCell = { x: cx, y: cy };
        } else {
          break;
        }
      }
      if (bestCell && (bestCell.x !== player.currentCell.x || bestCell.y !== player.currentCell.y)) {
        return bestCell;
      }
    }
    return null;
  }

  // Keyboard throw ('E'): throw along facing direction up to 4 cells
  for (let dist = 4; dist >= 1; dist--) {
    const tx = Math.round(player.currentCell.x + Math.cos(player.facingAngle) * dist);
    const ty = Math.round(player.currentCell.y + Math.sin(player.facingAngle) * dist);
    if (
      inBounds(tx, ty, level.width, level.height) &&
      !level.walls[ty][tx] &&
      hasLineOfSight(player.currentCell, { x: tx, y: ty }, level.walls, level.width, level.height)
    ) {
      return { x: tx, y: ty };
    }
  }
  return null;
}

/**
 * Throws a decoy projectile that arcs toward the target cell and triggers
 * a SoundEvent on landing.
 */
export function launchPlayerDecoy(
  player: PlayerState,
  targetCell: Cell | null,
  level: LevelData,
  nowMs: number
): ThrownDecoy | null {
  if (player.decoysRemaining <= 0) return null;
  const chosen = resolveDecoyTarget(player, targetCell, level);
  if (!chosen) return null;

  player.decoysRemaining -= 1;
  const dist = Math.hypot(chosen.x + 0.5 - player.posX, chosen.y + 0.5 - player.posY);
  const flightMs = Math.max(120, Math.min(340, Math.round(dist * 52)));

  return {
    id: `proj-${nowMs}-${Math.random().toString(36).slice(2, 5)}`,
    startX: player.posX,
    startY: player.posY,
    targetCell: chosen,
    createdAt: nowMs,
    flightMs,
    landed: false,
  };
}

/**
 * Deploys a tactical Smoke Bomb at the player's cell that blocks guard vision cones
 * and forces guards to search using last known information.
 */
export function deploySmokeBomb(
  player: PlayerState,
  nowMs: number
): SmokeCloud | null {
  if (player.smokesRemaining <= 0) return null;
  player.smokesRemaining -= 1;
  return {
    id: `smoke-${nowMs}`,
    centerCell: { ...player.currentCell },
    radius: 1.85,
    createdAt: nowMs,
    durationMs: 4200,
  };
}

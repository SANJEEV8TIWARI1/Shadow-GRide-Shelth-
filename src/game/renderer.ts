import { BeliefHeatmap } from './heatmap';
import { findPathAStar } from './pathfinding';
import { resolveDecoyTarget } from './player';
import { ActiveRadioVisual } from './radio';
import {
  CanvasParticle,
  Cell,
  FloatingCallout,
  GuardAIState,
  GuardMode,
  GuardShockwave,
  GuardState,
  IntelCore,
  LevelData,
  PlayerState,
  ScannerBeam,
  SmokeCloud,
  SoundEvent,
  ThrownDecoy,
} from './types';

export const CELL_SIZE = 40; // 24 * 40 = 960px, 16 * 40 = 640px

// Grounded tactical lighting & signal palette matching prototype design tokens
const GUARD_STATE_COLOR: Record<GuardAIState, string> = {
  PATROL: '#8A939E',
  SUSPICIOUS: '#C9A45A',
  CHASE: '#C94B3E',
  SEARCH: '#D47E3A',
  RETURN: '#6D9AA8',
};

const GUARD_CONE_COLOR: Record<GuardAIState, [number, number, number]> = {
  PATROL: [248, 224, 174],     // Warm halogen flashlight beam
  SUSPICIOUS: [240, 178, 82],  // Focused amber beam
  CHASE: [224, 88, 72],        // High-alert tactical red-amber
  SEARCH: [236, 148, 78],      // Warm sweep beam
  RETURN: [214, 224, 222],     // Cool low beam
};

const GUARD_STATE_TAG: Record<GuardAIState, string> = {
  PATROL: 'PATROL',
  SUSPICIOUS: 'SUSPICIOUS',
  CHASE: 'CHASE',
  SEARCH: 'SEARCH',
  RETURN: 'RETURN',
};

// Deterministic PRNG for baked concrete wear, scuffs, and vents (never flickers frame-to-frame)
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Offscreen caches for 60fps mobile & desktop performance
let cachedLevelKey = '';
let cachedLevelCanvas: HTMLCanvasElement | null = null;
let cachedGrainPattern: CanvasPattern | null = null;
let cachedGrainCanvas: HTMLCanvasElement | null = null;

function getGrainCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (cachedGrainCanvas) return cachedGrainCanvas;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  if (!g) return null;
  const img = g.createImageData(128, 128);
  const rand = mulberry32(90210);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.floor(rand() * 255);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 14;
  }
  g.putImageData(img, 0, 0);
  cachedGrainCanvas = c;
  return c;
}

function buildStaticLevelCanvas(level: LevelData): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const W = level.width * CELL_SIZE;
  const H = level.height * CELL_SIZE;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  const rand = mulberry32(hashString(level.id));

  // Base poured-concrete slab (deep shadow void outside/under walls)
  ctx.fillStyle = '#15171A';
  ctx.fillRect(0, 0, W, H);

  // 1. Walkable weathered concrete floor slabs with warm stone-grey contrast so silhouettes & flashlights pop
  for (let y = 0; y < level.height; y++) {
    for (let x = 0; x < level.width; x++) {
      const tile = level.grid[y][x];
      if (tile === 'wall') continue;

      const px = x * CELL_SIZE;
      const py = y * CELL_SIZE;
      const toneShift = Math.floor((rand() - 0.5) * 12);
      const r = 74 + toneShift;
      const g = 75 + toneShift;
      const b = 76 + toneShift;
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      ctx.fillRect(px, py, CELL_SIZE, CELL_SIZE);

      // Subtle concrete speckle / aggregate grain per tile
      const specks = 20;
      for (let s = 0; s < specks; s++) {
        const sx = px + rand() * CELL_SIZE;
        const sy = py + rand() * CELL_SIZE;
        const dark = rand() > 0.42;
        ctx.fillStyle = dark
          ? `rgba(18, 20, 22, ${(0.07 + rand() * 0.09).toFixed(2)})`
          : `rgba(220, 216, 208, ${(0.045 + rand() * 0.055).toFixed(2)})`;
        const sz = 1 + rand() * 2.2;
        ctx.fillRect(sx, sy, sz, sz);
      }

      // Faint expansion joint lines (recessed concrete seams)
      ctx.strokeStyle = 'rgba(20, 22, 24, 0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, CELL_SIZE - 1, CELL_SIZE - 1);

      // Crisp inner concrete bevel catch-light on top & left edge
      ctx.fillStyle = 'rgba(235, 232, 224, 0.06)';
      ctx.fillRect(px + 1, py + 1, CELL_SIZE - 2, 1);

      // Occasional floor wear marks / scuff streaks
      if (rand() < 0.26 && tile === 'floor') {
        const mx = px + 6 + rand() * (CELL_SIZE - 16);
        const my = py + 6 + rand() * (CELL_SIZE - 16);
        const ang = rand() * Math.PI;
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(ang);
        ctx.fillStyle = 'rgba(20, 22, 25, 0.14)';
        ctx.fillRect(-5, -1, 10 + rand() * 7, 1.5 + rand() * 1.5);
        ctx.restore();
      }

      // Occasional faint floor oil/damp patch
      if (rand() < 0.08 && tile === 'floor') {
        const cx = px + rand() * CELL_SIZE;
        const cy = py + rand() * CELL_SIZE;
        const rad = 8 + rand() * 10;
        const og = ctx.createRadialGradient(cx, cy, 1, cx, cy, rad);
        og.addColorStop(0, 'rgba(8, 10, 12, 0.22)');
        og.addColorStop(1, 'rgba(8, 10, 12, 0)');
        ctx.fillStyle = og;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
      }

      // Recessed floor drain / maintenance hatch on sparse floor tiles
      if (tile === 'floor' && rand() < 0.045) {
        ctx.fillStyle = '#191B1E';
        ctx.fillRect(px + 10, py + 10, 20, 20);
        ctx.strokeStyle = 'rgba(12, 13, 15, 0.7)';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 10.5, py + 10.5, 19, 19);
        ctx.fillStyle = 'rgba(8, 9, 11, 0.8)';
        for (let sl = 0; sl < 4; sl++) {
          ctx.fillRect(px + 13, py + 13 + sl * 4, 14, 1.8);
        }
      }

      // Spawn marker: painted faded extraction start stencil
      if (tile === 'spawn') {
        ctx.save();
        ctx.strokeStyle = 'rgba(214, 206, 190, 0.24)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px + 7, py + 7, CELL_SIZE - 14, CELL_SIZE - 14);
        ctx.fillStyle = 'rgba(214, 206, 190, 0.24)';
        ctx.font = '600 7px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('IN', px + CELL_SIZE / 2, py + CELL_SIZE / 2 + 0.5);
        ctx.restore();
      }
    }
  }

  // 2. Subtle painted corridor guide lines & floor sector stencils
  const sectorCode = level.id.replace('sector-', 'S0');
  ctx.save();
  ctx.fillStyle = 'rgba(215, 208, 196, 0.08)';
  ctx.font = '700 11px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const marks: Cell[] = [
    { x: 3, y: 8 },
    { x: 12, y: 8 },
    { x: 20, y: 8 },
  ];
  marks.forEach((m, idx) => {
    if (!level.walls[m.y]?.[m.x]) {
      ctx.fillText(`${sectorCode}-${idx + 1}`, (m.x + 0.5) * CELL_SIZE, (m.y + 0.5) * CELL_SIZE);
    }
  });
  ctx.restore();

  // 3. Soft directional ambient occlusion cast from every adjacent wall onto floors
  for (let y = 0; y < level.height; y++) {
    for (let x = 0; x < level.width; x++) {
      if (level.walls[y][x]) continue;
      const px = x * CELL_SIZE;
      const py = y * CELL_SIZE;

      // Top wall casts strong overhang shadow downward
      if (y > 0 && level.walls[y - 1][x]) {
        const sg = ctx.createLinearGradient(0, py, 0, py + 17);
        sg.addColorStop(0, 'rgba(6, 7, 9, 0.66)');
        sg.addColorStop(1, 'rgba(6, 7, 9, 0)');
        ctx.fillStyle = sg;
        ctx.fillRect(px, py, CELL_SIZE, 17);
      }
      // Left wall casts secondary side shadow
      if (x > 0 && level.walls[y][x - 1]) {
        const sg = ctx.createLinearGradient(px, 0, px + 13, 0);
        sg.addColorStop(0, 'rgba(6, 7, 9, 0.48)');
        sg.addColorStop(1, 'rgba(6, 7, 9, 0)');
        ctx.fillStyle = sg;
        ctx.fillRect(px, py, 13, CELL_SIZE);
      }
      // Right wall thin contact AO
      if (x < level.width - 1 && level.walls[y][x + 1]) {
        const sg = ctx.createLinearGradient(px + CELL_SIZE, 0, px + CELL_SIZE - 10, 0);
        sg.addColorStop(0, 'rgba(6, 7, 9, 0.36)');
        sg.addColorStop(1, 'rgba(6, 7, 9, 0)');
        ctx.fillStyle = sg;
        ctx.fillRect(px + CELL_SIZE - 10, py, 10, CELL_SIZE);
      }
      // Bottom wall thin contact AO
      if (y < level.height - 1 && level.walls[y + 1][x]) {
        const sg = ctx.createLinearGradient(0, py + CELL_SIZE, 0, py + CELL_SIZE - 9);
        sg.addColorStop(0, 'rgba(6, 7, 9, 0.34)');
        sg.addColorStop(1, 'rgba(6, 7, 9, 0)');
        ctx.fillStyle = sg;
        ctx.fillRect(px, py + CELL_SIZE - 9, CELL_SIZE, 9);
      }
    }
  }

  // 4. Overhead warm tungsten & cool fluorescent light pools in corridors
  const lightSpots: Array<{ x: number; y: number; r: number; warm: boolean }> = [
    { x: 6, y: 2, r: 4.0, warm: true },
    { x: 17, y: 2, r: 4.0, warm: false },
    { x: 11.5, y: 7.5, r: 4.5, warm: true },
    { x: 6, y: 12.5, r: 4.0, warm: false },
    { x: 17, y: 12.5, r: 4.0, warm: true },
  ];
  for (const ls of lightSpots) {
    const lx = ls.x * CELL_SIZE;
    const ly = ls.y * CELL_SIZE;
    const rad = ls.r * CELL_SIZE;
    const lg = ctx.createRadialGradient(lx, ly, 4, lx, ly, rad);
    if (ls.warm) {
      lg.addColorStop(0, 'rgba(232, 206, 158, 0.09)');
      lg.addColorStop(0.55, 'rgba(218, 188, 140, 0.03)');
      lg.addColorStop(1, 'rgba(218, 188, 140, 0)');
    } else {
      lg.addColorStop(0, 'rgba(182, 204, 214, 0.08)');
      lg.addColorStop(0.55, 'rgba(162, 184, 196, 0.025)');
      lg.addColorStop(1, 'rgba(162, 184, 196, 0)');
    }
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(lx, ly, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // 5. Hide Alcoves: Recessed shadowed steel-shutter COVER bays matching prototype Screen 02
  for (let y = 0; y < level.height; y++) {
    for (let x = 0; x < level.width; x++) {
      if (level.grid[y][x] !== 'hiding') continue;
      const px = x * CELL_SIZE;
      const py = y * CELL_SIZE;
      const leftIsHide = x > 0 && level.grid[y][x - 1] === 'hiding';
      const rightIsHide = x < level.width - 1 && level.grid[y][x + 1] === 'hiding';
      const lx = px + (leftIsHide ? 0 : 2);
      const lw = CELL_SIZE - (leftIsHide ? 0 : 2) - (rightIsHide ? 0 : 2);

      // Deep shadowed recessed doorway alcove
      const bayGrad = ctx.createLinearGradient(0, py + 2, 0, py + CELL_SIZE - 2);
      bayGrad.addColorStop(0, '#0E1013');
      bayGrad.addColorStop(0.55, '#191D21');
      bayGrad.addColorStop(1, '#24292E');
      ctx.fillStyle = bayGrad;
      ctx.fillRect(lx, py + 2, lw, CELL_SIZE - 4);

      // Metal rolling shutter slats inside upper recessed bay
      for (let sy = py + 5; sy < py + CELL_SIZE - 13; sy += 4.5) {
        ctx.fillStyle = 'rgba(72, 78, 86, 0.42)';
        ctx.fillRect(lx + 2, sy, lw - 4, 2);
        ctx.fillStyle = 'rgba(6, 7, 9, 0.6)';
        ctx.fillRect(lx + 2, sy + 2, lw - 4, 1);
      }

      // Steel frame edge highlight
      ctx.strokeStyle = 'rgba(130, 148, 160, 0.52)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(lx + 0.5, py + 2.5);
      ctx.lineTo(lx + lw - 0.5, py + 2.5);
      ctx.moveTo(lx + 0.5, py + CELL_SIZE - 2.5);
      ctx.lineTo(lx + lw - 0.5, py + CELL_SIZE - 2.5);
      if (!leftIsHide) {
        ctx.moveTo(lx + 0.5, py + 2.5);
        ctx.lineTo(lx + 0.5, py + CELL_SIZE - 2.5);
      }
      if (!rightIsHide) {
        ctx.moveTo(lx + lw - 0.5, py + 2.5);
        ctx.lineTo(lx + lw - 0.5, py + CELL_SIZE - 2.5);
      }
      ctx.stroke();

      // Subtle painted stencil mark along threshold
      ctx.fillStyle = 'rgba(196, 206, 212, 0.72)';
      ctx.font = '700 7.5px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('COVER', px + CELL_SIZE / 2, py + CELL_SIZE - 7.5);
    }
  }

  // 6. Extraction Airlock Exits (double steel sliding door, hazard threshold & glowing keypad)
  for (const ex of level.exits) {
    const px = ex.x * CELL_SIZE;
    const py = ex.y * CELL_SIZE;

    // Brushed steel sliding airlock panel
    const dg = ctx.createLinearGradient(px, py, px + CELL_SIZE, py + CELL_SIZE);
    dg.addColorStop(0, '#5A626A');
    dg.addColorStop(0.5, '#3E444B');
    dg.addColorStop(1, '#262A2F');
    ctx.fillStyle = dg;
    ctx.fillRect(px + 2, py + 2, CELL_SIZE - 4, CELL_SIZE - 4);

    // Center sliding door seam
    ctx.fillStyle = 'rgba(12, 14, 16, 0.85)';
    ctx.fillRect(px + CELL_SIZE / 2 - 0.75, py + 6, 1.5, CELL_SIZE - 13);

    // Bold yellow/charcoal hazard stripe border at threshold
    ctx.save();
    ctx.beginPath();
    ctx.rect(px + 2, py + CELL_SIZE - 7, CELL_SIZE - 4, 5.5);
    ctx.clip();
    ctx.fillStyle = '#1B1D20';
    ctx.fillRect(px + 2, py + CELL_SIZE - 7, CELL_SIZE - 4, 5.5);
    ctx.fillStyle = 'rgba(218, 174, 62, 0.88)';
    for (let sx = -8; sx < CELL_SIZE + 8; sx += 9) {
      ctx.beginPath();
      ctx.moveTo(px + sx, py + CELL_SIZE - 1.5);
      ctx.lineTo(px + sx + 4, py + CELL_SIZE - 1.5);
      ctx.lineTo(px + sx + 8, py + CELL_SIZE - 7);
      ctx.lineTo(px + sx + 4, py + CELL_SIZE - 7);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Doorframe outline & green keypad box
    ctx.strokeStyle = '#6E8278';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(px + 2, py + 2, CELL_SIZE - 4, CELL_SIZE - 4);
    ctx.fillStyle = '#202624';
    ctx.fillRect(px + CELL_SIZE - 6.5, py + 15, 4, 8);
  }

  // 7. Architectural 2.5D Concrete & Steel Bulkhead Walls (crisp raised coping & dark caps)
  for (let y = 0; y < level.height; y++) {
    for (let x = 0; x < level.width; x++) {
      if (!level.walls[y][x]) continue;
      const px = x * CELL_SIZE;
      const py = y * CELL_SIZE;
      const nWall = y > 0 && level.walls[y - 1][x];
      const sWall = y < level.height - 1 && level.walls[y + 1][x];
      const wWall = x > 0 && level.walls[y][x - 1];
      const eWall = x < level.width - 1 && level.walls[y][x + 1];

      // Roof cap dark weathered steel/concrete
      const wt = Math.floor((rand() - 0.5) * 6);
      ctx.fillStyle = `rgb(${24 + wt}, ${26 + wt}, ${30 + wt})`;
      ctx.fillRect(px, py, CELL_SIZE, CELL_SIZE);

      // Subtle concrete roof texture
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle =
          rand() > 0.5 ? 'rgba(0,0,0,0.18)' : 'rgba(210,206,198,0.035)';
        ctx.fillRect(px + rand() * CELL_SIZE, py + rand() * CELL_SIZE, 2 + rand() * 3, 2);
      }

      // South-facing vertical wall facade when floor is directly below (gives true 2.5D thickness)
      if (!sWall && y < level.height - 1) {
        const facadeH = 12;
        const fy = py + CELL_SIZE - facadeH;
        const fg = ctx.createLinearGradient(0, fy, 0, py + CELL_SIZE);
        fg.addColorStop(0, '#4A4F57');
        fg.addColorStop(0.5, '#34383F');
        fg.addColorStop(1, '#202328');
        ctx.fillStyle = fg;
        ctx.fillRect(px, fy, CELL_SIZE, facadeH);

        // Concrete top coping lip highlight
        ctx.fillStyle = 'rgba(232, 228, 220, 0.34)';
        ctx.fillRect(px, fy, CELL_SIZE, 1.8);

        // Subtle panel vertical joint
        ctx.fillStyle = 'rgba(10, 11, 13, 0.45)';
        ctx.fillRect(px + CELL_SIZE - 1, fy, 1, facadeH);
      }

      // Raised light concrete coping edges on exposed boundaries so adjoining walls merge seamlessly
      ctx.fillStyle = 'rgba(196, 198, 200, 0.34)';
      if (!nWall) ctx.fillRect(px, py, CELL_SIZE, 2.2);
      if (!wWall) ctx.fillRect(px, py, 2, CELL_SIZE);

      ctx.fillStyle = 'rgba(10, 11, 13, 0.72)';
      if (!eWall) ctx.fillRect(px + CELL_SIZE - 2, py, 2, CELL_SIZE);
      if (!sWall) ctx.fillRect(px, py + CELL_SIZE - 1.8, CELL_SIZE, 1.8);

      // Architectural roof seam / bolted vent on occasional thick interior blocks
      if (nWall && sWall && !wWall && rand() < 0.35) {
        ctx.fillStyle = '#1E2125';
        ctx.fillRect(px + 9, py + 9, 22, 22);
        ctx.strokeStyle = 'rgba(160, 165, 172, 0.2)';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 9.5, py + 9.5, 21, 21);
      } else if (!nWall && !sWall && !eWall && !wWall) {
        // Isolated pillar cap
        ctx.strokeStyle = 'rgba(218, 214, 206, 0.24)';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(px + 4.5, py + 4.5, CELL_SIZE - 9, CELL_SIZE - 9);
      }
    }
  }

  return c;
}

function isPointInSmoke(px: number, py: number, smokes: SmokeCloud[]): boolean {
  for (const s of smokes) {
    if (Math.hypot(px - (s.centerCell.x + 0.5), py - (s.centerCell.y + 0.5)) <= s.radius) {
      return true;
    }
  }
  return false;
}

function castVisionPolygon(
  guard: GuardState,
  level: LevelData,
  smokes: SmokeCloud[],
  rayCount = 64
): Array<{ x: number; y: number }> {
  const halfCone = ((guard.visionAngleDeg / 2) * Math.PI) / 180;
  const startAngle = guard.facingDirection - halfCone;
  const endAngle = guard.facingDirection + halfCone;
  const pts: Array<{ x: number; y: number }> = [{ x: guard.posX, y: guard.posY }];

  const stepSize = 0.07;
  for (let i = 0; i <= rayCount; i++) {
    const angle = startAngle + ((endAngle - startAngle) * i) / rayCount;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    let dist = 0;
    let hitX = guard.posX;
    let hitY = guard.posY;

    while (dist < guard.visionRange) {
      dist += stepSize;
      const rx = guard.posX + dx * dist;
      const ry = guard.posY + dy * dist;
      const gx = Math.floor(rx);
      const gy = Math.floor(ry);

      if (
        gx < 0 ||
        gy < 0 ||
        gx >= level.width ||
        gy >= level.height ||
        level.walls[gy][gx] ||
        isPointInSmoke(rx, ry, smokes)
      ) {
        hitX = rx;
        hitY = ry;
        break;
      }
      hitX = rx;
      hitY = ry;
    }

    pts.push({ x: hitX, y: hitY });
  }

  return pts;
}

export interface RenderOptions {
  level: LevelData;
  player: PlayerState;
  guards: GuardState[];
  intelCores: IntelCore[];
  smokes: SmokeCloud[];
  thrownDecoys: ThrownDecoy[];
  heatmap: BeliefHeatmap;
  showHeatmap: boolean;
  showPatrolPaths: boolean;
  soundEvents: SoundEvent[];
  radioPulses: ActiveRadioVisual[];
  hoverCell: Cell | null;
  showDecoyPreview: boolean;
  mode: GuardMode;
  shakeAmount: number;
  nowMs: number;
  blackoutActive?: boolean;
  overclockActive?: boolean;
  scannerBeams?: ScannerBeam[];
  guardShockwaves?: GuardShockwave[];
  canvasParticles?: CanvasParticle[];
  floatingCallouts?: FloatingCallout[];
}

export function renderShadowGrid(
  ctx: CanvasRenderingContext2D,
  opts: RenderOptions
): void {
  const {
    level,
    player,
    guards,
    intelCores,
    smokes,
    thrownDecoys,
    heatmap,
    showHeatmap,
    showPatrolPaths,
    soundEvents,
    radioPulses,
    hoverCell,
    showDecoyPreview,
    mode,
    shakeAmount,
    nowMs,
    blackoutActive = false,
    overclockActive = false,
    scannerBeams = [],
    guardShockwaves = [],
    canvasParticles = [],
    floatingCallouts = [],
  } = opts;

  const W = level.width * CELL_SIZE;
  const H = level.height * CELL_SIZE;

  if (cachedLevelKey !== level.id || !cachedLevelCanvas) {
    cachedLevelCanvas = buildStaticLevelCanvas(level);
    cachedLevelKey = level.id;
  }

  ctx.save();
  if (shakeAmount > 0.15) {
    const sx = (Math.random() - 0.5) * shakeAmount * 2;
    const sy = (Math.random() - 0.5) * shakeAmount * 2;
    ctx.translate(sx, sy);
  }

  // 1. Pre-baked architectural concrete floor, AO shadows, hide alcoves & 2.5D walls
  if (cachedLevelCanvas) {
    ctx.drawImage(cachedLevelCanvas, 0, 0);
  } else {
    ctx.fillStyle = '#181A1C';
    ctx.fillRect(0, 0, W, H);
  }

  // 2. Dynamic Extraction Airlock Overhead Sign & Keypad LED
  for (const ex of level.exits) {
    const px = ex.x * CELL_SIZE;
    const py = ex.y * CELL_SIZE;
    const cx = px + CELL_SIZE / 2;
    const pulse = 0.7 + 0.3 * Math.sin(nowMs / 460);

    // Subtle green beacon spill on floor
    const eg = ctx.createRadialGradient(cx, py + 6, 2, cx, py + 12, CELL_SIZE * 0.95);
    eg.addColorStop(0, `rgba(74, 196, 128, ${(0.28 * pulse).toFixed(2)})`);
    eg.addColorStop(1, 'rgba(74, 196, 128, 0)');
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.arc(cx, py + 12, CELL_SIZE * 0.95, 0, Math.PI * 2);
    ctx.fill();

    // Glowing green wall keypad dot
    ctx.fillStyle = `rgba(116, 238, 166, ${(0.8 + 0.2 * pulse).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(px + CELL_SIZE - 4.5, py + 18, 1.5, 0, Math.PI * 2);
    ctx.fill();

    // Overhead illuminated EXIT sign box above threshold
    const sw = 26;
    const sh = 10;
    ctx.fillStyle = '#1E3F2B';
    ctx.fillRect(cx - sw / 2, py + 1, sw, sh);
    ctx.strokeStyle = `rgba(134, 228, 168, ${(0.72 + 0.22 * pulse).toFixed(2)})`;
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - sw / 2 + 0.5, py + 1.5, sw - 1, sh - 1);

    ctx.fillStyle = '#E6FAEC';
    ctx.font = '700 7.5px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EXIT', cx, py + 6.5);
  }

  // 3. Subtle Patrol Floor Markers (muted chalk/blueprint dashes)
  if (showPatrolPaths) {
    for (const guard of guards) {
      if (guard.patrolPath.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = 'rgba(200, 196, 186, 0.14)';
      ctx.setLineDash([4, 7]);
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      guard.patrolPath.forEach((pt, idx) => {
        const cx = (pt.x + 0.5) * CELL_SIZE;
        const cy = (pt.y + 0.5) * CELL_SIZE;
        if (idx === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      });
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
  }

  // 4. Smooth Thermal BFS Suspicion Heatmap Overlay + Dashed Smart-Guard Search Paths (Key H)
  if (showHeatmap) {
    // Soft continuous radial thermal washes along reachable corridor cells
    for (let y = 0; y < level.height; y++) {
      for (let x = 0; x < level.width; x++) {
        const w = heatmap.weights[y]?.[x] ?? 0;
        if (w <= 0.03 || level.walls[y][x]) continue;

        const cx = (x + 0.5) * CELL_SIZE;
        const cy = (y + 0.5) * CELL_SIZE;
        const rad = CELL_SIZE * (0.95 + w * 0.45);
        const r = Math.round(224 - w * 18);
        const g = Math.round(166 - w * 108);
        const b = Math.round(62 - w * 26);

        const hg = ctx.createRadialGradient(cx, cy, 2, cx, cy, rad);
        hg.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${(0.18 + w * 0.5).toFixed(3)})`);
        hg.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${(0.08 + w * 0.24).toFixed(3)})`);
        hg.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();

        if (w >= 0.42) {
          ctx.fillStyle = 'rgba(248, 244, 236, 0.88)';
          ctx.font = '600 8.5px "IBM Plex Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${Math.round(w * 100)}`, cx, cy);
        }
      }
    }

    // Dashed A* search path arrows (purely from guard's own assignedSearchCells — zero cheating!)
    if (mode === 'smart') {
      for (const guard of guards) {
        const target = guard.assignedSearchCells[0];
        if (!target || (guard.state !== 'SEARCH' && guard.state !== 'SUSPICIOUS')) continue;
        const startCell: Cell = {
          x: Math.max(0, Math.min(level.width - 1, Math.floor(guard.posX))),
          y: Math.max(0, Math.min(level.height - 1, Math.floor(guard.posY))),
        };
        const path = findPathAStar(startCell, target, level.walls, level.width, level.height);
        if (path.length > 0) {
          ctx.save();
          ctx.strokeStyle = 'rgba(18, 20, 22, 0.72)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([5, 5]);
          ctx.beginPath();
          ctx.moveTo(guard.posX * CELL_SIZE, guard.posY * CELL_SIZE);
          for (const node of path) {
            ctx.lineTo((node.x + 0.5) * CELL_SIZE, (node.y + 0.5) * CELL_SIZE);
          }
          ctx.stroke();

          // Small directional arrowhead at target end
          const last = path[path.length - 1];
          const prev = path.length >= 2 ? path[path.length - 2] : startCell;
          const ang = Math.atan2(last.y - prev.y, last.x - prev.x);
          const ax = (last.x + 0.5) * CELL_SIZE;
          const ay = (last.y + 0.5) * CELL_SIZE;
          ctx.setLineDash([]);
          ctx.fillStyle = 'rgba(20, 22, 24, 0.85)';
          ctx.beginPath();
          ctx.moveTo(ax + Math.cos(ang) * 4, ay + Math.sin(ang) * 4);
          ctx.lineTo(ax + Math.cos(ang + 2.4) * 5.5, ay + Math.sin(ang + 2.4) * 5.5);
          ctx.lineTo(ax + Math.cos(ang - 2.4) * 5.5, ay + Math.sin(ang - 2.4) * 5.5);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
    }
  }

  // 5. Realistic Encrypted Intel Hardware Cases (ruggedized metal cases with amber edge LEDs)
  for (const core of intelCores) {
    if (core.collected) continue;
    const cx = (core.cell.x + 0.5) * CELL_SIZE;
    const cy = (core.cell.y + 0.5) * CELL_SIZE;
    const ledOn = Math.floor((nowMs + core.cell.x * 180) / 520) % 2 === 0;

    // Grounded contact shadow under case
    ctx.fillStyle = 'rgba(5, 6, 8, 0.56)';
    ctx.beginPath();
    ctx.ellipse(cx + 1.5, cy + 5.5, 13, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft warm amber reflection glow on concrete floor
    const lg = ctx.createRadialGradient(cx, cy, 2, cx, cy, 24);
    lg.addColorStop(0, ledOn ? 'rgba(242, 180, 68, 0.34)' : 'rgba(218, 152, 54, 0.18)');
    lg.addColorStop(1, 'rgba(222, 168, 72, 0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fill();

    // Rugged ribbed tactical crate body
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#31363D';
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(-12, -8.5, 24, 17, 2.5);
      ctx.fill();
      ctx.strokeStyle = '#757D87';
      ctx.lineWidth = 1.25;
      ctx.stroke();
    } else {
      ctx.fillRect(-12, -8.5, 24, 17);
      ctx.strokeStyle = '#757D87';
      ctx.strokeRect(-12, -8.5, 24, 17);
    }

    // Center ribbed lid detail & dark rim
    ctx.fillStyle = '#202429';
    ctx.fillRect(-9.5, -5.5, 19, 11);
    ctx.fillStyle = '#4A5058';
    ctx.fillRect(-7, -3.5, 14, 1.5);
    ctx.fillRect(-7, 2, 14, 1.5);

    // Corner latches & dual amber status LEDs
    ctx.fillStyle = '#B0B6BE';
    ctx.fillRect(-8, -9.8, 3, 2.2);
    ctx.fillRect(5, -9.8, 3, 2.2);

    ctx.fillStyle = ledOn ? '#FFC454' : '#E09A34';
    ctx.fillRect(-10.5, -7, 2.2, 2.2);
    ctx.fillRect(8.3, -7, 2.2, 2.2);
    ctx.fillRect(-10.5, 4.8, 2.2, 2.2);
    ctx.fillRect(8.3, 4.8, 2.2, 2.2);

    ctx.restore();
  }

  // 6. Realistic Wall & Smoke-Occluded Tactical Flashlight Beams
  for (const guard of guards) {
    const poly = castVisionPolygon(guard, level, smokes);
    if (poly.length < 3) continue;

    const [cr, cg, cb] = GUARD_CONE_COLOR[guard.state];
    const originX = (guard.posX + Math.cos(guard.facingDirection) * 0.22) * CELL_SIZE;
    const originY = (guard.posY + Math.sin(guard.facingDirection) * 0.22) * CELL_SIZE;
    const maxPx = guard.visionRange * CELL_SIZE;

    const grad = ctx.createRadialGradient(originX, originY, 3, originX, originY, maxPx);
    grad.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, 0.42)`);
    grad.addColorStop(0.28, `rgba(${cr}, ${cg}, ${cb}, 0.22)`);
    grad.addColorStop(0.75, `rgba(${cr}, ${cg}, ${cb}, 0.09)`);
    grad.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0.01)`);

    ctx.save();
    ctx.beginPath();
    poly.forEach((pt, i) => {
      const px = pt.x * CELL_SIZE;
      const py = pt.y * CELL_SIZE;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Very soft edge boundary (no harsh CAD stroke unless alerted)
    ctx.strokeStyle =
      guard.state === 'PATROL'
        ? `rgba(${cr}, ${cg}, ${cb}, 0.16)`
        : `rgba(${cr}, ${cg}, ${cb}, 0.34)`;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Clipped subtle dust motes catching light inside the flashlight beam
    ctx.clip();
    for (let m = 0; m < 6; m++) {
      const mx =
        originX +
        Math.cos(guard.facingDirection + Math.sin(nowMs / 1700 + m * 1.9 + guard.regionBias) * 0.42) *
          (22 + ((m * 37 + nowMs * 0.012) % Math.max(40, maxPx - 28)));
      const my =
        originY +
        Math.sin(guard.facingDirection + Math.sin(nowMs / 1700 + m * 1.9 + guard.regionBias) * 0.42) *
          (22 + ((m * 37 + nowMs * 0.012) % Math.max(40, maxPx - 28)));
      const ma = 0.12 + 0.14 * Math.sin(nowMs / 620 + m * 2.3);
      ctx.fillStyle = `rgba(255, 248, 232, ${ma.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(mx, my, 1.0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 7. Re-draw faint wall rim shadow over flashlight bleed so occlusion feels rock solid
  for (let y = 0; y < level.height; y++) {
    for (let x = 0; x < level.width; x++) {
      if (!level.walls[y][x]) continue;
      const px = x * CELL_SIZE;
      const py = y * CELL_SIZE;
      ctx.strokeStyle = 'rgba(10, 11, 13, 0.3)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, CELL_SIZE - 1, CELL_SIZE - 1);
    }
  }

  // 8. Realistic Desaturated Volumetric Smoke Clouds
  for (const s of smokes) {
    const age = nowMs - s.createdAt;
    if (age > s.durationMs) continue;
    const life = 1 - age / s.durationMs;
    const fade = life < 0.28 ? life / 0.28 : 1;
    const cx = (s.centerCell.x + 0.5) * CELL_SIZE;
    const cy = (s.centerCell.y + 0.5) * CELL_SIZE;
    const radPx = s.radius * CELL_SIZE;

    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, radPx);
    grad.addColorStop(0, `rgba(142, 146, 150, ${(0.78 * fade).toFixed(2)})`);
    grad.addColorStop(0.55, `rgba(98, 102, 108, ${(0.56 * fade).toFixed(2)})`);
    grad.addColorStop(1, 'rgba(64, 68, 72, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, radPx, 0, Math.PI * 2);
    ctx.fill();

    // Organic drifting billowing puffs
    for (let i = 0; i < 6; i++) {
      const ang = (nowMs / 1500) * (i % 2 === 0 ? 0.65 : -0.5) + (i * Math.PI) / 3;
      const dist = radPx * (0.24 + (i % 3) * 0.11);
      const ox = cx + Math.cos(ang) * dist;
      const oy = cy + Math.sin(ang) * dist;
      const pg = ctx.createRadialGradient(ox, oy, 2, ox, oy, radPx * 0.44);
      pg.addColorStop(0, `rgba(176, 178, 176, ${(0.24 * fade).toFixed(2)})`);
      pg.addColorStop(1, 'rgba(110, 114, 118, 0)');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(ox, oy, radPx * 0.44, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 9. Concentric Acoustic Sound Ripple Waves (clean sonar rings matching prototype Screen 03)
  for (const ev of soundEvents) {
    const age = nowMs - ev.createdAt;
    if (age < 0 || age > ev.durationMs) continue;
    const progress = age / ev.durationMs;
    const ease = 1 - Math.pow(1 - progress, 2);
    const cx = (ev.sourceCell.x + 0.5) * CELL_SIZE;
    const cy = (ev.sourceCell.y + 0.5) * CELL_SIZE;
    const baseRadius = ev.radius * CELL_SIZE * ease;
    const alpha = Math.max(0, 1 - progress);

    const rgb =
      ev.type === 'decoy'
        ? '216, 224, 228'
        : ev.type === 'sprint'
        ? '230, 178, 92'
        : '198, 194, 186';

    const ringCount = ev.type === 'decoy' ? 3 : 2;
    for (let rIdx = 0; rIdx < ringCount; rIdx++) {
      const rRad = baseRadius - rIdx * 10;
      if (rRad <= 2) continue;
      const rAlpha = alpha * (ev.type === 'decoy' ? 0.72 - rIdx * 0.18 : 0.48 - rIdx * 0.14);
      ctx.strokeStyle = `rgba(${rgb}, ${Math.max(0, rAlpha).toFixed(2)})`;
      ctx.lineWidth = ev.type === 'decoy' ? 1.8 : 1.25;
      ctx.beginPath();
      ctx.arc(cx, cy, rRad, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (progress < 0.35) {
      ctx.fillStyle = `rgba(${rgb}, ${(alpha * 0.85).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(cx, cy, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 9b. Subtle Guard Search Footstep Acoustic Rings
  for (const sw of guardShockwaves) {
    const age = nowMs - sw.createdAt;
    if (age < 0 || age > sw.durationMs) continue;
    const progress = age / sw.durationMs;
    const ease = 1 - (1 - progress) * (1 - progress);
    const fade = Math.pow(1 - progress, 1.45);
    const cx = sw.x * CELL_SIZE;
    const cy = sw.y * CELL_SIZE;
    const maxPx = sw.maxRadius * CELL_SIZE;

    const outerR = 3 + (maxPx - 3) * ease;
    ctx.strokeStyle = `rgba(218, 132, 68, ${(fade * 0.42).toFixed(3)})`;
    ctx.lineWidth = Math.max(0.75, 1.5 - progress * 0.65);
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.stroke();

    const innerR = 1.5 + maxPx * 0.58 * ease;
    ctx.strokeStyle = `rgba(232, 176, 124, ${(fade * 0.22).toFixed(3)})`;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 10. Flying Metallic Decoy Canister
  for (const proj of thrownDecoys) {
    if (proj.landed) continue;
    const t = Math.min(1, (nowMs - proj.createdAt) / proj.flightMs);
    const sx = proj.startX * CELL_SIZE;
    const sy = proj.startY * CELL_SIZE;
    const ex = (proj.targetCell.x + 0.5) * CELL_SIZE;
    const ey = (proj.targetCell.y + 0.5) * CELL_SIZE;
    const px = sx + (ex - sx) * t;
    const groundY = sy + (ey - sy) * t;
    const arcLift = Math.sin(t * Math.PI) * 26;
    const py = groundY - arcLift;

    // Ground drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.ellipse(px, groundY, 3.6, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Small steel lure puck with indicator LED
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(t * Math.PI * 3.5);
    ctx.fillStyle = '#525A63';
    ctx.fillRect(-3.8, -2.5, 7.6, 5);
    ctx.fillStyle = '#9CD0E0';
    ctx.fillRect(-1.2, -1.2, 2.4, 2.4);
    ctx.restore();
  }

  // 11. Subtle Radio Dispatch Arcs
  for (const pulse of radioPulses) {
    const age = nowMs - pulse.createdAt;
    const t = Math.min(1, age / pulse.durationMs);
    const alpha = Math.max(0, 1 - t);
    const fx = (pulse.fromCell.x + 0.5) * CELL_SIZE;
    const fy = (pulse.fromCell.y + 0.5) * CELL_SIZE;

    ctx.save();
    ctx.strokeStyle =
      pulse.clueType === 'sighting'
        ? `rgba(208, 76, 66, ${(alpha * 0.58).toFixed(2)})`
        : `rgba(218, 154, 62, ${(alpha * 0.5).toFixed(2)})`;
    ctx.lineWidth = 1.3;
    ctx.setLineDash([4, 6]);
    for (const dest of pulse.toCells) {
      const tx = (dest.x + 0.5) * CELL_SIZE;
      const ty = (dest.y + 0.5) * CELL_SIZE;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 12. Last Seen Position Reticle Marker (strictly from guard.lastKnownCell — never real player pos!)
  const drawnLastSeen = new Set<string>();
  for (const guard of guards) {
    if (!guard.lastKnownCell || guard.state === 'PATROL' || guard.state === 'RETURN') continue;
    const key = `${guard.lastKnownCell.x},${guard.lastKnownCell.y}`;
    if (drawnLastSeen.has(key)) continue;
    drawnLastSeen.add(key);

    const lx = (guard.lastKnownCell.x + 0.5) * CELL_SIZE;
    const ly = (guard.lastKnownCell.y + 0.5) * CELL_SIZE;
    const b = 9;
    const k = 3.5;

    // Corner-bracket [×] reticle matching Prototype Screen 03
    ctx.save();
    ctx.strokeStyle = showHeatmap ? 'rgba(18, 20, 22, 0.92)' : 'rgba(218, 154, 62, 0.65)';
    ctx.lineWidth = showHeatmap ? 2 : 1.3;
    ctx.beginPath();
    // Diagonal X
    ctx.moveTo(lx - 5, ly - 5);
    ctx.lineTo(lx + 5, ly + 5);
    ctx.moveTo(lx + 5, ly - 5);
    ctx.lineTo(lx - 5, ly + 5);
    if (showHeatmap) {
      // Corner brackets
      ctx.moveTo(lx - b, ly - b + k);
      ctx.lineTo(lx - b, ly - b);
      ctx.lineTo(lx - b + k, ly - b);
      ctx.moveTo(lx + b - k, ly - b);
      ctx.lineTo(lx + b, ly - b);
      ctx.lineTo(lx + b, ly - b + k);
      ctx.moveTo(lx - b, ly + b - k);
      ctx.lineTo(lx - b, ly + b);
      ctx.lineTo(lx - b + k, ly + b);
      ctx.moveTo(lx + b - k, ly + b);
      ctx.lineTo(lx + b, ly + b);
      ctx.lineTo(lx + b, ly + b - k);
    }
    ctx.stroke();

    // Label pill only when heatmap reasoning overlay is enabled
    if (showHeatmap) {
      const label = `Last Seen (${guard.lastKnownCell.x},${guard.lastKnownCell.y})`;
      ctx.font = '600 8.5px "IBM Plex Mono", monospace';
      const lw = ctx.measureText(label).width + 10;
      const px = Math.max(4, Math.min(W - lw - 4, lx + 12));
      const py = Math.max(4, Math.min(H - 18, ly - 7));
      ctx.fillStyle = 'rgba(19, 21, 23, 0.9)';
      ctx.fillRect(px, py, lw, 14);
      ctx.strokeStyle = 'rgba(201, 164, 90, 0.55)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(px + 0.5, py + 0.5, lw - 1, 13);
      ctx.fillStyle = '#EAE6DF';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, px + 5, py + 7.5);
    }
    ctx.restore();
  }

  // 13. Subtle Decoy Throw Trajectory Preview
  if (showDecoyPreview && hoverCell && !level.walls[hoverCell.y]?.[hoverCell.x] && player.decoysRemaining > 0) {
    const validTarget = resolveDecoyTarget(player, hoverCell, level);
    if (validTarget) {
      const tx = (validTarget.x + 0.5) * CELL_SIZE;
      const ty = (validTarget.y + 0.5) * CELL_SIZE;
      ctx.save();
      ctx.strokeStyle = 'rgba(138, 192, 210, 0.4)';
      ctx.setLineDash([4, 5]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(player.posX * CELL_SIZE, player.posY * CELL_SIZE);
      ctx.lineTo(tx, ty);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(138, 192, 210, 0.65)';
      ctx.setLineDash([]);
      ctx.strokeRect(validTarget.x * CELL_SIZE + 4, validTarget.y * CELL_SIZE + 4, CELL_SIZE - 8, CELL_SIZE - 8);
      ctx.restore();
    }
  }

  // 14. Realistic Concrete Boot Scuffs & Subtle Dust
  for (const fp of player.footstepParticles) {
    const age = nowMs - fp.bornAt;
    const t = Math.min(1, Math.max(0, age / fp.lifeMs));
    const fade = 1 - t;
    const fx = fp.x * CELL_SIZE;
    const fy = fp.y * CELL_SIZE;

    if (fp.kind === 'print') {
      const alpha = fade * (fp.mode === 'sneak' ? 0.2 : fp.mode === 'sprint' ? 0.36 : 0.28);
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(fp.angle);
      ctx.fillStyle = `rgba(12, 13, 15, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, 3.3, 1.7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      const alpha = fade * (fp.mode === 'sneak' ? 0.14 : fp.mode === 'sprint' ? 0.28 : 0.2);
      const r = (fp.mode === 'sneak' ? 1.2 : fp.mode === 'sprint' ? 2.2 : 1.6) + t * 1.6;
      ctx.fillStyle = `rgba(196, 190, 178, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(fx, fy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 14b. Grounded Top-Down Tactical Player Operative
  {
    const px = player.posX * CELL_SIZE;
    const py = player.posY * CELL_SIZE;
    const isMoving = player.trail.length > 0 && nowMs - player.trail[player.trail.length - 1].bornAt < 180;
    const strideSway = isMoving ? Math.sin(nowMs / (player.movementMode === 'sprint' ? 75 : 130)) * 0.1 : Math.sin(nowMs / 650) * 0.02;

    // Grounded contact shadow (always anchors operative to concrete floor)
    ctx.fillStyle = player.isHidden ? 'rgba(0, 0, 0, 0.28)' : 'rgba(0, 0, 0, 0.56)';
    ctx.beginPath();
    ctx.ellipse(px + 2, py + 3.5, player.isCrouched ? 9.5 : 11.5, player.isCrouched ? 7.5 : 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle tactical stance ring (matte, no glowing neon)
    if (player.isHidden) {
      ctx.strokeStyle = 'rgba(130, 186, 204, 0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(px, py, 14, 0, Math.PI * 2);
      ctx.stroke();
    } else if (player.isCrouched) {
      ctx.strokeStyle = 'rgba(128, 178, 146, 0.55)';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(px, py, 12.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(player.facingAngle + strideSway);
    ctx.globalAlpha = player.isHidden ? 0.58 : 1;

    const s = player.isCrouched ? 0.86 : 1;
    ctx.scale(s, s);

    // Tactical jacket shoulders & rig
    ctx.fillStyle = player.isHidden ? '#1B282E' : '#2C3D34';
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(-6.5, -11.5, 13, 23, 5.5);
    } else {
      ctx.rect(-6.5, -11.5, 13, 23);
    }
    ctx.fill();
    ctx.strokeStyle = player.isHidden ? '#6DA2B5' : '#6F9981';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Compact backpack / gear pouch on back
    ctx.fillStyle = '#1D2220';
    ctx.fillRect(-9.2, -5.8, 4.2, 11.6);
    ctx.strokeStyle = 'rgba(200, 198, 190, 0.2)';
    ctx.lineWidth = 0.9;
    ctx.strokeRect(-9.2, -5.8, 4.2, 11.6);

    // Forward hands / cuffs gripping sleeve edge
    ctx.fillStyle = '#C9A88C';
    ctx.beginPath();
    ctx.arc(6.5, -7, 2.2, 0, Math.PI * 2);
    ctx.arc(6.5, 7, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Head with dark tactical hood/cap + subtle rim catchlight
    ctx.fillStyle = '#1C2224';
    ctx.beginPath();
    ctx.arc(1.2, 0, 6.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = player.isHidden ? '#93C4D4' : '#A9CEB7';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Cap visor bill pointing forward
    ctx.fillStyle = '#101415';
    ctx.beginPath();
    ctx.ellipse(6.8, 0, 2.8, 4.2, 0, -Math.PI * 0.55, Math.PI * 0.55);
    ctx.fill();

    // Faint olive night-optic / headset indicator so player reads instantly in dark corners
    ctx.fillStyle = player.isHidden ? '#8BC3D4' : '#7BC496';
    ctx.fillRect(3.2, -3.5, 1.8, 7);

    ctx.restore();

    if (player.isHidden || player.isCrouched) {
      const tag = player.isHidden ? 'HIDDEN' : 'LOW';
      ctx.font = '600 8px "IBM Plex Mono", monospace';
      const tw = ctx.measureText(tag).width + 8;
      const bx = Math.max(4, Math.min(W - tw - 4, px - tw / 2));
      const by = Math.max(4, py - 24);
      ctx.fillStyle = 'rgba(18, 20, 22, 0.88)';
      ctx.fillRect(bx, by, tw, 12.5);
      ctx.strokeStyle = player.isHidden ? '#6DA2B5' : '#6F9981';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx + 0.5, by + 0.5, tw - 1, 11.5);
      ctx.fillStyle = player.isHidden ? '#BDDCE6' : '#C2DEC9';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, bx + tw / 2, by + 6.5);
    }
  }

  // 15. Grounded Top-Down Security Guards Holding Flashlights
  for (const guard of guards) {
    const gx = guard.posX * CELL_SIZE;
    const gy = guard.posY * CELL_SIZE;
    const stateColor = GUARD_STATE_COLOR[guard.state];
    const [cr, cg, cb] = GUARD_CONE_COLOR[guard.state];
    const walkBob = guard.state === 'PATROL' || guard.state === 'RETURN'
      ? Math.sin(nowMs / 170 + guard.regionBias * 2) * 0.05
      : Math.sin(nowMs / 95 + guard.regionBias * 2) * 0.08;

    // Grounded oval shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
    ctx.beginPath();
    ctx.ellipse(gx + 2, gy + 4, 12.5, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (overclockActive) {
      const surgePulse = 0.4 + 0.35 * Math.sin(nowMs / 110);
      ctx.strokeStyle = `rgba(208, 72, 62, ${surgePulse.toFixed(2)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(gx, gy, 15.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(guard.facingDirection + walkBob);

    // Armored dark charcoal vest shoulders
    ctx.fillStyle = '#25292E';
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(-7, -12.5, 14, 25, 5.5);
    } else {
      ctx.rect(-7, -12.5, 14, 25);
    }
    ctx.fill();
    ctx.strokeStyle = 'rgba(210, 206, 198, 0.28)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Shoulder epaulette strip colored by alert state
    ctx.fillStyle = stateColor;
    ctx.fillRect(-3.5, -11.5, 6, 2.5);
    ctx.fillRect(-3.5, 9, 6, 2.5);

    // Tactical belt radio unit on rear-left
    ctx.fillStyle = '#15171A';
    ctx.fillRect(-8.5, -7, 3, 5.5);

    // Right arm extended holding tactical flashlight
    ctx.fillStyle = '#2C3138';
    ctx.fillRect(2, 5.2, 8.5, 4.2);
    ctx.fillStyle = '#111315';
    ctx.fillRect(8.5, 5.8, 5, 3);

    // Bright physical flashlight lens hotspot
    const lensGlow = ctx.createRadialGradient(13.5, 7.3, 0.5, 13.5, 7.3, 8.5);
    lensGlow.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, 0.95)`);
    lensGlow.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0)`);
    ctx.fillStyle = lensGlow;
    ctx.beginPath();
    ctx.arc(13.5, 7.3, 8.5, 0, Math.PI * 2);
    ctx.fill();

    // Helmet dome
    ctx.fillStyle = '#1C2025';
    ctx.beginPath();
    ctx.arc(0.5, 0, 7.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = stateColor;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Helmet visor / cap brim facing forward
    ctx.fillStyle = '#0E1012';
    ctx.beginPath();
    ctx.ellipse(6.5, 0, 3.0, 4.5, 0, -Math.PI * 0.55, Math.PI * 0.55);
    ctx.fill();

    // Guard shoulder radio LED
    ctx.fillStyle =
      guard.state === 'CHASE'
        ? '#F87171'
        : guard.state === 'SEARCH' || guard.state === 'SUSPICIOUS'
        ? '#FBBF24'
        : '#9CA3AF';
    ctx.beginPath();
    ctx.arc(-1.8, -5.8, 1.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Outer-cone detection meter bar
    if (guard.detectionProgress > 0.05 && guard.detectionProgress < 1) {
      const barW = 28;
      const barX = gx - barW / 2;
      const barY = gy - 36;
      ctx.fillStyle = 'rgba(14, 15, 18, 0.92)';
      ctx.fillRect(barX, barY, barW, 3.5);
      ctx.fillStyle = '#D96B43';
      ctx.fillRect(barX, barY, barW * guard.detectionProgress, 3.5);
    }

    // Crisp ! / ? indicator
    if (guard.alertPopSymbol && nowMs - guard.alertPopAt < 900) {
      const popAge = (nowMs - guard.alertPopAt) / 900;
      const popY = gy - 35 - Math.sin(Math.min(1, popAge * 2.5) * Math.PI * 0.5) * 7;
      const popAlpha = 1 - Math.max(0, (popAge - 0.55) / 0.45);
      ctx.font = '700 16px "Chakra Petch", sans-serif';
      ctx.lineWidth = 3;
      ctx.strokeStyle = `rgba(10, 11, 13, ${(popAlpha * 0.9).toFixed(2)})`;
      ctx.strokeText(guard.alertPopSymbol, gx, popY);
      ctx.fillStyle =
        guard.alertPopSymbol === '!'
          ? `rgba(220, 74, 64, ${popAlpha.toFixed(2)})`
          : `rgba(224, 162, 62, ${popAlpha.toFixed(2)})`;
      ctx.fillText(guard.alertPopSymbol, gx, popY);
    }

    // Crisp bracketed callsign + state tag matching Prototype Screen 02
    const labelText = `[ ${guard.id} · ${GUARD_STATE_TAG[guard.state]} ]`;
    ctx.font = '600 8px "IBM Plex Mono", monospace';
    const textW = ctx.measureText(labelText).width;
    const badgeW = textW + 8;
    const badgeH = 13.5;
    const bx = Math.max(4, Math.min(W - badgeW - 4, gx - badgeW / 2));
    const by = Math.max(4, gy - 29);

    ctx.fillStyle =
      guard.state === 'PATROL'
        ? 'rgba(18, 20, 22, 0.78)'
        : 'rgba(18, 20, 22, 0.92)';
    ctx.fillRect(bx, by, badgeW, badgeH);
    ctx.strokeStyle =
      guard.state === 'PATROL'
        ? 'rgba(138, 147, 158, 0.45)'
        : stateColor;
    ctx.lineWidth = 0.85;
    ctx.strokeRect(bx + 0.5, by + 0.5, badgeW - 1, badgeH - 1);

    ctx.fillStyle =
      guard.state === 'CHASE'
        ? '#F29A90'
        : guard.state === 'SUSPICIOUS' || guard.state === 'SEARCH'
        ? '#F0CA82'
        : '#D8DCE0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText, bx + badgeW / 2, by + badgeH / 2 + 0.5);
  }

  // 16. Particle bursts & muted tactical callouts
  for (const pt of canvasParticles) {
    const age = nowMs - pt.createdAt;
    if (age < 0 || age >= pt.lifeMs) continue;
    const t = age / pt.lifeMs;
    const alpha = Math.max(0, 1 - t);
    const px = (pt.x + pt.vx * (age / 1000)) * CELL_SIZE;
    const py = (pt.y + pt.vy * (age / 1000)) * CELL_SIZE;
    ctx.save();
    ctx.globalAlpha = alpha * 0.85;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(0.8, pt.size * (1 - t * 0.45)), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (const fc of floatingCallouts) {
    const age = nowMs - fc.createdAt;
    if (age < 0 || age >= fc.durationMs) continue;
    const t = age / fc.durationMs;
    const alpha = t < 0.65 ? 1 : (1 - t) / 0.35;
    const fx = fc.x * CELL_SIZE;
    const fy = fc.y * CELL_SIZE - 15 - t * 15;
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.font = '700 10.5px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(10, 11, 13, 0.92)';
    ctx.strokeText(fc.text, fx, fy);
    ctx.fillStyle = fc.color;
    ctx.fillText(fc.text, fx, fy);
    ctx.restore();
  }

  // 17. Wall-Mounted Security Laser Beams
  for (const beam of scannerBeams) {
    if (nowMs >= beam.expiresAt) continue;
    const isWarning = nowMs < beam.warnUntil;
    const cx = beam.axis === 'col' ? (beam.index + 0.5) * CELL_SIZE : 0;
    const cy = beam.axis === 'row' ? (beam.index + 0.5) * CELL_SIZE : 0;

    ctx.save();
    ctx.beginPath();
    if (beam.axis === 'row') {
      ctx.moveTo(CELL_SIZE, cy);
      ctx.lineTo(W - CELL_SIZE, cy);
    } else {
      ctx.moveTo(cx, CELL_SIZE);
      ctx.lineTo(cx, H - CELL_SIZE);
    }

    if (isWarning) {
      ctx.strokeStyle = 'rgba(218, 152, 62, 0.65)';
      ctx.setLineDash([5, 6]);
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else {
      const pulse = 0.72 + 0.28 * Math.sin(nowMs / 65);
      // Fast layered halo avoids costly mobile shadowBlur stalls
      ctx.strokeStyle = `rgba(218, 62, 54, ${(0.22 * pulse).toFixed(2)})`;
      ctx.lineWidth = 8;
      ctx.stroke();

      ctx.strokeStyle = `rgba(218, 62, 54, ${(0.45 * pulse).toFixed(2)})`;
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 138, 120, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // Small emitter housings mounted on opposite walls
    ctx.setLineDash([]);
    ctx.fillStyle = '#2B2E33';
    if (beam.axis === 'row') {
      ctx.fillRect(CELL_SIZE - 2, cy - 4, 6, 8);
      ctx.fillRect(W - CELL_SIZE - 4, cy - 4, 6, 8);
    } else {
      ctx.fillRect(cx - 4, CELL_SIZE - 2, 8, 6);
      ctx.fillRect(cx - 4, H - CELL_SIZE - 4, 8, 6);
    }
    ctx.restore();
  }

  // 18. Blackout Surge Flicker Overlay
  if (blackoutActive) {
    const flicker = 0.44 + 0.08 * Math.sin(nowMs / 85);
    ctx.fillStyle = `rgba(6, 7, 9, ${flicker.toFixed(2)})`;
    ctx.fillRect(0, 0, W, H);
  }

  // 19. Subtle optical camera corner vignette & micro film grain
  const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.34, W / 2, H / 2, W * 0.64);
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, 'rgba(5, 6, 8, 0.44)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  const anyChase = guards.some((g) => g.state === 'CHASE');
  if (anyChase) {
    const pulse = 0.14 + 0.08 * Math.sin(nowMs / 170);
    const cvig = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.66);
    cvig.addColorStop(0, 'rgba(186, 48, 38, 0)');
    cvig.addColorStop(1, `rgba(186, 48, 38, ${pulse.toFixed(2)})`);
    ctx.fillStyle = cvig;
    ctx.fillRect(0, 0, W, H);
  }

  const grain = getGrainCanvas();
  if (grain) {
    if (!cachedGrainPattern) {
      cachedGrainPattern = ctx.createPattern(grain, 'repeat');
    }
    if (cachedGrainPattern) {
      ctx.fillStyle = cachedGrainPattern;
      ctx.fillRect(0, 0, W, H);
    }
  }

  ctx.restore();
}

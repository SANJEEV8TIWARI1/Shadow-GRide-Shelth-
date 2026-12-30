import { bfsReachableCells, cellKey, manhattanDist } from './pathfinding';
import { Cell, GuardState, LevelData } from './types';

/**
 * Belief & Suspicion Heatmap (Section 5.4)
 * Estimates possible player locations across BFS-reachable cells after sight is lost
 * or a sound/radio clue is received. Reduces suspicion for cells inspected by guard vision.
 */
export class BeliefHeatmap {
  public weights: number[][];
  private width: number;
  private height: number;
  public lastClueCell: Cell | null = null;
  private lastPropagationMs = 0;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.weights = Array.from({ length: height }, () => Array(width).fill(0));
  }

  reset(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.weights = Array.from({ length: height }, () => Array(width).fill(0));
    this.lastClueCell = null;
    this.lastPropagationMs = 0;
  }

  /**
   * Injects suspicion using BFS from an observed sighting or sound clue.
   */
  injectClue(
    sourceCell: Cell,
    clueType: 'sighting' | 'sound' | 'radio',
    confidence: number,
    level: LevelData,
    nowMs: number
  ): void {
    if (level.walls[sourceCell.y]?.[sourceCell.x]) return;
    this.lastClueCell = { ...sourceCell };
    this.lastPropagationMs = nowMs;

    const budget = clueType === 'sighting' ? 7 : clueType === 'radio' ? 6 : 5;
    const baseStrength =
      (clueType === 'sighting' ? 1.0 : clueType === 'radio' ? 0.85 : 0.72) *
      Math.max(0.4, confidence);

    const reachable = bfsReachableCells(
      sourceCell,
      budget,
      level.walls,
      level.width,
      level.height
    );

    // Compute nearest exit direction boost so plausible escape corridors get higher suspicion
    for (const { cell, distance } of reachable.values()) {
      const distFactor = Math.exp(-distance / (budget * 0.55));
      let exitAlignment = 0;
      if (level.exits.length > 0 && distance > 0) {
        let minExitFromSource = Infinity;
        let minExitFromCell = Infinity;
        for (const ex of level.exits) {
          minExitFromSource = Math.min(minExitFromSource, manhattanDist(sourceCell, ex));
          minExitFromCell = Math.min(minExitFromCell, manhattanDist(cell, ex));
        }
        if (minExitFromCell < minExitFromSource) {
          exitAlignment = 0.18;
        }
      }

      // Hiding alcoves near the last observed area get a slight plausibility weight
      const isHidingCell = level.grid[cell.y][cell.x] === 'hiding' ? 0.12 : 0;

      const delta = baseStrength * (distFactor + exitAlignment + isHidingCell);
      this.weights[cell.y][cell.x] = Math.min(
        1,
        Math.max(this.weights[cell.y][cell.x] * 0.65, 0) + delta * 0.85
      );
      this.weights[cell.y][cell.x] = Math.min(1, this.weights[cell.y][cell.x]);
    }

    // Ensure the exact clue cell starts peak-weighted
    this.weights[sourceCell.y][sourceCell.x] = Math.max(
      this.weights[sourceCell.y][sourceCell.x],
      Math.min(1, baseStrength)
    );
  }

  /**
   * Clears suspicion on cells currently inside any guard's unobstructed vision cone,
   * and applies gradual decay over time. Also expands slight frontier diffusion
   * while guards are actively searching so the uncertainty cloud remains realistic.
   */
  step(
    dtSec: number,
    allVisibleCells: Cell[],
    anyGuardSearching: boolean,
    level: LevelData,
    nowMs: number
  ): void {
    // 1. Decay existing suspicion
    const decayRate = anyGuardSearching ? 0.055 : 0.16;
    const factor = Math.max(0, 1 - decayRate * dtSec);

    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (level.walls[y][x]) {
          this.weights[y][x] = 0;
        } else {
          const w = this.weights[y][x] * factor;
          this.weights[y][x] = w < 0.015 ? 0 : w;
        }
      }
    }

    // 2. Reduce suspicion in cells currently observed as empty by guard vision
    for (const c of allVisibleCells) {
      if (this.weights[c.y]?.[c.x] !== undefined) {
        this.weights[c.y][c.x] = Math.max(0, this.weights[c.y][c.x] - 2.4 * dtSec);
      }
    }

    // 3. Mild belief wave expansion every 1.6s during active search (models player possibly creeping away)
    if (anyGuardSearching && nowMs - this.lastPropagationMs > 1600) {
      this.lastPropagationMs = nowMs;
      const nextWeights = this.weights.map((row) => [...row]);
      const dirs = [
        { x: 1, y: 0 },
        { x: -1, y: 0 },
        { x: 0, y: 1 },
        { x: 0, y: -1 },
      ];
      for (let y = 1; y < this.height - 1; y++) {
        for (let x = 1; x < this.width - 1; x++) {
          const curr = this.weights[y][x];
          if (curr < 0.18 || level.walls[y][x]) continue;
          for (const d of dirs) {
            const nx = x + d.x;
            const ny = y + d.y;
            if (!level.walls[ny][nx]) {
              nextWeights[ny][nx] = Math.min(1, Math.max(nextWeights[ny][nx], curr * 0.58));
            }
          }
        }
      }
      this.weights = nextWeights;
    }
  }

  /**
   * Divides high-suspicion cells among searching/suspicious guards so all 4
   * guards do not converge on the exact same tile (Section 5.4).
   */
  assignSearchCells(guards: GuardState[], level: LevelData): void {
    const candidates: Array<{ cell: Cell; weight: number }> = [];
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (!level.walls[y][x] && this.weights[y][x] >= 0.08) {
          candidates.push({ cell: { x, y }, weight: this.weights[y][x] });
        }
      }
    }

    candidates.sort((a, b) => b.weight - a.weight);
    const claimedKeys = new Set<string>();

    for (const guard of guards) {
      if (guard.state !== 'SEARCH' && guard.state !== 'SUSPICIOUS') {
        guard.assignedSearchCells = [];
        continue;
      }

      // Rank candidates by suspicion weight, distance from guard, and spatial spread from already-claimed targets
      const scored = candidates
        .slice(0, 65)
        .filter((c) => !claimedKeys.has(cellKey(c.cell)))
        .map((c) => {
          const dist = manhattanDist(guard.currentCell, c.cell);
          // Slight quadrant preference based on guard.regionBias (0..3)
          const midX = this.width / 2;
          const midY = this.height / 2;
          const inPreferredHalf =
            (guard.regionBias === 0 && c.cell.x <= midX && c.cell.y <= midY) ||
            (guard.regionBias === 1 && c.cell.x >= midX && c.cell.y <= midY) ||
            (guard.regionBias === 2 && c.cell.x <= midX && c.cell.y >= midY) ||
            (guard.regionBias === 3 && c.cell.x >= midX && c.cell.y >= midY);
          const biasBonus = inPreferredHalf ? 0.14 : 0;
          const score = c.weight * 2.2 + biasBonus - dist * 0.035;
          return { cell: c.cell, score };
        })
        .sort((a, b) => b.score - a.score);

      const assigned = scored.slice(0, 4).map((s) => s.cell);
      for (const a of assigned) {
        claimedKeys.add(cellKey(a));
      }
      guard.assignedSearchCells = assigned;
    }
  }

  getHighestSuspicionCell(): { cell: Cell; weight: number } | null {
    let bestWeight = 0;
    let bestCell: Cell | null = null;
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (this.weights[y][x] > bestWeight) {
          bestWeight = this.weights[y][x];
          bestCell = { x, y };
        }
      }
    }
    return bestCell ? { cell: bestCell, weight: bestWeight } : null;
  }

  getTotalSuspicionMass(): number {
    let sum = 0;
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        sum += this.weights[y][x];
      }
    }
    return sum;
  }
}

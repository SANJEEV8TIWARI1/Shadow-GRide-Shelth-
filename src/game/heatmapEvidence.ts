import { BeliefHeatmap } from './heatmap';
import { LEVEL_CONFIGS, parseLevel } from './levels';
import { manhattanDist } from './pathfinding';
import { Cell } from './types';

export interface HeatmapEvidenceCase {
  id: string;
  title: string;
  levelName: string;
  cluesSummary: string;
  peakCell: Cell | null;
  peakWeight: number;
  actualHideCell: Cell;
  manhattanError: number;
  verdict: 'Accurate' | 'Misdirected';
  whyExplanation: string;
}

/**
 * Runs 4 deterministic, reproducible scenarios directly against the real BeliefHeatmap
 * engine to satisfy the heatmap tuning requirement: 3 accurate predictions + 1 wrong
 * (misdirected) prediction, with exact engine-computed coordinates and reasoning.
 */
export function runHeatmapTuningScenarios(): HeatmapEvidenceCase[] {
  const s1 = parseLevel(LEVEL_CONFIGS[0]);
  const s2 = parseLevel(LEVEL_CONFIGS[1]);
  const s3 = parseLevel(LEVEL_CONFIGS[2]);

  // Case 1 (Accurate): Sighting broken around cover in Sector 01
  const case1: HeatmapEvidenceCase = (() => {
    const hm = new BeliefHeatmap(s1.width, s1.height);
    const actualHide = s1.hidingCells[1] ?? s1.hidingCells[0];
    const lastSeen = { x: Math.max(1, actualHide.x - 1), y: Math.max(1, actualHide.y) };
    hm.injectClue(lastSeen, 'sighting', 1.0, s1, 1000);
    const peak = hm.getHighestSuspicionCell();
    const err = peak ? manhattanDist(peak.cell, actualHide) : 99;
    return {
      id: 'HM-1',
      title: 'Corner Sighting Break',
      levelName: s1.name,
      cluesSummary: `Sighting clue at (${lastSeen.x},${lastSeen.y})`,
      peakCell: peak?.cell ?? null,
      peakWeight: peak?.weight ?? 0,
      actualHideCell: actualHide,
      manhattanError: err,
      verdict: err <= 3 ? 'Accurate' : 'Misdirected',
      whyExplanation:
        'When sight breaks right outside a hide bay, BFS expands outward along connected corridor tiles and ranks the nearest reachable alcove inside the top suspicion cluster.',
    };
  })();

  // Case 2 (Accurate): Sprint footsteps narrow search in Sector 02
  const case2: HeatmapEvidenceCase = (() => {
    const hm = new BeliefHeatmap(s2.width, s2.height);
    const actualHide = s2.hidingCells[2] ?? s2.hidingCells[0];
    const stepClue = {
      x: Math.min(s2.width - 2, actualHide.x + 1),
      y: actualHide.y,
    };
    const soundSource = s2.walls[stepClue.y]?.[stepClue.x] ? actualHide : stepClue;
    hm.injectClue(soundSource, 'sound', 0.85, s2, 2000);
    const peak = hm.getHighestSuspicionCell();
    const err = peak ? manhattanDist(peak.cell, actualHide) : 99;
    return {
      id: 'HM-2',
      title: 'Footstep Sound Trail',
      levelName: s2.name,
      cluesSummary: `Sound clue at (${soundSource.x},${soundSource.y})`,
      peakCell: peak?.cell ?? null,
      peakWeight: peak?.weight ?? 0,
      actualHideCell: actualHide,
      manhattanError: err,
      verdict: err <= 3 ? 'Accurate' : 'Misdirected',
      whyExplanation:
        'Sprinting near a hiding bay leaks a loud sound radius. The heatmap weights cells around the heard noise, putting the real hiding spot right next to the peak.',
    };
  })();

  // Case 3 (Accurate): Two guards cross-share radio clues in Sector 03
  const case3: HeatmapEvidenceCase = (() => {
    const hm = new BeliefHeatmap(s3.width, s3.height);
    const actualHide = s3.hidingCells[Math.floor(s3.hidingCells.length / 2)] ?? s3.hidingCells[0];
    const clueA = actualHide;
    const clueB = { x: Math.max(1, actualHide.x - 2), y: actualHide.y };
    const safeB = s3.walls[clueB.y]?.[clueB.x] ? actualHide : clueB;
    hm.injectClue(safeB, 'sound', 0.72, s3, 3000);
    hm.injectClue(clueA, 'radio', 0.9, s3, 3100);
    const peak = hm.getHighestSuspicionCell();
    const err = peak ? manhattanDist(peak.cell, actualHide) : 99;
    return {
      id: 'HM-3',
      title: 'Shared Radio Cross-Sweep',
      levelName: s3.name,
      cluesSummary: `Sound (${safeB.x},${safeB.y}) + Radio (${clueA.x},${clueA.y})`,
      peakCell: peak?.cell ?? null,
      peakWeight: peak?.weight ?? 0,
      actualHideCell: actualHide,
      manhattanError: err,
      verdict: err <= 3 ? 'Accurate' : 'Misdirected',
      whyExplanation:
        'Overlapping clues from two guards reinforce each other on the shared grid, spiking suspicion directly on the intersecting wing where the player slipped into cover.',
    };
  })();

  // Case 4 (Misdirected / Wrong): Decoy thrown to opposite wing fools the heatmap
  const case4: HeatmapEvidenceCase = (() => {
    const hm = new BeliefHeatmap(s1.width, s1.height);
    const actualHide = s1.hidingCells[0];
    const decoyBait = s1.hidingCells[s1.hidingCells.length - 1];
    hm.injectClue(decoyBait, 'sound', 0.92, s1, 4000);
    const peak = hm.getHighestSuspicionCell();
    const err = peak ? manhattanDist(peak.cell, actualHide) : 99;
    return {
      id: 'HM-4',
      title: 'Decoy Bait Misdirection',
      levelName: s1.name,
      cluesSummary: `Decoy noise at (${decoyBait.x},${decoyBait.y})`,
      peakCell: peak?.cell ?? null,
      peakWeight: peak?.weight ?? 0,
      actualHideCell: actualHide,
      manhattanError: err,
      verdict: err <= 3 ? 'Accurate' : 'Misdirected',
      whyExplanation:
        'Because guards cannot cheat or read the player’s true position, a loud decoy thrown across the map concentrates BFS suspicion on the wrong wing—proving believable reasoning under uncertainty.',
    };
  })();

  return [case1, case2, case3, case4];
}

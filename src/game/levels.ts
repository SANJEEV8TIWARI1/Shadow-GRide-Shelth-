import { bfsReachableCells, cellKey, hasLineOfSight } from './pathfinding';
import { Cell, LevelConfig, LevelData, LevelFairnessReport, TileType } from './types';

// Grid dimensions: 24 columns x 16 rows
// Legend:
// '#' = Wall
// '.' = Walkable Floor
// 'S' = Player Spawn
// 'E' = Exit
// 'H' = Hiding Alcove (reduces visibility when standing inside)

export const LEVEL_CONFIGS: LevelConfig[] = [
  {
    id: 'sector-1',
    name: 'Sector 01: Archive Wing',
    subtitle: 'Symmetric corridors, central LOS pillars, and 4 recessed hide sections',
    width: 24,
    height: 16,
    ascii: [
      '########################',
      '#S..#.....HH.......#..E#',
      '#...#..............#...#',
      '#......##......##......#',
      '#......##......##......#',
      '#..##..............##..#',
      '#..##....##..##....##..#',
      '#HH......#....#......HH#',
      '#........#....#........#',
      '#..##....##..##....##..#',
      '#..##..............##..#',
      '#......##......##......#',
      '#......##......##......#',
      '#...#.....HH.......#...#',
      '#...#..............#..E#',
      '########################',
    ],
    patrolPaths: [
      // Guard 1: North-West wing loop
      [
        { x: 5, y: 2 },
        { x: 11, y: 2 },
        { x: 11, y: 5 },
        { x: 5, y: 5 },
      ],
      // Guard 2: North-East wing loop
      [
        { x: 13, y: 2 },
        { x: 18, y: 2 },
        { x: 18, y: 5 },
        { x: 13, y: 5 },
      ],
      // Guard 3: South-West wing loop
      [
        { x: 5, y: 10 },
        { x: 11, y: 10 },
        { x: 11, y: 13 },
        { x: 5, y: 13 },
      ],
      // Guard 4: East perimeter & exit approach
      [
        { x: 14, y: 10 },
        { x: 18, y: 10 },
        { x: 18, y: 4 },
        { x: 21, y: 4 },
        { x: 21, y: 11 },
        { x: 14, y: 11 },
      ],
    ],
    intelCells: [
      { x: 11, y: 7 },
      { x: 17, y: 3 },
      { x: 9, y: 12 },
    ],
  },
  {
    id: 'sector-2',
    name: 'Sector 02: Data Vault',
    subtitle: 'Open central atrium flanked by sound-buffered bypass ducts and hide bays',
    width: 24,
    height: 16,
    ascii: [
      '########################',
      '#S....#..........#....E#',
      '#.....#...####...#.....#',
      '#..#......#..#......#..#',
      '#..#HH............HH#..#',
      '#..####..........####..#',
      '#......................#',
      '#....##...####...##....#',
      '#....##...####...##....#',
      '#......................#',
      '#..####..........####..#',
      '#..#HH............HH#..#',
      '#..#......#..#......#..#',
      '#.....#...####...#.....#',
      '#.....#..........#....E#',
      '########################',
    ],
    patrolPaths: [
      // Guard 1: Upper atrium sweep
      [
        { x: 7, y: 4 },
        { x: 16, y: 4 },
        { x: 16, y: 6 },
        { x: 7, y: 6 },
      ],
      // Guard 2: Lower atrium sweep
      [
        { x: 16, y: 9 },
        { x: 7, y: 9 },
        { x: 7, y: 11 },
        { x: 16, y: 11 },
      ],
      // Guard 3: West security corridor
      [
        { x: 1, y: 6 },
        { x: 1, y: 13 },
        { x: 5, y: 13 },
        { x: 5, y: 6 },
      ],
      // Guard 4: East vault guard
      [
        { x: 18, y: 3 },
        { x: 22, y: 3 },
        { x: 22, y: 12 },
        { x: 18, y: 12 },
      ],
    ],
    intelCells: [
      { x: 11, y: 5 },
      { x: 12, y: 10 },
      { x: 20, y: 7 },
    ],
  },
  {
    id: 'sector-3',
    name: 'Sector 03: Containment Grid',
    subtitle: 'Interconnected security chambers with overlapping patrol arcs and hide zones',
    width: 24,
    height: 16,
    ascii: [
      '########################',
      '#S...#...HH.....#.....E#',
      '#....#..........#......#',
      '#.##....######....##...#',
      '#.......#....#.........#',
      '####....#....#......####',
      '#..HH.............HH...#',
      '#......##....##........#',
      '#........#..#..........#',
      '#..##....#..#.....##...#',
      '#..##.............##...#',
      '#.......######.........#',
      '#..#..............#.HH.#',
      '#..#...HH.........#....#',
      '#.................#...E#',
      '########################',
    ],
    patrolPaths: [
      // Guard 1: North chamber patrol
      [
        { x: 6, y: 2 },
        { x: 15, y: 2 },
        { x: 15, y: 6 },
        { x: 6, y: 6 },
      ],
      // Guard 2: Central-West junction
      [
        { x: 2, y: 7 },
        { x: 6, y: 7 },
        { x: 6, y: 12 },
        { x: 2, y: 12 },
      ],
      // Guard 3: South corridor patrol
      [
        { x: 7, y: 13 },
        { x: 16, y: 13 },
        { x: 16, y: 9 },
        { x: 13, y: 9 },
        { x: 13, y: 13 },
      ],
      // Guard 4: East containment response
      [
        { x: 18, y: 2 },
        { x: 21, y: 2 },
        { x: 21, y: 10 },
        { x: 17, y: 10 },
        { x: 17, y: 6 },
      ],
    ],
    intelCells: [
      { x: 11, y: 4 },
      { x: 6, y: 10 },
      { x: 19, y: 7 },
    ],
  },
];

// Freeze level definitions deeply so runtime tampering cannot alter walls, exits, or patrol paths
for (const cfg of LEVEL_CONFIGS) {
  Object.freeze(cfg.ascii);
  cfg.patrolPaths.forEach((path) => {
    path.forEach((pt) => Object.freeze(pt));
    Object.freeze(path);
  });
  Object.freeze(cfg.patrolPaths);
  cfg.intelCells.forEach((pt) => Object.freeze(pt));
  Object.freeze(cfg.intelCells);
  Object.freeze(cfg);
}
Object.freeze(LEVEL_CONFIGS);

export function parseLevel(config: LevelConfig): LevelData {
  const grid: TileType[][] = [];
  const walls: boolean[][] = [];
  let spawn: Cell = { x: 1, y: 1 };
  const exits: Cell[] = [];
  const hidingCells: Cell[] = [];

  for (let y = 0; y < config.height; y++) {
    const rowGrid: TileType[] = [];
    const rowWalls: boolean[] = [];
    const line = config.ascii[y] ?? '';
    for (let x = 0; x < config.width; x++) {
      const ch = line[x] ?? '#';
      if (ch === '#') {
        rowGrid.push('wall');
        rowWalls.push(true);
      } else if (ch === 'S') {
        rowGrid.push('spawn');
        rowWalls.push(false);
        spawn = { x, y };
      } else if (ch === 'E') {
        rowGrid.push('exit');
        rowWalls.push(false);
        exits.push({ x, y });
      } else if (ch === 'H') {
        rowGrid.push('hiding');
        rowWalls.push(false);
        hidingCells.push({ x, y });
      } else {
        rowGrid.push('floor');
        rowWalls.push(false);
      }
    }
    grid.push(rowGrid);
    walls.push(rowWalls);
  }

  const frozenGrid = Object.freeze(grid.map((row) => Object.freeze(row))) as TileType[][];
  const frozenWalls = Object.freeze(walls.map((row) => Object.freeze(row))) as boolean[][];
  const guardStartCells = config.patrolPaths.map((p) => ({ ...p[0] }));

  return Object.freeze({
    id: config.id,
    name: config.name,
    subtitle: config.subtitle,
    width: config.width,
    height: config.height,
    grid: frozenGrid,
    walls: frozenWalls,
    spawn,
    exits,
    hidingCells,
    intelCells: config.intelCells.map((c) => ({ ...c })),
    patrolPaths: config.patrolPaths.map((path) => path.map((c) => ({ ...c }))),
    guardStartCells,
  });
}

/**
 * Programmatically verifies Section 7.4 Level Fairness:
 * - Every hiding spot is reachable from spawn
 * - Exits are reachable from spawn
 * - No walkable cell is isolated
 * - Walls block line of sight
 */
export function auditLevelFairness(level: LevelData): LevelFairnessReport {
  const reachable = bfsReachableCells(level.spawn, level.width * level.height, level.walls, level.width, level.height);

  let totalWalkable = 0;
  for (let y = 0; y < level.height; y++) {
    for (let x = 0; x < level.width; x++) {
      if (!level.walls[y][x]) totalWalkable++;
    }
  }

  const reachableWalkable = reachable.size;
  const isolatedCells = Math.max(0, totalWalkable - reachableWalkable);
  const reachableExits = level.exits.filter((e) => reachable.has(cellKey(e))).length;
  const reachableHidingSpots = level.hidingCells.filter((h) => reachable.has(cellKey(h))).length;

  // Verify walls block sight by finding a wall between two walkable cells
  let wallsBlockSight = true;
  for (let y = 1; y < level.height - 1; y++) {
    for (let x = 1; x < level.width - 1; x++) {
      if (level.walls[y][x] && !level.walls[y][x - 1] && !level.walls[y][x + 1]) {
        if (hasLineOfSight({ x: x - 1, y }, { x: x + 1, y }, level.walls, level.width, level.height)) {
          wallsBlockSight = false;
        }
        break;
      }
    }
  }

  const isValid =
    isolatedCells === 0 &&
    reachableExits >= 1 &&
    reachableHidingSpots === level.hidingCells.length &&
    wallsBlockSight &&
    level.patrolPaths.length === 4;

  return {
    levelId: level.id,
    isValid,
    totalWalkable,
    reachableWalkable,
    isolatedCells,
    reachableExits,
    totalExits: level.exits.length,
    reachableHidingSpots,
    totalHidingSpots: level.hidingCells.length,
    wallsBlockSight,
  };
}

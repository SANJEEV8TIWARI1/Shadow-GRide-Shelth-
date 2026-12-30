import { Cell } from './types';

export function cellKey(c: Cell): string {
  return `${c.x},${c.y}`;
}

export function sameCell(a: Cell | null, b: Cell | null): boolean {
  if (!a || !b) return false;
  return a.x === b.x && a.y === b.y;
}

export function inBounds(x: number, y: number, width: number, height: number): boolean {
  return x >= 0 && y >= 0 && x < width && y < height;
}

export function manhattanDist(a: Cell, b: Cell): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function euclideanDist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

/**
 * Bresenham's Grid Line-of-Sight Algorithm (Section 5.1)
 * Returns true if there is an unobstructed line of walkable cells between `from` and `to`.
 * Walls block vision completely.
 */
export function hasLineOfSight(
  from: Cell,
  to: Cell,
  walls: boolean[][],
  width: number,
  height: number
): boolean {
  let x0 = from.x;
  let y0 = from.y;
  const x1 = to.x;
  const y1 = to.y;

  if (!inBounds(x0, y0, width, height) || !inBounds(x1, y1, width, height)) {
    return false;
  }
  if (walls[y0][x0] || walls[y1][x1]) {
    return false;
  }

  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  while (true) {
    if ((x0 !== from.x || y0 !== from.y) && walls[y0][x0]) {
      return false;
    }
    if (x0 === x1 && y0 === y1) {
      return true;
    }
    const e2 = 2 * err;
    // Diagonal corner check to prevent peeking diagonally between two adjacent corner walls
    if (e2 > -dy && e2 < dx) {
      const nextX = x0 + sx;
      const nextY = y0 + sy;
      if (
        inBounds(nextX, y0, width, height) &&
        inBounds(x0, nextY, width, height) &&
        walls[y0][nextX] &&
        walls[nextY][x0]
      ) {
        return false;
      }
    }
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }
}

/**
 * BFS Reachable Cells within a movement budget (Section 5.4).
 * Returns a Map from "x,y" to { cell, distance }.
 */
export function bfsReachableCells(
  start: Cell,
  maxSteps: number,
  walls: boolean[][],
  width: number,
  height: number
): Map<string, { cell: Cell; distance: number }> {
  const visited = new Map<string, { cell: Cell; distance: number }>();
  if (!inBounds(start.x, start.y, width, height) || walls[start.y][start.x]) {
    return visited;
  }

  const queue: Array<{ cell: Cell; distance: number }> = [{ cell: start, distance: 0 }];
  visited.set(cellKey(start), { cell: start, distance: 0 });

  const dirs = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ];

  let head = 0;
  while (head < queue.length) {
    const current = queue[head++];
    if (current.distance >= maxSteps) continue;

    for (const d of dirs) {
      const nx = current.cell.x + d.x;
      const ny = current.cell.y + d.y;
      if (!inBounds(nx, ny, width, height) || walls[ny][nx]) continue;
      const key = `${nx},${ny}`;
      if (!visited.has(key)) {
        const nextEntry = { cell: { x: nx, y: ny }, distance: current.distance + 1 };
        visited.set(key, nextEntry);
        queue.push(nextEntry);
      }
    }
  }

  return visited;
}

/**
 * A* Pathfinding on the 2D grid (Section 6.1 & Viva Q5).
 * Returns ordered array of cells excluding start and including goal.
 */
export function findPathAStar(
  start: Cell,
  goal: Cell,
  walls: boolean[][],
  width: number,
  height: number
): Cell[] {
  if (!inBounds(start.x, start.y, width, height) || !inBounds(goal.x, goal.y, width, height)) {
    return [];
  }
  if (walls[goal.y][goal.x]) return [];
  if (sameCell(start, goal)) return [];

  const startKey = cellKey(start);
  const goalKey = cellKey(goal);

  const openSet = new Set<string>([startKey]);
  const cameFrom = new Map<string, Cell>();
  const gScore = new Map<string, number>([[startKey, 0]]);
  const fScore = new Map<string, number>([[startKey, manhattanDist(start, goal)]]);
  const cellLookup = new Map<string, Cell>([[startKey, start]]);

  const dirs = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ];

  while (openSet.size > 0) {
    let currentKey = '';
    let bestF = Infinity;
    for (const key of openSet) {
      const f = fScore.get(key) ?? Infinity;
      if (f < bestF) {
        bestF = f;
        currentKey = key;
      }
    }

    if (currentKey === goalKey) {
      const path: Cell[] = [];
      let curr: Cell | undefined = goal;
      let currKey = goalKey;
      while (curr && currKey !== startKey) {
        path.push(curr);
        curr = cameFrom.get(currKey);
        currKey = curr ? cellKey(curr) : '';
      }
      return path.reverse();
    }

    openSet.delete(currentKey);
    const current = cellLookup.get(currentKey)!;
    const currentG = gScore.get(currentKey) ?? Infinity;

    for (const d of dirs) {
      const nx = current.x + d.x;
      const ny = current.y + d.y;
      if (!inBounds(nx, ny, width, height) || walls[ny][nx]) continue;

      const neighbor: Cell = { x: nx, y: ny };
      const nKey = cellKey(neighbor);
      cellLookup.set(nKey, neighbor);

      const tentativeG = currentG + 1;
      if (tentativeG < (gScore.get(nKey) ?? Infinity)) {
        cameFrom.set(nKey, current);
        gScore.set(nKey, tentativeG);
        fScore.set(nKey, tentativeG + manhattanDist(neighbor, goal));
        openSet.add(nKey);
      }
    }
  }

  return [];
}

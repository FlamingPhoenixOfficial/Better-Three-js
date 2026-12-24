/** Grid-based A* pathfinding for tile maps and navigation meshes. */

export interface GridPoint {
  readonly x: number;
  readonly y: number;
}

export interface PathOptions {
  /** Allow diagonal movement. Defaults to false. */
  diagonal?: boolean;
  /** Prevent diagonal movement through blocked corner cells. Defaults to true. */
  preventCornerCutting?: boolean;
}

interface HeapNode { index: number; score: number }

class MinHeap {
  private readonly values: HeapNode[] = [];
  get size(): number { return this.values.length; }

  push(value: HeapNode): void {
    const a = this.values;
    a.push(value);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >>> 1;
      if (a[p].score <= value.score) break;
      a[i] = a[p];
      i = p;
    }
    a[i] = value;
  }

  pop(): HeapNode | undefined {
    const a = this.values;
    if (a.length === 0) return undefined;
    const root = a[0];
    const last = a.pop()!;
    if (a.length > 0) {
      let i = 0;
      while (true) {
        const left = i * 2 + 1, right = left + 1;
        if (left >= a.length) break;
        const child = right < a.length && a[right].score < a[left].score ? right : left;
        if (a[child].score >= last.score) break;
        a[i] = a[child];
        i = child;
      }
      a[i] = last;
    }
    return root;
  }
}

/** A bounded, mutable, four/eight-connected navigation grid. */
export class NavigationGrid {
  readonly width: number;
  readonly height: number;
  private readonly blocked: Uint8Array;

  constructor(width: number, height: number) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
      throw new RangeError('Grid dimensions must be positive integers.');
    }
    if (width * height > 4_000_000) throw new RangeError('Grid is too large (maximum 4 million cells).');
    this.width = width;
    this.height = height;
    this.blocked = new Uint8Array(width * height);
  }

  inBounds(x: number, y: number): boolean {
    return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  isWalkable(x: number, y: number): boolean {
    return this.inBounds(x, y) && this.blocked[y * this.width + x] === 0;
  }

  setWalkable(x: number, y: number, walkable: boolean): void {
    this.assertBounds(x, y);
    this.blocked[y * this.width + x] = walkable ? 0 : 1;
  }

  setBlocked(x: number, y: number, blocked = true): void {
    this.setWalkable(x, y, !blocked);
  }

  /** Find a shortest path including both start and goal, or null when unreachable. */
  findPath(startX: number, startY: number, goalX: number, goalY: number, options: PathOptions = {}): GridPoint[] | null {
    if (!this.isWalkable(startX, startY) || !this.isWalkable(goalX, goalY)) return null;
    const start = startY * this.width + startX;
    const goal = goalY * this.width + goalX;
    if (start === goal) return [{ x: startX, y: startY }];

    const diagonal = options.diagonal ?? false;
    const preventCorners = options.preventCornerCutting ?? true;
    const total = this.width * this.height;
    const costs = new Float64Array(total);
    costs.fill(Infinity);
    const parents = new Int32Array(total);
    parents.fill(-1);
    const closed = new Uint8Array(total);
    const open = new MinHeap();
    const heuristic = (x: number, y: number): number => {
      const dx = Math.abs(goalX - x), dy = Math.abs(goalY - y);
      return diagonal ? Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy) : dx + dy;
    };
    costs[start] = 0;
    open.push({ index: start, score: heuristic(startX, startY) });

    const directions = diagonal
      ? [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]]
      : [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1]];

    while (open.size > 0) {
      const current = open.pop()!.index;
      if (closed[current]) continue;
      if (current === goal) {
        const path: GridPoint[] = [];
        let at = goal;
        while (at !== -1) {
          path.push({ x: at % this.width, y: Math.floor(at / this.width) });
          if (at === start) break;
          at = parents[at];
        }
        if (path[path.length - 1].x !== startX || path[path.length - 1].y !== startY) return null;
        return path.reverse();
      }
      closed[current] = 1;
      const x = current % this.width, y = Math.floor(current / this.width);
      for (const [dx, dy, moveCost] of directions) {
        const nx = x + dx, ny = y + dy;
        if (!this.isWalkable(nx, ny)) continue;
        if (diagonal && dx !== 0 && dy !== 0 && preventCorners &&
            (!this.isWalkable(x + dx, y) || !this.isWalkable(x, y + dy))) continue;
        const next = ny * this.width + nx;
        if (closed[next]) continue;
        const tentative = costs[current] + moveCost;
        if (tentative >= costs[next]) continue;
        costs[next] = tentative;
        parents[next] = current;
        open.push({ index: next, score: tentative + heuristic(nx, ny) });
      }
    }
    return null;
  }

  private assertBounds(x: number, y: number): void {
    if (!this.inBounds(x, y)) throw new RangeError(`Grid coordinate (${x}, ${y}) is out of bounds.`);
  }
}

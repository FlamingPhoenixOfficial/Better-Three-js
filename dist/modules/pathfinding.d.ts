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
/** A bounded, mutable, four/eight-connected navigation grid. */
export declare class NavigationGrid {
    readonly width: number;
    readonly height: number;
    private readonly blocked;
    constructor(width: number, height: number);
    inBounds(x: number, y: number): boolean;
    isWalkable(x: number, y: number): boolean;
    setWalkable(x: number, y: number, walkable: boolean): void;
    setBlocked(x: number, y: number, blocked?: boolean): void;
    /** Find a shortest path including both start and goal, or null when unreachable. */
    findPath(startX: number, startY: number, goalX: number, goalY: number, options?: PathOptions): GridPoint[] | null;
    private assertBounds;
}

export interface Box {
    x: number;
    z: number;
    halfW: number;
    halfD: number;
}
export interface CircleResult {
    x: number;
    z: number;
    hit: boolean;
}
/** If the circle overlaps the box, return the pushed-out [x, z]. Else null. */
export declare function circleVsBox(x: number, z: number, radius: number, box: Box): [number, number] | null;
/** Push a circle out of all boxes. */
export declare function resolveCircle(x: number, z: number, radius: number, boxes: Box[]): CircleResult;
/** Move a circle by (dx, dz) and slide along any boxes it hits. */
export declare function moveCircle(x: number, z: number, dx: number, dz: number, radius: number, boxes: Box[]): CircleResult;
export declare function boxesOverlap(ax: number, az: number, ahw: number, ahd: number, bx: number, bz: number, bhw: number, bhd: number): boolean;
export declare function circlesOverlap(ax: number, az: number, ar: number, bx: number, bz: number, br: number): boolean;
export declare function spheresOverlap(a: [number, number, number], ra: number, b: [number, number, number], rb: number): boolean;
export declare function distance2D(ax: number, az: number, bx: number, bz: number): number;

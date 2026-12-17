export interface GeometryData {
    readonly vertices: Float32Array;
    readonly indices: Uint32Array;
    readonly radius: number;
}
export interface MeshDef {
    readonly name: string;
    readonly builtin?: 'cube' | 'sphere' | 'plane';
    readonly geometry?: GeometryData;
}
export declare const Cube: MeshDef;
export declare const Sphere: MeshDef;
export declare const Plane: MeshDef;
/** Make a custom mesh from geometry data (used by the glTF loader). */
export declare function createMesh(name: string, geometry: GeometryData): MeshDef;
export declare function builtinGeometry(kind: 'cube' | 'sphere' | 'plane'): GeometryData;
export declare function geometryOf(mesh: MeshDef): GeometryData;
export declare const VERTEX_FLOATS = 8;

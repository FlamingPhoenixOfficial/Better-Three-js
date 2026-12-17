import type { Model, Texture } from './types';
export interface GLTFPrimitive {
    /** Interleaved vertices: position xyz, normal xyz, uv (8 floats per vertex). */
    readonly vertices: Float32Array;
    readonly indices: Uint32Array;
    readonly color: [number, number, number, number] | null;
    readonly textureSource: number;
}
export interface GLTFImage {
    readonly bytes: Uint8Array | null;
    readonly mimeType: string;
    readonly uri: string | null;
}
export interface ParsedGLTF {
    readonly primitives: GLTFPrimitive[];
    readonly images: GLTFImage[];
    readonly baseUrl: string;
}
/** Parse glTF or GLB bytes. External .bin buffers must be passed in `external` (loadGLTF does this). */
export declare function parseGLTF(data: ArrayBuffer, external?: Record<string, Uint8Array>, baseUrl?: string): ParsedGLTF;
/** Fetch and parse a .gltf or .glb model from a URL. */
export declare function loadGLTF(url: string): Promise<ParsedGLTF>;
/** Turn parsed glTF data into a Model that world.spawn() accepts. */
export declare function toModel(parsed: ParsedGLTF, name: string, makeTexture: (bitmap: ImageBitmap) => Texture): Promise<Model>;

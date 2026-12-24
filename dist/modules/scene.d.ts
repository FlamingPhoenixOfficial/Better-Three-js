/** Optional, renderer-independent scene document serialization and persistence. */
export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | {
    [key: string]: JsonValue;
};
export interface SceneComponentData {
    readonly version: number;
    readonly data: JsonValue;
}
export interface SceneEntityData {
    readonly id: string;
    readonly name?: string;
    readonly parent?: string | null;
    readonly active?: boolean;
    readonly components: Readonly<Record<string, SceneComponentData>>;
}
export interface SceneDocument {
    readonly format: 'better-three-js-scene';
    readonly version: number;
    readonly name?: string;
    readonly metadata?: Readonly<Record<string, JsonValue>>;
    readonly entities: readonly SceneEntityData[];
}
export interface SceneLimits {
    readonly maxBytes?: number;
    readonly maxDepth?: number;
    readonly maxEntities?: number;
}
export interface ComponentSchema<T extends JsonValue = JsonValue> {
    readonly version: number;
    readonly validate?: (data: JsonValue) => data is T;
    readonly migrate?: (data: JsonValue, fromVersion: number) => T;
}
export type SceneMigration = (scene: SceneDocument) => SceneDocument;
export interface SceneStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}
/** Creates a new empty scene document using the current format version. */
export declare function createScene(name?: string): SceneDocument;
/** JSON-only scene serializer with component schema validation and version migrations. */
export declare class SceneSerializer {
    private readonly schemas;
    private readonly migrations;
    private readonly limits;
    constructor(limits?: SceneLimits);
    registerComponent<T extends JsonValue>(type: string, schema: ComponentSchema<T>): () => void;
    /** Register a one-step scene-format upgrade from the supplied version. */
    registerMigration(fromVersion: number, migration: SceneMigration): () => void;
    stringify(scene: SceneDocument): string;
    parse(json: string): SceneDocument;
    private normalize;
}
export interface ScenePersistenceOptions {
    readonly storage?: SceneStorage;
    readonly prefix?: string;
    readonly serializer?: SceneSerializer;
}
/** Persist a scene under a key. Returns false if storage is unavailable or quota is exceeded. */
export declare function saveScene(key: string, scene: SceneDocument, options?: ScenePersistenceOptions): boolean;
/** Load and validate a scene, returning null when missing or invalid. */
export declare function loadScene(key: string, options?: ScenePersistenceOptions): SceneDocument | null;
/** Remove one persisted scene. */
export declare function removeScene(key: string, options?: ScenePersistenceOptions): void;

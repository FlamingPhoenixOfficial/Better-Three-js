/** Optional, renderer-independent scene document serialization and persistence. */

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

export interface SceneComponentData { readonly version: number; readonly data: JsonValue; }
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
export interface SceneLimits { readonly maxBytes?: number; readonly maxDepth?: number; readonly maxEntities?: number; }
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
const FORMAT = 'better-three-js-scene' as const;
const CURRENT_VERSION = 2;
const DEFAULT_LIMITS: Required<SceneLimits> = { maxBytes: 8 * 1024 * 1024, maxDepth: 64, maxEntities: 100_000 };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
function cloneJson(value: unknown, maxDepth: number, depth = 0, seen = new Set<object>()): JsonValue {
  if (depth > maxDepth) throw new RangeError('Scene data exceeds the maximum nesting depth.');
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('Scene data cannot contain non-finite numbers.');
    return value;
  }
  if (typeof value !== 'object') throw new TypeError('Scene data must contain only JSON values.');
  if (seen.has(value)) throw new TypeError('Scene data cannot contain circular references.');
  seen.add(value);
  try {
    if (Array.isArray(value)) return value.map((item) => cloneJson(item, maxDepth, depth + 1, seen));
    if (!isPlainObject(value)) throw new TypeError('Scene data must use plain objects.');
    const result: Record<string, JsonValue> = {};
    for (const [key, item] of Object.entries(value)) {
      if (key === '__proto__' || key === 'prototype' || key === 'constructor') throw new TypeError('Scene data contains a reserved object key.');
      result[key] = cloneJson(item, maxDepth, depth + 1, seen);
    }
    return result;
  } finally { seen.delete(value); }
}
function validateDocumentShape(input: unknown, limits: Required<SceneLimits>): asserts input is SceneDocument {
  if (!isPlainObject(input)) throw new TypeError('Scene document must be an object.');
  if (input.format !== FORMAT) throw new TypeError('Unrecognized scene document format.');
  if (!Number.isInteger(input.version) || (input.version as number) < 1) throw new RangeError('Scene document version must be a positive integer.');
  if (!Array.isArray(input.entities)) throw new TypeError('Scene entities must be an array.');
  if (input.entities.length > limits.maxEntities) throw new RangeError('Scene contains too many entities.');
  if (input.name !== undefined && typeof input.name !== 'string') throw new TypeError('Scene name must be a string.');
  if (input.metadata !== undefined && !isPlainObject(input.metadata)) throw new TypeError('Scene metadata must be an object.');
  const parents = new Map<string, string | null>();
  for (const raw of input.entities) {
    if (!isPlainObject(raw) || typeof raw.id !== 'string' || raw.id.length === 0) throw new TypeError('Every scene entity must have a non-empty string ID.');
    if (parents.has(raw.id)) throw new TypeError('Scene entity IDs must be unique.');
    if (raw.name !== undefined && typeof raw.name !== 'string') throw new TypeError('Entity names must be strings.');
    if (raw.active !== undefined && typeof raw.active !== 'boolean') throw new TypeError('Entity active flags must be booleans.');
    if (raw.parent !== undefined && raw.parent !== null && typeof raw.parent !== 'string') throw new TypeError('Entity parent must be a string or null.');
    if (!isPlainObject(raw.components)) throw new TypeError('Entity components must be an object.');
    parents.set(raw.id, (raw.parent as string | null | undefined) ?? null);
    for (const [type, component] of Object.entries(raw.components)) {
      if (!type.trim() || !isPlainObject(component)) throw new TypeError('Component entries must be named objects.');
      if (!Number.isInteger(component.version) || (component.version as number) < 1 || !('data' in component)) {
        throw new TypeError('Components require a positive version and data value.');
      }
    }
  }
  for (const [id, parent] of parents) {
    if (parent !== null && !parents.has(parent)) throw new TypeError('Scene entity references a missing parent: ' + id);
    if (parent === id) throw new TypeError('An entity cannot be its own parent: ' + id);
    const visited = new Set<string>([id]);
    let cursor = parent;
    while (cursor !== null) {
      if (visited.has(cursor)) throw new TypeError('Scene hierarchy contains a parent cycle.');
      visited.add(cursor);
      cursor = parents.get(cursor) ?? null;
    }
  }
}
/** Creates a new empty scene document using the current format version. */
export function createScene(name?: string): SceneDocument {
  return { format: FORMAT, version: CURRENT_VERSION, ...(name === undefined ? {} : { name }), entities: [] };
}
/** JSON-only scene serializer with component schema validation and version migrations. */
export class SceneSerializer {
  private readonly schemas = new Map<string, ComponentSchema>();
  private readonly migrations = new Map<number, SceneMigration>();
  private readonly limits: Required<SceneLimits>;
  constructor(limits: SceneLimits = {}) {
    this.limits = { ...DEFAULT_LIMITS, ...limits };
    for (const [key, value] of Object.entries(this.limits)) {
      if (!Number.isSafeInteger(value) || value <= 0) throw new RangeError('Scene limits must be positive safe integers: ' + key);
    }
  }
  registerComponent<T extends JsonValue>(type: string, schema: ComponentSchema<T>): () => void {
    if (!type.trim()) throw new TypeError('Component type must not be empty.');
    if (!schema || !Number.isSafeInteger(schema.version) || schema.version < 1) throw new RangeError('Component version must be a positive integer.');
    if (schema.validate !== undefined && typeof schema.validate !== 'function') throw new TypeError('Component validate must be a function.');
    if (schema.migrate !== undefined && typeof schema.migrate !== 'function') throw new TypeError('Component migrate must be a function.');
    if (this.schemas.has(type)) throw new Error('Component schema already registered: ' + type);
    const registered = schema as ComponentSchema;
    this.schemas.set(type, registered);
    return () => { if (this.schemas.get(type) === registered) this.schemas.delete(type); };
  }
  /** Register a one-step scene-format upgrade from the supplied version. */
  registerMigration(fromVersion: number, migration: SceneMigration): () => void {
    if (!Number.isSafeInteger(fromVersion) || fromVersion < 1 || fromVersion >= CURRENT_VERSION) throw new RangeError('Migration source version must be older than the current scene version.');
    if (this.migrations.has(fromVersion)) throw new Error('Scene migration already registered for version ' + fromVersion);
    if (typeof migration !== 'function') throw new TypeError('Scene migration must be a function.');
    this.migrations.set(fromVersion, migration);
    return () => { if (this.migrations.get(fromVersion) === migration) this.migrations.delete(fromVersion); };
  }
  stringify(scene: SceneDocument): string {
    validateDocumentShape(scene, this.limits);
    if (scene.version !== CURRENT_VERSION) throw new RangeError('Only current-version scenes can be serialized.');
    const json = JSON.stringify(this.normalize(scene, false));
    if (new TextEncoder().encode(json).byteLength > this.limits.maxBytes) throw new RangeError('Serialized scene exceeds the maximum byte size.');
    return json;
  }
  parse(json: string): SceneDocument {
    if (typeof json !== 'string') throw new TypeError('Scene input must be a JSON string.');
    if (new TextEncoder().encode(json).byteLength > this.limits.maxBytes) throw new RangeError('Scene input exceeds the maximum byte size.');
    let parsed: unknown;
    try { parsed = JSON.parse(json) as unknown; } catch { throw new SyntaxError('Scene input is not valid JSON.'); }
    if (!isPlainObject(parsed)) throw new TypeError('Scene document must be an object.');
    let scene = parsed as unknown as SceneDocument;
    if (scene.format !== FORMAT) throw new TypeError('Unrecognized scene document format.');
    if (!Number.isInteger(scene.version) || scene.version < 1 || scene.version > CURRENT_VERSION) throw new RangeError('Unsupported scene document version: ' + String(scene.version));
    while (scene.version < CURRENT_VERSION) {
      const migrate = this.migrations.get(scene.version);
      if (!migrate) throw new Error('No scene migration registered from version ' + scene.version);
      const previousVersion = scene.version;
      scene = migrate(scene);
      if (!isPlainObject(scene) || scene.format !== FORMAT || !Number.isInteger(scene.version)) throw new TypeError('Scene migration returned an invalid document.');
      if (scene.version <= previousVersion || scene.version > CURRENT_VERSION) throw new RangeError('Scene migration must advance to a supported newer version.');
    }
    validateDocumentShape(scene, this.limits);
    return this.normalize(scene, true);
  }
  private normalize(scene: SceneDocument, migrateComponents: boolean): SceneDocument {
    const cloned = cloneJson(scene, this.limits.maxDepth) as unknown as SceneDocument;
    const entities = cloned.entities.map((entity) => {
      const components: Record<string, SceneComponentData> = Object.create(null) as Record<string, SceneComponentData>;
      for (const [type, stored] of Object.entries(entity.components)) {
        const schema = this.schemas.get(type);
        let data = stored.data;
        let version = stored.version;
        if (schema) {
          if (version > schema.version) throw new RangeError('Component ' + type + ' is newer than the registered schema.');
          if (version < schema.version) {
            if (!migrateComponents || !schema.migrate) throw new Error('Component ' + type + ' needs a migration from version ' + version);
            data = schema.migrate(data, version);
            version = schema.version;
          }
          if (schema.validate && !schema.validate(data)) throw new TypeError('Invalid data for component ' + type + '.');
        }
        components[type] = { version, data: cloneJson(data, this.limits.maxDepth) };
      }
      return { ...entity, components };
    });
    const result = { ...cloned, entities };
    validateDocumentShape(result, this.limits);
    return result;
  }
}
export interface ScenePersistenceOptions {
  readonly storage?: SceneStorage;
  readonly prefix?: string;
  readonly serializer?: SceneSerializer;
}
function resolveStorage(storage?: SceneStorage): SceneStorage | null {
  if (storage) return storage;
  try { return globalThis.localStorage ?? null; } catch { return null; }
}
/** Persist a scene under a key. Returns false if storage is unavailable or quota is exceeded. */
export function saveScene(key: string, scene: SceneDocument, options: ScenePersistenceOptions = {}): boolean {
  if (!key) throw new TypeError('Scene storage key must not be empty.');
  const serialized = (options.serializer ?? new SceneSerializer()).stringify(scene);
  const storage = resolveStorage(options.storage);
  if (!storage) return false;
  try {
    storage.setItem((options.prefix ?? 'better-three-js:scene:') + key, serialized);
    return true;
  } catch { return false; }
}
/** Load and validate a scene, returning null when missing or invalid. */
export function loadScene(key: string, options: ScenePersistenceOptions = {}): SceneDocument | null {
  if (!key) throw new TypeError('Scene storage key must not be empty.');
  const storage = resolveStorage(options.storage);
  if (!storage) return null;
  try {
    const raw = storage.getItem((options.prefix ?? 'better-three-js:scene:') + key);
    return raw === null ? null : (options.serializer ?? new SceneSerializer()).parse(raw);
  } catch { return null; }
}
/** Remove one persisted scene. */
export function removeScene(key: string, options: ScenePersistenceOptions = {}): void {
  if (!key) throw new TypeError('Scene storage key must not be empty.');
  const storage = resolveStorage(options.storage);
  try { storage?.removeItem((options.prefix ?? 'better-three-js:scene:') + key); } catch { /* storage may be unavailable */ }
}

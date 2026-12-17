export interface SaveOptions {
    storage?: Storage;
    prefix?: string;
}
/** Save a JSON-serializable value. Returns true on success. */
export declare function save(name: string, data: unknown, opts?: SaveOptions): boolean;
/** Load a saved value, or `fallback` when it is missing or broken. */
export declare function load<T>(name: string, fallback: T, opts?: SaveOptions): T;
export declare function remove(name: string, opts?: SaveOptions): void;
export declare function has(name: string, opts?: SaveOptions): boolean;

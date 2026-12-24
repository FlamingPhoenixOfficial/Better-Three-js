/** Optional, renderer-independent entity/component/system registry. */
export type Entity = number;
export interface ComponentType<T extends object> {
    readonly name: string;
    /** Compile-time type marker; no runtime storage is allocated for it. */
    readonly __componentType?: T;
}
export declare function defineComponent<T extends object>(name: string): ComponentType<T>;
export interface System {
    update(world: ECSWorld, dt: number): void;
}
export declare class ECSWorld {
    private nextEntity;
    private readonly alive;
    private readonly stores;
    private readonly systems;
    private nextSystemOrder;
    get entityCount(): number;
    get systemCount(): number;
    createEntity(): Entity;
    isAlive(entity: Entity): boolean;
    destroyEntity(entity: Entity): boolean;
    addComponent<T extends object>(entity: Entity, type: ComponentType<T>, value: T): T;
    getComponent<T extends object>(entity: Entity, type: ComponentType<T>): T | undefined;
    hasComponent<T extends object>(entity: Entity, type: ComponentType<T>): boolean;
    removeComponent<T extends object>(entity: Entity, type: ComponentType<T>): boolean;
    /** Return a snapshot of entities that have every requested component. */
    query(...types: ComponentType<object>[]): Entity[];
    /** Register a system. Lower priorities run first; equal priorities keep registration order. */
    addSystem(system: System, priority?: number): () => void;
    /** Systems added/removed during a tick take effect on the next tick. */
    update(dt: number): void;
    clear(): void;
    private assertAlive;
}

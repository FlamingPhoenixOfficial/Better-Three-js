/** Optional, renderer-independent entity/component/system registry. */

export type Entity = number;

export interface ComponentType<T extends object> {
  readonly name: string;
  /** Compile-time type marker; no runtime storage is allocated for it. */
  readonly __componentType?: T;
}

export function defineComponent<T extends object>(name: string): ComponentType<T> {
  if (!name.trim()) throw new TypeError('Component name must not be empty.');
  return Object.freeze({ name }) as ComponentType<T>;
}

export interface System {
  update(world: ECSWorld, dt: number): void;
}

export class ECSWorld {
  private nextEntity = 1;
  private readonly alive = new Set<Entity>();
  private readonly stores = new Map<ComponentType<object>, Map<Entity, object>>();
  private readonly systems: Array<{ system: System; priority: number; order: number }> = [];
  private nextSystemOrder = 0;

  get entityCount(): number { return this.alive.size; }
  get systemCount(): number { return this.systems.length; }

  createEntity(): Entity {
    if (!Number.isSafeInteger(this.nextEntity)) throw new RangeError('Entity ID space exhausted.');
    const entity = this.nextEntity++;
    this.alive.add(entity);
    return entity;
  }

  isAlive(entity: Entity): boolean { return this.alive.has(entity); }

  destroyEntity(entity: Entity): boolean {
    if (!this.alive.delete(entity)) return false;
    for (const store of this.stores.values()) store.delete(entity);
    return true;
  }

  addComponent<T extends object>(entity: Entity, type: ComponentType<T>, value: T): T {
    this.assertAlive(entity);
    if (value === null || typeof value !== 'object') throw new TypeError('Component value must be an object.');
    const key = type as ComponentType<object>;
    let store = this.stores.get(key);
    if (!store) {
      store = new Map();
      this.stores.set(key, store);
    }
    store.set(entity, value);
    return value;
  }

  getComponent<T extends object>(entity: Entity, type: ComponentType<T>): T | undefined {
    if (!this.alive.has(entity)) return undefined;
    return this.stores.get(type as ComponentType<object>)?.get(entity) as T | undefined;
  }

  hasComponent<T extends object>(entity: Entity, type: ComponentType<T>): boolean {
    return this.getComponent(entity, type) !== undefined;
  }

  removeComponent<T extends object>(entity: Entity, type: ComponentType<T>): boolean {
    if (!this.alive.has(entity)) return false;
    return this.stores.get(type as ComponentType<object>)?.delete(entity) ?? false;
  }

  /** Return a snapshot of entities that have every requested component. */
  query(...types: ComponentType<object>[]): Entity[] {
    if (types.length === 0) return [...this.alive];
    const stores = types.map((type) => this.stores.get(type));
    if (stores.some((store) => !store)) return [];
    stores.sort((a, b) => a!.size - b!.size);
    const smallest = stores[0]!;
    const result: Entity[] = [];
    for (const entity of smallest.keys()) {
      if (this.alive.has(entity) && stores.every((store) => store!.has(entity))) result.push(entity);
    }
    return result;
  }

  /** Register a system. Lower priorities run first; equal priorities keep registration order. */
  addSystem(system: System, priority = 0): () => void {
    if (!Number.isFinite(priority)) throw new RangeError('System priority must be finite.');
    const entry = { system, priority, order: this.nextSystemOrder++ };
    this.systems.push(entry);
    this.systems.sort((a, b) => a.priority - b.priority || a.order - b.order);
    return () => {
      const index = this.systems.indexOf(entry);
      if (index >= 0) this.systems.splice(index, 1);
    };
  }

  /** Systems added/removed during a tick take effect on the next tick. */
  update(dt: number): void {
    if (!Number.isFinite(dt) || dt < 0) throw new RangeError('ECS delta must be finite and non-negative.');
    for (const { system } of [...this.systems]) {
      if (this.systems.some((entry) => entry.system === system)) system.update(this, dt);
    }
  }

  clear(): void {
    this.alive.clear();
    for (const store of this.stores.values()) store.clear();
  }

  private assertAlive(entity: Entity): void {
    if (!this.alive.has(entity)) throw new Error(`Entity ${entity} is not alive in this world.`);
  }
}

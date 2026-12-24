import { ECSWorld, defineComponent } from 'better-three-js/ecs';
import { NavigationGrid } from 'better-three-js/pathfinding';
import { CollisionWorld3D } from 'better-three-js/collision';
import { createScene, SceneSerializer } from 'better-three-js/scene';
import { TweenManager, easing } from 'better-three-js/animation';
import { raycastAabb, raycastSphere } from 'better-three-js/spatial';

const byId = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing feature lab element: ${id}`);
  return el as T;
};

function initEcs(): void {
  const output = byId<HTMLElement>('ecs-output');
  const Position = defineComponent<{ x: number; y: number }>('Position');
  const Velocity = defineComponent<{ x: number; y: number }>('Velocity');
  const world = new ECSWorld();
  for (let i = 0; i < 128; i++) {
    const entity = world.createEntity();
    world.addComponent(entity, Position, { x: i % 16, y: Math.floor(i / 16) });
    world.addComponent(entity, Velocity, { x: (i % 3) + 1, y: (i % 2) + 1 });
  }
  let ticks = 0;
  const removeSystem = world.addSystem({
    update(w, dt) {
      for (const entity of w.query(Position, Velocity)) {
        const p = w.getComponent(entity, Position)!;
        const v = w.getComponent(entity, Velocity)!;
        p.x = (p.x + v.x * dt * 8) % 16;
        p.y = (p.y + v.y * dt * 4) % 10;
      }
      ticks++;
    },
  }, 10);
  const render = (): void => {
    const points = world.query(Position).slice(0, 24).map((entity) => {
      const p = world.getComponent(entity, Position)!;
      return `<i style="left:${(p.x / 16) * 100}%;top:${(p.y / 10) * 100}%"></i>`;
    }).join('');
    output.innerHTML = `<div class="lab-dots">${points}</div><p><strong>${world.entityCount}</strong> entities · <strong>${world.systemCount}</strong> system · <strong>${ticks}</strong> updates · query returned ${world.query(Position, Velocity).length} entities</p>`;
  };
  let last = performance.now();
  let frame = 0;
  const step = (now: number): void => {
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    world.update(dt);
    if (++frame % 4 === 0) render();
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  byId<HTMLButtonElement>('ecs-reset').addEventListener('click', () => {
    removeSystem();
    world.clear();
    output.textContent = 'World cleared. Refresh the page to recreate the simulation.';
  });
  render();
}

function initPathfinding(): void {
  const gridEl = byId<HTMLElement>('path-grid');
  const status = byId<HTMLElement>('path-status');
  const grid = new NavigationGrid(18, 10);
  const start = { x: 1, y: 1 };
  const goal = { x: 16, y: 8 };
  const walls = new Set<string>();
  let diagonal = false;
  let path: { x: number; y: number }[] | null = null;
  const key = (x: number, y: number): string => `${x},${y}`;
  const recalc = (): void => {
    path = grid.findPath(start.x, start.y, goal.x, goal.y, { diagonal });
    gridEl.innerHTML = '';
    for (let y = 0; y < grid.height; y++) for (let x = 0; x < grid.width; x++) {
      const cell = document.createElement('button');
      const onPath = path?.some((p) => p.x === x && p.y === y) ?? false;
      cell.className = 'path-cell' + (walls.has(key(x, y)) ? ' blocked' : '') +
        (onPath ? ' on-path' : '') + (x === start.x && y === start.y ? ' start' : '') +
        (x === goal.x && y === goal.y ? ' goal' : '');
      cell.type = 'button';
      cell.setAttribute('aria-label', `Cell ${x}, ${y}`);
      cell.title = `(${x}, ${y}) — click to toggle obstacle`;
      cell.addEventListener('click', () => {
        if ((x === start.x && y === start.y) || (x === goal.x && y === goal.y)) return;
        if (walls.has(key(x, y))) walls.delete(key(x, y)); else walls.add(key(x, y));
        grid.setBlocked(x, y, walls.has(key(x, y)));
        recalc();
      });
      gridEl.append(cell);
    }
    status.textContent = path ? `Path found · ${path.length} cells · ${diagonal ? '8-way' : '4-way'} movement. Click cells to add/remove obstacles.` : 'No route available — remove some obstacles.';
  };
  byId<HTMLButtonElement>('path-diagonal').addEventListener('click', (event) => {
    diagonal = !diagonal;
    (event.currentTarget as HTMLButtonElement).textContent = diagonal ? 'Diagonal: on' : 'Diagonal: off';
    recalc();
  });
  byId<HTMLButtonElement>('path-clear').addEventListener('click', () => {
    walls.clear();
    for (let y = 0; y < grid.height; y++) for (let x = 0; x < grid.width; x++) grid.setWalkable(x, y, true);
    recalc();
  });
  recalc();
}

function initCollision(): void {
  const world = new CollisionWorld3D();
  const a = world.add({ position: [-1.1, 0, 0], shape: { type: 'sphere', radius: 1 } });
  world.add({ position: [0.25, 0, 0], shape: { type: 'sphere', radius: 1 } });
  world.add({ position: [2.6, 0, 0], shape: { type: 'box', halfExtents: [0.8, 0.8, 0.8] } });
  const slider = byId<HTMLInputElement>('collision-slider');
  const output = byId<HTMLElement>('collision-output');
  const render = (): void => {
    world.setPosition(a, [Number(slider.value), 0, 0]);
    const contacts = world.detect();
    output.innerHTML = `<div class="collision-track"><span class="collision-ball" style="left:${12 + Number(slider.value) * 11}%"></span><span class="collision-ball fixed"></span><span class="collision-box"></span></div><p><strong>${contacts.length}</strong> contact pair(s) detected · ${world.size} colliders · O(n²) pair checks</p>` +
      contacts.map((c) => `<p class="mono">#${c.colliderA} ↔ #${c.colliderB} · penetration ${c.penetration.toFixed(3)} · normal [${c.normal.map((n) => n.toFixed(2)).join(', ')}]</p>`).join('');
  };
  slider.addEventListener('input', render);
  render();
}

function initScene(): void {
  const serializer = new SceneSerializer();
  const scene = createScene('Demo level');
  const mutable = scene as unknown as { entities: Array<{ id: string; name: string; active: boolean; parent?: string; components: Record<string, { version: number; data: unknown }> }> };
  mutable.entities.push(
    { id: 'player', name: 'Player', active: true, components: { Transform: { version: 1, data: { position: [0, 1, 0], rotation: [0, 0, 0] } }, Health: { version: 1, data: { current: 100, maximum: 100 } } } },
    { id: 'torch', name: 'Torch', active: true, components: { Transform: { version: 1, data: { position: [4, 0, -2] } }, Light: { version: 1, data: { color: '#ff9a4d', intensity: 2.5 } } } },
    { id: 'chest', name: 'Treasure Chest', active: false, parent: 'player', components: { Inventory: { version: 1, data: { items: ['key', 'coin', 'potion'] } } } },
  );
  const json = serializer.stringify(scene);
  const parsed = serializer.parse(json);
  byId<HTMLElement>('scene-json').textContent = JSON.stringify(parsed, null, 2);
  byId<HTMLElement>('scene-meta').textContent = `${parsed.entities.length} entities · ${new TextEncoder().encode(json).byteLength} bytes · format v${parsed.version} · round-trip valid`;
  byId<HTMLButtonElement>('scene-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(json);
      byId<HTMLElement>('scene-copy-status').textContent = 'JSON copied.';
    } catch {
      byId<HTMLElement>('scene-copy-status').textContent = 'Clipboard permission unavailable — select the JSON to copy.';
    }
  });
}

function initAnimation(): void {
  const target = { x: 0 };
  const manager = new TweenManager();
  const bar = byId<HTMLElement>('tween-bar');
  const value = byId<HTMLElement>('tween-value');
  const restart = (): void => {
    manager.clear();
    target.x = 0;
    manager.add(target, { x: 100 }, { duration: 2.2, easing: easing.outElastic, onComplete: () => {
      byId<HTMLElement>('tween-status').textContent = 'Complete · restart to replay';
    } });
    byId<HTMLElement>('tween-status').textContent = 'Animating · 2.2 second elastic ease';
  };
  byId<HTMLButtonElement>('tween-restart').addEventListener('click', restart);
  let last = performance.now();
  const step = (now: number): void => {
    manager.update(Math.max(0, Math.min(0.05, (now - last) / 1000)));
    last = now;
    bar.style.width = `${Math.max(0, Math.min(100, target.x))}%`;
    value.textContent = `${target.x.toFixed(1)}%`;
    requestAnimationFrame(step);
  };
  restart();
  requestAnimationFrame(step);
}

function initSpatial(): void {
  const origin: [number, number, number] = [-5, 0, 0];
  const direction: [number, number, number] = [1, 0, 0];
  const hit = raycastAabb(origin, direction, [-1, -1, -1], [1, 1, 1], 20);
  const sphereHit = raycastSphere(origin, direction, [3, 0, 0], 1, 20);
  byId<HTMLElement>('spatial-output').innerHTML =
    `<p><strong>AABB raycast:</strong> ${hit ? `hit at t=${hit.distance.toFixed(2)} · point [${hit.point.map((v) => v.toFixed(1)).join(', ')}]` : 'no hit'}</p>` +
    `<p><strong>Sphere raycast:</strong> ${sphereHit ? `hit at t=${sphereHit.distance.toFixed(2)} · point [${sphereHit.point.map((v) => v.toFixed(1)).join(', ')}]` : 'no hit'}</p>` +
    '<p class="mono">origin [-5, 0, 0] · direction [1, 0, 0] · ray distance limit 20</p>';
}

export function initFeatureLabs(): void {
  initEcs();
  initPathfinding();
  initCollision();
  initScene();
  initAnimation();
  initSpatial();
}

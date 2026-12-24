import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ECSWorld, defineComponent } from '../dist/ecs.js';
import { NavigationGrid } from '../dist/pathfinding.js';

const Position = defineComponent('Position');
const Velocity = defineComponent('Velocity');

test('ECS creates entities and stores typed components', () => {
  const world = new ECSWorld();
  const entity = world.createEntity();
  world.addComponent(entity, Position, { x: 1, y: 2 });
  assert.deepEqual(world.getComponent(entity, Position), { x: 1, y: 2 });
  assert.equal(world.hasComponent(entity, Position), true);
  assert.equal(world.entityCount, 1);
});

test('ECS query returns entities with every requested component', () => {
  const world = new ECSWorld();
  const a = world.createEntity(), b = world.createEntity(), c = world.createEntity();
  world.addComponent(a, Position, { x: 0, y: 0 });
  world.addComponent(a, Velocity, { x: 1, y: 0 });
  world.addComponent(b, Position, { x: 2, y: 0 });
  world.addComponent(c, Velocity, { x: 0, y: 1 });
  assert.deepEqual(world.query(Position, Velocity), [a]);
  assert.deepEqual(new Set(world.query(Position)), new Set([a, b]));
});

test('ECS removes components and destroys all entity data', () => {
  const world = new ECSWorld();
  const entity = world.createEntity();
  world.addComponent(entity, Position, { x: 4, y: 5 });
  assert.equal(world.removeComponent(entity, Position), true);
  assert.equal(world.hasComponent(entity, Position), false);
  world.addComponent(entity, Position, { x: 4, y: 5 });
  assert.equal(world.destroyEntity(entity), true);
  assert.equal(world.destroyEntity(entity), false);
  assert.equal(world.getComponent(entity, Position), undefined);
  assert.equal(world.entityCount, 0);
  assert.throws(() => world.addComponent(entity, Position, { x: 0, y: 0 }), /not alive/);
});

test('ECS systems run in stable priority order and can unregister', () => {
  const world = new ECSWorld();
  const calls = [];
  world.addSystem({ update: () => calls.push('late') }, 10);
  const remove = world.addSystem({ update: () => calls.push('first') }, -1);
  world.addSystem({ update: () => calls.push('middle') }, 0);
  world.update(1 / 60);
  assert.deepEqual(calls, ['first', 'middle', 'late']);
  remove();
  calls.length = 0;
  world.update(1 / 60);
  assert.deepEqual(calls, ['middle', 'late']);
});

test('ECS validates deltas and priorities', () => {
  const world = new ECSWorld();
  assert.throws(() => world.update(-1), RangeError);
  assert.throws(() => world.addSystem({ update() {} }, Infinity), RangeError);
  assert.throws(() => defineComponent(' '), TypeError);
});

test('A* finds shortest orthogonal path and includes endpoints', () => {
  const grid = new NavigationGrid(5, 5);
  const path = grid.findPath(0, 0, 4, 2);
  assert.equal(path.length, 7);
  assert.deepEqual(path[0], { x: 0, y: 0 });
  assert.deepEqual(path.at(-1), { x: 4, y: 2 });
});

test('A* routes around obstacles and reports unreachable goals', () => {
  const grid = new NavigationGrid(5, 3);
  for (let y = 0; y < 3; y++) grid.setBlocked(2, y);
  assert.equal(grid.findPath(0, 1, 4, 1), null);
  grid.setWalkable(2, 2, true);
  const path = grid.findPath(0, 1, 4, 1);
  assert.ok(path);
  assert.ok(path.some((point) => point.x === 2 && point.y === 2));
});

test('A* supports diagonal paths and prevents corner cutting', () => {
  const grid = new NavigationGrid(3, 3);
  assert.equal(grid.findPath(0, 0, 2, 2, { diagonal: true }).length, 3);
  grid.setBlocked(1, 0);
  grid.setBlocked(0, 1);
  assert.equal(grid.findPath(0, 0, 1, 1, { diagonal: true }), null);
  assert.ok(grid.findPath(0, 0, 1, 1, { diagonal: true, preventCornerCutting: false }));
});

test('A* handles same-cell, blocked endpoints and bounds', () => {
  const grid = new NavigationGrid(2, 2);
  assert.deepEqual(grid.findPath(1, 1, 1, 1), [{ x: 1, y: 1 }]);
  grid.setBlocked(1, 1);
  assert.equal(grid.findPath(0, 0, 1, 1), null);
  assert.throws(() => grid.setBlocked(2, 0), RangeError);
  assert.throws(() => new NavigationGrid(0, 1), RangeError);
});

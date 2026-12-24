import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScene, SceneSerializer, saveScene, loadScene, removeScene } from '../dist/scene.js';

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}
function sampleScene() {
  return {
    ...createScene('level-one'),
    metadata: { author: 'test', seed: 42 },
    entities: [
      { id: 'root', name: 'Root', active: true, components: {
        Transform: { version: 1, data: { position: [0, 1, 2], rotation: [0, 0, 0, 1] } },
      } },
      { id: 'child', name: 'Child', parent: 'root', components: {
        Health: { version: 1, data: { current: 80, max: 100 } },
      } },
    ],
  };
}

test('scene serializer round-trips hierarchy and component data', () => {
  const serializer = new SceneSerializer();
  const scene = sampleScene();
  const restored = serializer.parse(serializer.stringify(scene));
  assert.equal(restored.name, 'level-one');
  assert.equal(restored.entities[1].parent, 'root');
  assert.deepEqual(restored.entities[0].components.Transform.data.position, [0, 1, 2]);
  assert.deepEqual(restored.metadata.seed, 42);
});

test('component schemas validate data and upgrade older component versions', () => {
  const serializer = new SceneSerializer();
  serializer.registerComponent('Health', {
    version: 2,
    migrate: (data, fromVersion) => {
      assert.equal(fromVersion, 1);
      return { ...data, shield: 0 };
    },
    validate: (data) => typeof data === 'object' && data !== null && !Array.isArray(data)
      && typeof data.current === 'number'
      && typeof data.shield === 'number',
  });
  const restored = serializer.parse(JSON.stringify(sampleScene()));
  assert.deepEqual(restored.entities[1].components.Health, {
    version: 2, data: { current: 80, max: 100, shield: 0 },
  });
});

test('scene-format migrations upgrade older document versions', () => {
  const serializer = new SceneSerializer();
  serializer.registerMigration(1, (scene) => ({ ...scene, version: 2, metadata: { migrated: true } }));
  const legacy = { format: 'better-three-js-scene', version: 1, entities: [] };
  const restored = serializer.parse(JSON.stringify(legacy));
  assert.equal(restored.version, 2);
  assert.equal(restored.metadata.migrated, true);
  assert.throws(() => serializer.parse(JSON.stringify({ ...legacy, version: 3 })), /Unsupported/);
});

test('scene migrations must advance the document version', () => {\n  const serializer = new SceneSerializer();\n  serializer.registerMigration(1, (scene) => scene);\n  assert.throws(() => serializer.parse(JSON.stringify({ format: 'better-three-js-scene', version: 1, entities: [] })), /advance/);\n});\n\ntest('scene validation rejects duplicate IDs, missing parents and hierarchy cycles', () => {
  const serializer = new SceneSerializer();
  const base = sampleScene();
  assert.throws(() => serializer.stringify({ ...base, entities: [base.entities[0], base.entities[0]] }), /unique/);
  assert.throws(() => serializer.stringify({ ...base, entities: [{ ...base.entities[0], parent: 'missing' }] }), /missing parent/);
  assert.throws(() => serializer.stringify({ ...base, entities: [
    { ...base.entities[0], parent: 'child' }, base.entities[1],
  ] }), /cycle/);
});

test('scene data rejects cycles, non-finite values, unsafe keys and oversized payloads', () => {
  const serializer = new SceneSerializer({ maxBytes: 2048, maxDepth: 8 });
  const cyclic = {};
  cyclic.self = cyclic;
  const scene = sampleScene();
  assert.throws(() => serializer.stringify({ ...scene, metadata: cyclic }), /circular/);
  assert.throws(() => serializer.stringify({ ...scene, metadata: { bad: Infinity } }), /non-finite/);
  assert.throws(() => serializer.stringify({ ...scene, metadata: JSON.parse('{"__proto__":{"polluted":true}}') }), /reserved/);
  assert.throws(() => new SceneSerializer({ maxBytes: 10 }).stringify(sampleScene()), /byte size/);
});

test('registered component schemas reject invalid data and duplicate registration', () => {
  const serializer = new SceneSerializer();
  serializer.registerComponent('Health', {
    version: 1,
    validate: (data) => typeof data === 'object' && data !== null && !Array.isArray(data)
      && typeof data.current === 'number',
  });
  assert.throws(() => serializer.registerComponent('Health', { version: 1 }), /already registered/);
  const invalid = sampleScene();
  invalid.entities[1].components.Health.data = { current: 'bad' };
  assert.throws(() => serializer.stringify(invalid), /Invalid data/);
});

test('saveScene and loadScene round-trip through injected storage', () => {
  const storage = memoryStorage();
  const options = { storage, prefix: 'test:' };
  const scene = sampleScene();
  assert.equal(saveScene('slot-1', scene, options), true);
  assert.equal(loadScene('slot-1', options).name, 'level-one');
  removeScene('slot-1', options);
  assert.equal(loadScene('slot-1', options), null);
});

test('loadScene returns null for malformed stored data', () => {
  const storage = memoryStorage();
  storage.setItem('test:broken', '{');
  assert.equal(loadScene('broken', { storage, prefix: 'test:' }), null);
});

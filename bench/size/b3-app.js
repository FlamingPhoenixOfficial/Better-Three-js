// Small app used for the size comparison: a lit ground plane and a turning cube.
import { createGame, Cube, Plane } from 'better-three-js';

export async function start() {
  const canvas = document.createElement('canvas');
  document.body.appendChild(canvas);
  const game = await createGame({ canvas, background: 0x101820 });
  game.light({ direction: [0.5, 1, 0.4], ambient: 0x404a60, shadows: false });
  game.world.spawn(Plane, { at: [0, 0, 0], scale: [20, 1, 20], color: 0x2b3446 });
  const box = game.world.spawn(Cube, { at: [0, 1, 0], scale: 1.5, color: 0xff8a3d });
  game.onUpdate((dt) => game.world.turn(box, dt));
  game.cameras.thirdPerson([0, 1, 0], { distance: 6, height: 2 });
  game.start();
  return game;
}

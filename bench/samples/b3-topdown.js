// Top-down cube collector: the same game as the site demo, as one file.
import { createGame, Cube, Plane, Sphere } from 'better-three-js';
import { moveCircle, circlesOverlap } from 'better-three-js/physics';
import { createAudio } from 'better-three-js/audio';
import { load, save } from 'better-three-js/save';

const canvas = document.getElementById('view');
const hud = document.getElementById('hud');
const game = await createGame({ canvas, background: 0x0e1420 });
const w = game.world;
const audio = createAudio();
let audioUnlocked = false;

w.spawn(Plane, { at: [0, 0, 0], scale: [46, 1, 46], color: 0x223048 });
const boxes = [];
const walls = [[-7, -4, 2.4, 2.4], [6, 3, 2.6, 1.6], [0, 8, 3.4, 1.2], [-9, 7, 1.4, 3.2], [9, -7, 2.2, 2.2]];
for (const [x, z, halfW, halfD] of walls) {
  w.spawn(Cube, { at: [x, 1, z], scale: [halfW * 2, 2, halfD * 2], color: 0x5b6b8c });
  boxes.push({ x, z, halfW, halfD });
}

let px = 0, pz = 0, score = 0, best = load('topdown-best', 0);
const radius = 0.65;
const player = w.spawn(Sphere, { at: [px, 0.65, pz], scale: 1.3, color: 0x4cc9f0 });
const gems = [];
const showScore = () => { hud.textContent = `Score ${score} \u00b7 Best ${best}`; };

function addGem() {
  for (let tries = 0; tries < 30; tries++) {
    const x = (Math.random() - 0.5) * 32, z = (Math.random() - 0.5) * 32;
    if (Math.hypot(x - px, z - pz) < 5) continue;
    if (boxes.some((b) => Math.abs(x - b.x) < b.halfW + 1.2 && Math.abs(z - b.z) < b.halfD + 1.2)) continue;
    if (gems.some((g) => Math.hypot(x - g.x, z - g.z) < 3)) continue;
    gems.push({ id: w.spawn(Cube, { at: [x, 0.7, z], scale: 0.7, color: 0xffd166 }), x, z });
    return;
  }
}
for (let i = 0; i < 5; i++) addGem();
showScore();

game.onUpdate((dt) => {
  const move = game.input.move;
  if (!audioUnlocked && (move.x || move.y || game.input.pointer.pressed || game.input.gamepad.a)) {
    audioUnlocked = true;
    audio.resume();
  }
  const len = Math.hypot(move.x, move.y);
  if (len > 0.01) {
    const k = (Math.min(1, len) / len) * 8.5 * dt;
    // The camera sits at +Z and looks towards -Z, so forward (W) moves to -Z.
    const r = moveCircle(px, pz, move.x * k, -move.y * k, radius, boxes);
    px = Math.max(-21.5, Math.min(21.5, r.x));
    pz = Math.max(-21.5, Math.min(21.5, r.z));
  }
  w.set(player, { at: [px, 0.65, pz] });
  for (let i = gems.length - 1; i >= 0; i--) {
    const g = gems[i];
    w.turn(g.id, dt * 2.2);
    if (!circlesOverlap(px, pz, radius + 0.25, g.x, g.z, 0.5)) continue;
    w.destroy(g.id);
    gems.splice(i, 1);
    score++;
    audio.tone(520 + Math.min(score, 20) * 28, 0.12, 'triangle', 0.22, 880 + Math.min(score, 20) * 30);
    if (score > best) { best = score; save('topdown-best', best); }
    showScore();
    addGem();
  }
});

game.cameras.topDown(player, { height: 17, back: 9, yaw: 0 });
game.start();

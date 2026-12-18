// Top-down cube collector, built with three.js: the same game as the b3 sample.
import * as THREE from 'three';

const canvas = document.getElementById('view');
const hud = document.getElementById('hud');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0e1420);
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
scene.add(new THREE.AmbientLight(0x3a465c, 1));
const sun = new THREE.DirectionalLight(0xffffff, 1);
sun.position.set(0.5 * 50, 50, 0.4 * 50);
scene.add(sun);

function resize() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

// Ground.
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(46, 46),
  new THREE.MeshLambertMaterial({ color: 0x223048 }),
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

// Walls and collision boxes.
const boxes = [];
const wallGeo = new THREE.BoxGeometry(1, 1, 1);
const wallMat = new THREE.MeshLambertMaterial({ color: 0x5b6b8c });
const walls = [[-7, -4, 2.4, 2.4], [6, 3, 2.6, 1.6], [0, 8, 3.4, 1.2], [-9, 7, 1.4, 3.2], [9, -7, 2.2, 2.2]];
for (const [x, z, halfW, halfD] of walls) {
  const wall = new THREE.Mesh(wallGeo, wallMat);
  wall.position.set(x, 1, z);
  wall.scale.set(halfW * 2, 2, halfD * 2);
  scene.add(wall);
  boxes.push({ x, z, halfW, halfD });
}

// Player.
const radius = 0.65;
let px = 0;
let pz = 0;
const player = new THREE.Mesh(
  new THREE.SphereGeometry(radius, 24, 16),
  new THREE.MeshLambertMaterial({ color: 0x4cc9f0 }),
);
scene.add(player);

// Gems.
const gemGeo = new THREE.BoxGeometry(0.7, 0.7, 0.7);
const gemMat = new THREE.MeshLambertMaterial({ color: 0xffd166 });
const gems = [];
let score = 0;
let best = Number(localStorage.getItem('topdown-best') || 0);

function showScore() {
  hud.textContent = `Score ${score} \u00b7 Best ${best}`;
}

function addGem() {
  for (let tries = 0; tries < 30; tries++) {
    const x = (Math.random() - 0.5) * 32;
    const z = (Math.random() - 0.5) * 32;
    if (Math.hypot(x - px, z - pz) < 5) continue;
    if (boxes.some((b) => Math.abs(x - b.x) < b.halfW + 1.2 && Math.abs(z - b.z) < b.halfD + 1.2)) continue;
    if (gems.some((g) => Math.hypot(x - g.x, z - g.z) < 3)) continue;
    const mesh = new THREE.Mesh(gemGeo, gemMat);
    mesh.position.set(x, 0.7, z);
    scene.add(mesh);
    gems.push({ mesh, x, z });
    return;
  }
}
for (let i = 0; i < 5; i++) addGem();
showScore();

// Sound: one short tone, unlocked by the first key, tap or gamepad button.
let audioCtx = null;

function unlockAudio() {
  if (!audioCtx) audioCtx = new AudioContext();
  if (audioCtx.state === 'suspended') audioCtx.resume();
}

function tone(freq, dur, type, gain, slide) {
  unlockAudio();
  const osc = audioCtx.createOscillator();
  const amp = audioCtx.createGain();
  const now = audioCtx.currentTime;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.linearRampToValueAtTime(slide, now + dur);
  amp.gain.setValueAtTime(gain, now);
  amp.gain.exponentialRampToValueAtTime(0.001, now + dur);
  osc.connect(amp).connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + dur);
}

// Input: WASD and arrows, gamepad stick, and a touch joystick on the left half.
const keys = new Set();
const touch = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  unlockAudio();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointerdown', (e) => {
  unlockAudio();
  if (e.pointerType !== 'touch' || touch.id !== null || e.clientX > canvas.clientWidth / 2) return;
  touch.id = e.pointerId;
  touch.ox = touch.x = e.clientX;
  touch.oy = touch.y = e.clientY;
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== touch.id) return;
  touch.x = e.clientX;
  touch.y = e.clientY;
});
function endTouch(e) {
  if (e.pointerId === touch.id) touch.id = null;
}
canvas.addEventListener('pointerup', endTouch);
canvas.addEventListener('pointercancel', endTouch);

function readMove() {
  let mx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  let my = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  if (touch.id !== null) {
    mx += (touch.x - touch.ox) / 56;
    my += (touch.oy - touch.y) / 56;
  }
  const pad = navigator.getGamepads ? navigator.getGamepads()[0] : null;
  if (pad) {
    if (Math.hypot(pad.axes[0] || 0, pad.axes[1] || 0) > 0.15) {
      mx += pad.axes[0];
      my -= pad.axes[1];
    }
    if (pad.buttons[0] && pad.buttons[0].pressed) unlockAudio();
  }
  return { x: Math.max(-1, Math.min(1, mx)), y: Math.max(-1, Math.min(1, my)) };
}

// Circle vs box collision: push the player out of each wall it touches.
function moveCircle(x, z, dx, dz, r, list) {
  let nx = x + dx;
  let nz = z + dz;
  for (const b of list) {
    const cx = Math.max(b.x - b.halfW, Math.min(nx, b.x + b.halfW));
    const cz = Math.max(b.z - b.halfD, Math.min(nz, b.z + b.halfD));
    const ox = nx - cx;
    const oz = nz - cz;
    const d = Math.hypot(ox, oz);
    if (d >= r) continue;
    if (d > 1e-6) {
      nx = cx + (ox / d) * r;
      nz = cz + (oz / d) * r;
    } else {
      const left = nx - (b.x - b.halfW);
      const right = b.x + b.halfW - nx;
      const top = nz - (b.z - b.halfD);
      const bottom = b.z + b.halfD - nz;
      const m = Math.min(left, right, top, bottom);
      if (m === left) nx = b.x - b.halfW - r;
      else if (m === right) nx = b.x + b.halfW + r;
      else if (m === top) nz = b.z - b.halfD - r;
      else nz = b.z + b.halfD + r;
    }
  }
  return { x: nx, z: nz };
}

let last = performance.now();

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const move = readMove();
  const len = Math.hypot(move.x, move.y);
  if (len > 0.01) {
    const k = (Math.min(1, len) / len) * 8.5 * dt;
    const res = moveCircle(px, pz, move.x * k, -move.y * k, radius, boxes);
    px = Math.max(-21.5, Math.min(21.5, res.x));
    pz = Math.max(-21.5, Math.min(21.5, res.z));
  }
  player.position.set(px, radius, pz);
  for (let i = gems.length - 1; i >= 0; i--) {
    const g = gems[i];
    g.mesh.rotation.y += dt * 2.2;
    if (Math.hypot(px - g.x, pz - g.z) >= radius + 0.25 + 0.5) continue;
    scene.remove(g.mesh);
    gems.splice(i, 1);
    score++;
    tone(520 + Math.min(score, 20) * 28, 0.12, 'triangle', 0.22, 880 + Math.min(score, 20) * 30);
    if (score > best) {
      best = score;
      localStorage.setItem('topdown-best', String(best));
    }
    showScore();
    addGem();
  }
  camera.position.set(px, 17.65, pz + 9);
  camera.lookAt(px, 0.65, pz);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

resize();
requestAnimationFrame(frame);

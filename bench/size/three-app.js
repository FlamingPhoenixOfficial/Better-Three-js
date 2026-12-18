// Small app used for the size comparison: a lit ground plane and a turning cube.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Color,
  BoxGeometry, PlaneGeometry, MeshLambertMaterial, Mesh,
  AmbientLight, DirectionalLight,
} from 'three';

export function start() {
  const canvas = document.createElement('canvas');
  document.body.appendChild(canvas);
  const renderer = new WebGLRenderer({ canvas });
  renderer.setSize(800, 600);
  renderer.setClearColor(0x101820, 1);
  const scene = new Scene();
  scene.background = new Color(0x101820);
  const camera = new PerspectiveCamera(50, 800 / 600, 0.1, 200);
  camera.position.set(0, 3, 6);
  camera.lookAt(0, 1, 0);
  scene.add(new AmbientLight(0x404a60, 1));
  const sun = new DirectionalLight(0xffffff, 1);
  sun.position.set(0.5 * 20, 20, 0.4 * 20);
  scene.add(sun);
  const ground = new Mesh(new PlaneGeometry(20, 20), new MeshLambertMaterial({ color: 0x2b3446 }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const box = new Mesh(new BoxGeometry(1.5, 1.5, 1.5), new MeshLambertMaterial({ color: 0xff8a3d }));
  box.position.set(0, 1, 0);
  scene.add(box);
  let last = performance.now();
  const loop = (now) => {
    box.rotation.y += ((now - last) / 1000);
    last = now;
    renderer.render(scene, camera);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  return renderer;
}

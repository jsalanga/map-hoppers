import * as THREE from 'three';
import { toonGradient } from '../gfx/toon';

/**
 * Some WebGL stacks (seen in iOS Safari on the iOS Simulator) put every shadow-receiving surface
 * fully in shadow, which turns the whole candy-coloured map dull and brown. This renders a tiny
 * stand-in for a map tile (a toon slab that casts and receives, lit like the real sun) once with
 * shadows and once without. Nothing blocks the light, so both renders should match; if the shadowed
 * one comes out clearly darker, shadows are broken here and the caller should turn them off.
 */
export function shadowsLookBroken(renderer: THREE.WebGLRenderer): boolean {
  const size = 8;
  const target = new THREE.WebGLRenderTarget(size, size);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  camera.position.set(0, 30, 0);
  camera.lookAt(0, 0, 0);

  const sun = new THREE.DirectionalLight('#ffffff', 2.2);
  sun.position.set(-30, 80, 40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(256, 256);
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 10, far: 200 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0008;
  scene.add(sun, sun.target, new THREE.HemisphereLight('#fffaf0', '#7aa7c7', 1.6));

  const geom = new THREE.BoxGeometry(8, 0.6, 8);
  const mat = new THREE.MeshToonMaterial({ color: '#ff6b6b', gradientMap: toonGradient() });
  const slab = new THREE.Mesh(geom, mat);
  slab.castShadow = slab.receiveShadow = true;
  scene.add(slab);

  const prevEnabled = renderer.shadowMap.enabled;
  const prevTarget = renderer.getRenderTarget();
  const pixel = new Uint8Array(4);
  const brightness = (shadows: boolean) => {
    renderer.shadowMap.enabled = shadows;
    renderer.shadowMap.needsUpdate = true;
    mat.needsUpdate = true;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, size / 2, size / 2, 1, 1, pixel);
    return pixel[0] + pixel[1] + pixel[2];
  };

  let broken = false;
  try {
    const lit = brightness(false);
    const shadowed = brightness(true);
    broken = lit > 0 && shadowed < lit * 0.9;
  } catch {
    broken = false;
  } finally {
    renderer.setRenderTarget(prevTarget);
    renderer.shadowMap.enabled = prevEnabled;
    target.dispose();
    geom.dispose();
    mat.dispose();
    sun.shadow.map?.dispose();
  }
  return broken;
}

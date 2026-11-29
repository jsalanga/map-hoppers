import * as THREE from 'three';

let gradient: THREE.DataTexture | null = null;
/** 3-step soft toon ramp shared by every toon material. */
export function toonGradient() {
  if (gradient) return gradient;
  const data = new Uint8Array([120, 120, 120, 255, 200, 200, 200, 255, 255, 255, 255, 255]);
  gradient = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  gradient.minFilter = THREE.NearestFilter;
  gradient.magFilter = THREE.NearestFilter;
  gradient.generateMipmaps = false;
  gradient.needsUpdate = true;
  gradient.userData.shared = true;
  return gradient;
}

const cache = new Map<string, THREE.MeshToonMaterial>();
/** Shared toon material per colour (flagged so disposeTree leaves it alone). */
export function toon(color: THREE.ColorRepresentation, opts: { shared?: boolean; emissive?: THREE.ColorRepresentation } = {}) {
  const key = new THREE.Color(color).getHexString() + (opts.emissive ? '/' + new THREE.Color(opts.emissive).getHexString() : '');
  if (opts.shared !== false) {
    const hit = cache.get(key);
    if (hit) return hit;
  }
  const m = new THREE.MeshToonMaterial({ color, gradientMap: toonGradient() });
  if (opts.emissive) m.emissive = new THREE.Color(opts.emissive);
  if (opts.shared !== false) {
    m.userData.shared = true;
    cache.set(key, m);
  }
  return m;
}

const hullMat = new THREE.ShaderMaterial({
  uniforms: { thickness: { value: 0.06 }, color: { value: new THREE.Color('#2a2140') } },
  vertexShader: /* glsl */ `
    uniform float thickness;
    void main() {
      vec3 p = position + normalize(normal) * thickness;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    void main() { gl_FragColor = vec4(color, 1.0); }`,
  side: THREE.BackSide,
});
hullMat.userData.shared = true;

const hullMats = new Map<number, THREE.ShaderMaterial>();
function hullMaterial(thickness: number) {
  const k = Math.round(thickness * 1000);
  let m = hullMats.get(k);
  if (!m) {
    m = hullMat.clone();
    m.uniforms.thickness.value = thickness;
    m.userData.shared = true;
    hullMats.set(k, m);
  }
  return m;
}

/**
 * Inverted-hull outline: adds a back-face shell (pushed along normals) to every mesh in `root`.
 * Works well on smooth primitives (props, mascot, plane).
 */
export function addOutline(root: THREE.Object3D, thickness = 0.06) {
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !o.userData.noOutline && !o.userData.isHull) meshes.push(o as THREE.Mesh);
  });
  for (const m of meshes) {
    const hull = new THREE.Mesh(m.geometry, hullMaterial(thickness));
    hull.userData.isHull = true;
    hull.userData.keep = true; // geometry is shared with the source mesh
    hull.raycast = () => {};
    m.add(hull);
  }
  return root;
}

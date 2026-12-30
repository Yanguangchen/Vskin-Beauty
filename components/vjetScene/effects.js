// Everything that glows: the backdrop, the shot of serum and what it leaves
// in the dermis, the droplets and the rings around the handpiece.

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Points,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from "three";

/* ---- Backdrop ---- */

// Matches the CSS gradient on .story, plus a glow that follows the subject.
// Dithered, because dark gradients band badly.
export function createBackdrop() {
  const uniforms = {
    uSize: { value: new Vector2(1, 1) },
    uGlow: { value: new Vector2() },
    uRadius: { value: 400 },
    uTint: { value: new Vector3() },
  };
  const mesh = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }`,
      fragmentShader: `
        varying vec2 vUv;
        uniform vec2 uSize, uGlow;
        uniform float uRadius;
        uniform vec3 uTint;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main() {
          vec2 px = vUv * uSize;
          vec3 col = mix(vec3(0.153, 0.071, 0.227), vec3(0.106, 0.043, 0.165), vUv.y);
          float d = distance(px, uGlow) / uRadius;
          col += uTint * (0.34 * exp(-d * d * 1.5) + 0.1 * exp(-d * 1.1));
          col += (hash(px) - 0.5) / 160.0;
          gl_FragColor = vec4(col, 1.0);
        }`,
    })
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, uniforms };
}

/* ---- The shot of serum ---- */

const SHOT_VERTEX = `
  attribute vec4 aRand;
  uniform float uTime, uJet, uPlume, uSize;
  varying float vAlpha;
  varying float vHeat;

  void main() {
    // The first 55% of the points are the shot itself; the rest are serum that
    // has already settled in the dermis.
    float shot = step(aRand.w, 0.55);
    float life = fract(uTime * (0.55 + aRand.y * 0.35) + aRand.x);
    float down = min(1.0, life / 0.3);
    float open = smoothstep(0.24, 1.0, life);
    float angle = aRand.z * 6.2831853;
    float reach = pow(aRand.y, 0.6);

    vec3 jet = vec3(
      (aRand.z - 0.5) * 0.035 + cos(angle) * reach * open * 1.0,
      mix(0.02, -0.46, down) - open * (0.1 + 0.46 * abs(sin(angle * 0.5)) * reach),
      0.0
    );
    vec3 rest = vec3(
      cos(angle) * reach * mix(0.35, 1.5, uPlume),
      -0.66 + sin(angle) * reach * 0.36,
      0.02 * sin(uTime + angle)
    );
    rest.x += 0.04 * sin(uTime * 0.6 + aRand.x * 20.0);
    rest.y += 0.03 * cos(uTime * 0.5 + aRand.z * 20.0);

    vec4 view = modelViewMatrix * vec4(mix(rest, jet, shot), 1.0);
    gl_Position = projectionMatrix * view;
    float swell = mix(1.0, 1.7 - down * 0.7, shot);
    gl_PointSize = uSize * (0.5 + aRand.x) * swell / -view.z;

    float shotAlpha = step(aRand.y * 0.98, uJet) * smoothstep(1.0, 0.55, life) * uJet * 0.62;
    float restAlpha = uPlume * (0.45 + 0.4 * sin(uTime * 1.6 + aRand.x * 40.0)) * step(aRand.x, uPlume);
    vAlpha = mix(restAlpha, shotAlpha, shot);
    vHeat = shot * (1.0 - open);
  }`;

const SHOT_FRAGMENT = `
  varying float vAlpha;
  varying float vHeat;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0 || vAlpha < 0.004) discard;
    float glow = pow(1.0 - d, 1.8);
    vec3 col = mix(vec3(0.6, 0.24, 1.0), vec3(1.0, 0.9, 1.0), vHeat * 0.8 + glow * 0.25);
    gl_FragColor = vec4(col * glow * vAlpha, 1.0);
  }`;

export function createShot({ random, count }) {
  const root = new Group();
  const rand = new Float32Array(count * 4);
  for (let i = 0; i < rand.length; i++) rand[i] = random();
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute("aRand", new BufferAttribute(rand, 4));
  const uniforms = {
    uTime: { value: 0 },
    uJet: { value: 0 },
    uPlume: { value: 0 },
    uSize: { value: 100 },
  };
  // Drawn over the cut face without a depth test: it is happening inside it.
  const points = new Points(
    geometry,
    new ShaderMaterial({
      uniforms,
      vertexShader: SHOT_VERTEX,
      fragmentShader: SHOT_FRAGMENT,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
    })
  );
  points.frustumCulled = false;
  points.renderOrder = 5;
  root.add(points);

  // A soft bloom behind the particles.
  const haze = new Mesh(
    new PlaneGeometry(3.4, 1.15),
    new ShaderMaterial({
      uniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec2 vUv;
        uniform float uPlume, uJet;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          p.x /= mix(0.45, 1.0, uPlume);
          float a = pow(max(0.0, 1.0 - length(p)), 1.6);
          gl_FragColor = vec4(vec3(0.46, 0.16, 0.8) * a * (0.42 * uPlume + 0.12 * uJet), 1.0);
        }`,
    })
  );
  haze.position.y = -0.66;
  haze.renderOrder = 4;
  root.add(haze);

  // Pressure waves on the surface around the nozzle.
  const waves = new Mesh(
    new PlaneGeometry(1.7, 1.7),
    new ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec2 vUv;
        uniform float uTime, uJet;
        void main() {
          float r = length(vUv - 0.5) * 2.0;
          float ring = pow(0.5 + 0.5 * sin(r * 22.0 - uTime * 7.0), 6.0);
          float a = ring * smoothstep(1.0, 0.35, r) * smoothstep(0.18, 0.3, r) * uJet * 0.5;
          gl_FragColor = vec4(vec3(1.0, 0.8, 0.95) * a, 1.0);
        }`,
    })
  );
  waves.rotation.x = -Math.PI / 2;
  waves.position.set(0, 0.05, -0.28);
  root.add(waves);

  function update({ jet, plume }, time) {
    root.visible = jet > 0.002 || plume > 0.002;
    uniforms.uTime.value = time;
    uniforms.uJet.value = jet;
    uniforms.uPlume.value = plume;
    waves.visible = jet > 0.002;
  }
  return { root, update, uniforms };
}

/* ---- Droplets and rings ---- */

export function createHalo({ random, mobile }) {
  const root = new Group();
  const gold = new MeshStandardMaterial({ color: 0xf2c558, metalness: 1, roughness: 0.27 });
  // Three thin rings, slightly out of step, as in the VSkin logo.
  const rings = [
    { r: 2.32, x: 0.04, y: 0.05, tilt: 0.05 },
    { r: 2.26, x: -0.07, y: -0.03, tilt: -0.07 },
    { r: 2.38, x: 0.02, y: -0.07, tilt: 0.02 },
  ].map(({ r, x, y, tilt }) => {
    const ring = new Mesh(new TorusGeometry(r, 0.013, 10, 200), gold);
    ring.position.set(x, y, 0);
    ring.userData.tilt = tilt;
    root.add(ring);
    return ring;
  });

  const count = mobile ? 11 : 16;
  const droplets = new InstancedMesh(
    new SphereGeometry(1, 24, 16),
    new MeshPhysicalMaterial({
      color: 0xb57bea,
      emissive: 0x6a22b8,
      emissiveIntensity: 0.5,
      roughness: 0.08,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.6,
    }),
    count
  );
  droplets.frustumCulled = false;
  root.add(droplets);
  const seeds = Array.from({ length: count }, (_, i) => ({
    angle: (i / count) * Math.PI * 2 + random() * 0.4,
    radius: 1.25 + random() * 1.05,
    height: (random() - 0.5) * 2.7,
    size: 0.035 + Math.pow(random(), 2.2) * 0.12,
    speed: 0.1 + random() * 0.12,
    bob: random() * 6.28,
  }));

  const matrix = new Matrix4();
  const position = new Vector3();
  const scale = new Vector3();
  const rotation = new Quaternion();

  function update({ halo, orbit }, time) {
    rings.forEach((ring, i) => {
      ring.visible = halo > 0.002;
      // They open outwards from the handpiece and drift slowly.
      ring.scale.setScalar(Math.max(0.001, 0.72 + 0.28 * halo));
      ring.material.opacity = halo;
      ring.rotation.set(
        ring.userData.tilt + 0.05 * Math.sin(time * 0.4 + i),
        ring.userData.tilt * 1.4 + 0.05 * Math.cos(time * 0.33 + i * 2) + (1 - halo) * 1.2,
        time * 0.05 * (i - 1)
      );
    });
    gold.transparent = halo < 0.998;
    droplets.visible = orbit > 0.002;
    if (!droplets.visible) return;
    seeds.forEach((seed, i) => {
      const a = seed.angle + time * seed.speed;
      // Droplets are drawn in towards the vial as they leave.
      const r = seed.radius * (0.25 + 0.75 * orbit);
      position.set(
        Math.cos(a) * r,
        seed.height * (0.4 + 0.6 * orbit) + 0.09 * Math.sin(time * 0.7 + seed.bob),
        Math.sin(a) * r
      );
      scale.setScalar(seed.size * orbit);
      droplets.setMatrixAt(i, matrix.compose(position, rotation, scale));
    });
    droplets.instanceMatrix.needsUpdate = true;
  }
  return { root, update };
}

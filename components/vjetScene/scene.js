// WebGL renderer for the homepage V Jet story. components/vjetStory.js loads
// it on demand, so three.js never holds up the first paint.

import {
  BoxGeometry,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  Vector3,
  WebGLRenderer,
} from "three";
import { createBackdrop, createHalo, createShot } from "./effects";
import { createHandpiece } from "./handpiece";
import { createSkin, HALF_Z } from "./skin";
import { sampleTimeline } from "./timeline";

const FOV = 24;
const DISTANCE = 16;
// World units that span a chapter's slot when a pose has fit = 1.
const FRAME = 5;


// Seeded, so the scene looks the same on every visit.
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A dark studio with a few softboxes. It is only ever seen as reflections.
function studioEnvironment(renderer) {
  const studio = new Scene();
  studio.background = new Color(0x1b1026);
  const box = new BoxGeometry(1, 1, 1);
  const panel = (color, power, [w, h, d], [x, y, z]) => {
    const mesh = new Mesh(box, new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power) }));
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    studio.add(mesh);
  };
  panel(0xffffff, 9, [0.2, 9, 3.2], [-7, 2, 3]); // tall key strip, left
  panel(0xfff0dd, 5, [6, 0.2, 5], [0, 8, 2]); // overhead
  panel(0xb07bff, 6, [0.2, 8, 2.2], [7, 1, -1]); // violet edge, right
  panel(0xffffff, 3.2, [0.2, 5, 1], [6, 1, 5]); // thin fill, right
  panel(0xffcf7a, 2.4, [7, 0.2, 3], [0, -7, 3]); // warm bounce
  panel(0xd8c4ee, 1.25, [12, 7, 0.2], [0, 1, 9]); // soft front
  const pmrem = new PMREMGenerator(renderer);
  const texture = pmrem.fromScene(studio, 0.03).texture;
  pmrem.dispose();
  box.dispose();
  studio.traverse((o) => o.material && o.material.dispose());
  return texture;
}

/**
 * Returns null when WebGL is unavailable. `backdrop: false` leaves the
 * background transparent.
 */
export function createScene(canvas, { mobile = false, backdrop = true } = {}) {
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, alpha: !backdrop, antialias: true });
  } catch {
    return null;
  }
  let pixelRatio = Math.min(window.devicePixelRatio || 1, mobile ? 1.75 : 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const random = seeded(3501239);
  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 1, 60);
  scene.environment = studioEnvironment(renderer);
  scene.environmentIntensity = 0.85;

  scene.add(new HemisphereLight(0xf3e8ff, 0x3a1c4e, 0.75));
  const key = new DirectionalLight(0xfff3e4, 1.9);
  key.position.set(-4, 7.5, 6);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(mobile ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 5, bottom: -4, near: 1, far: 20 });
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.05;
  key.shadow.radius = 4;
  scene.add(key);
  const rim = new DirectionalLight(0xb98cff, 1.7);
  rim.position.set(5, 3, -5);
  scene.add(rim);

  const back = backdrop ? createBackdrop() : null;
  if (back) scene.add(back.mesh);
  const pen = createHandpiece();
  const skin = createSkin({ random, mobile });
  const shot = createShot({ random, count: mobile ? 700 : 1300 });
  const halo = createHalo({ random, mobile });
  shot.root.position.set(0, 0, HALF_Z + 0.03);
  // Part of the dermis, so it moves with it.
  skin.upper.add(shot.root);
  scene.add(pen.root, skin.root, halo.root);

  let width = 1;
  let height = 1;
  function resize() {
    width = canvas.clientWidth || 1;
    height = canvas.clientHeight || 1;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    if (back) back.uniforms.uSize.value.set(width, height);
  }
  resize();

  const pose = {};
  const target = new Vector3();
  const point = new Vector3();
  let slowFrames = 0;
  let countedFrames = 0;

  /**
   * Draws the story at `u`, centred on `slot` ({ x, y, size } in canvas px).
   * `time` drives idle motion, `sway` is the smoothed pointer, -1 to 1.
   */
  function render({ u, slot, time = 0, sway = { x: 0, y: 0 } }) {
    sampleTimeline(u, pose);
    const idle = pose.halo; // floats freely only while nothing else happens

    pen.root.position.set(pose.px, pose.py + 0.07 * idle * Math.sin(time * 0.9), pose.pz);
    pen.root.rotation.set(
      pose.rx + 0.03 * idle * Math.sin(time * 0.7),
      pose.ry + 0.16 * idle * Math.sin(time * 0.45),
      pose.rz + 0.025 * idle * Math.sin(time * 0.55 + 1)
    );
    pen.update(pose);
    pen.root.visible = pose.py < 6;

    skin.root.visible = pose.skin > 0.004;
    if (skin.root.visible) {
      const down = 1 - pose.skin;
      skin.root.position.y = -5.5 * down * down;
      skin.root.rotation.y = down * 0.9;
      skin.update(pose);
      shot.update(pose, time);
    }
    halo.root.position.copy(pen.root.position);
    halo.root.visible = pen.root.visible && (pose.halo > 0.002 || pose.orbit > 0.002);
    if (halo.root.visible) halo.update(pose, time);

    // The world origin always sits on the optical axis; the view is shifted to
    // the slot instead, so nothing distorts near the edge of the screen.
    const az = pose.az + sway.x * 0.09;
    const el = pose.el + sway.y * 0.05;
    target.set(pose.tx, pose.ty, pose.tz);
    camera.position.set(
      target.x + DISTANCE * Math.sin(az) * Math.cos(el),
      target.y + DISTANCE * Math.sin(el),
      target.z + DISTANCE * Math.cos(az) * Math.cos(el)
    );
    camera.lookAt(target);
    const unitsTall = 2 * Math.tan((FOV * Math.PI) / 360) * DISTANCE;
    const pxPerUnit = (slot.size * pose.fit) / FRAME;
    camera.zoom = (pxPerUnit * unitsTall) / height;
    camera.setViewOffset(width, height, width / 2 - slot.x, height / 2 - slot.y, width, height);

    // Points are sized in px, so they follow the zoom by hand.
    shot.uniforms.uSize.value = pxPerUnit * pixelRatio * DISTANCE * 0.075;
    if (back) {
      back.uniforms.uGlow.value.set(slot.x, height - slot.y);
      back.uniforms.uRadius.value = slot.size * 0.72;
      back.uniforms.uTint.value.set(pose.gr, pose.gg, pose.gb);
    }
    renderer.render(scene, camera);
    return pose;
  }

  /**
   * Where a label belongs on the canvas, in px, for the last frame drawn.
   * `set` is "parts" (of the handpiece) or "layers" (of the skin).
   */
  function locate(set, name, out) {
    (set === "parts" ? pen : skin).labelPosition(name, point);
    point.project(camera);
    out.x = ((point.x + 1) * width) / 2;
    out.y = ((1 - point.y) * height) / 2;
    return out;
  }

  // Build every shader and upload every mesh before the canvas is shown, so
  // no chapter stutters the first time it scrolls into view.
  async function prepare() {
    const slot = { x: width / 2, y: height / 2, size: Math.min(width, height) };
    render({ u: 4.6, slot });
    pen.root.visible = skin.root.visible = halo.root.visible = shot.root.visible = true;
    await renderer.compileAsync(scene, camera);
    renderer.render(scene, camera);
  }

  // Give up some sharpness if the device cannot keep pace.
  function pace(dt) {
    if (dt <= 0 || dt > 0.25) return;
    countedFrames++;
    if (dt > 0.026) slowFrames++;
    if (countedFrames < 80) return;
    if (slowFrames > 48 && pixelRatio > 1) {
      pixelRatio = Math.max(1, pixelRatio - 0.35);
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
    }
    countedFrames = 0;
    slowFrames = 0;
  }

  function dispose() {
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      for (const material of [].concat(o.material || [])) {
        for (const value of Object.values(material)) {
          if (value && value.isTexture) value.dispose();
        }
        material.dispose();
      }
      if (o.isInstancedMesh) o.dispose();
    });
    scene.environment.dispose();
    key.shadow.map?.dispose();
    renderer.dispose();
  }

  return { render, resize, prepare, locate, pace, dispose };
}

// The V Jet handpiece, modelled from lathed profiles. It stands on its nozzle:
// y = 0 is the tip, y = LENGTH the top of the cap. The parts are separate
// groups so the story can pull them apart along the axis.

import {
  BackSide,
  CanvasTexture,
  CylinderGeometry,
  CatmullRomCurve3,
  Group,
  LatheGeometry,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from "three";

export const LENGTH = 4.2;
const HALF = LENGTH / 2;
const UP = new Vector3(0, 1, 0);

// How far each part travels when the handpiece is taken apart.
const TRAVEL = { cap: 2.1, chamber: 1.72, body: 0, vial: -0.62, nozzle: -1.05 };

const BODY_BOTTOM = 1.72;
const BODY_TOP = 3.56;

// Outer radius of the body at height y: a slim waist, fuller in the hand.
const bodyRadius = (y) => {
  const t = (y - BODY_BOTTOM) / (BODY_TOP - BODY_BOTTOM);
  return 0.395 + 0.105 * Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.07));
};

const lathe = (points, segments = 80) =>
  new LatheGeometry(points.map(([r, y]) => new Vector2(r, y)), segments);

// A rounded shoulder from (r0, y0) to (r1, y1), as profile points.
function arc(r0, y0, r1, y1, steps = 8) {
  const points = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    points.push([r1 + (r0 - r1) * Math.cos(a), y0 + (y1 - y0) * Math.sin(a)]);
  }
  return points;
}

function makeMaterials() {
  return {
    shell: new MeshPhysicalMaterial({
      color: 0xf1ecf7,
      roughness: 0.3,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      sheen: 0.4,
      sheenColor: 0xc9a5ea,
      sheenRoughness: 0.5,
    }),
    inner: new MeshStandardMaterial({ color: 0x2a1440, roughness: 0.7, side: BackSide }),
    gold: new MeshStandardMaterial({ color: 0xf2c558, metalness: 1, roughness: 0.27 }),
    chrome: new MeshStandardMaterial({ color: 0xdcd8e6, metalness: 1, roughness: 0.16 }),
    purple: new MeshPhysicalMaterial({
      color: 0x652d90,
      roughness: 0.28,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
    }),
    button: new MeshPhysicalMaterial({
      color: 0x8a45bf,
      emissive: 0x7a2fc0,
      emissiveIntensity: 0.55,
      roughness: 0.22,
      clearcoat: 1,
    }),
    rubber: new MeshStandardMaterial({ color: 0x3a1f57, roughness: 0.62 }),
    glass: new MeshPhysicalMaterial({
      color: 0xf4ecff,
      transparent: true,
      opacity: 0.2,
      roughness: 0.03,
      clearcoat: 1,
      depthWrite: false,
      envMapIntensity: 2.2,
    }),
    serum: new MeshPhysicalMaterial({
      color: 0xa35be0,
      emissive: 0x7d2bd0,
      emissiveIntensity: 0.6,
      roughness: 0.15,
      clearcoat: 1,
    }),
  };
}

// The wordmark runs up the barrel on a sleeve that follows its curve.
function wordmark() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 768;
  const ctx = canvas.getContext("2d");
  ctx.translate(128, 384);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "600 116px Quicksand, 'Segoe UI', sans-serif";
  if ("letterSpacing" in ctx) ctx.letterSpacing = "22px";
  ctx.fillStyle = "#4b2170";
  ctx.fillText("VSKIN", 10, 0);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;

  const from = 1.98;
  const to = 2.98;
  const points = [];
  for (let i = 0; i <= 16; i++) {
    const y = from + ((to - from) * i) / 16;
    points.push(new Vector2(bodyRadius(y) + 0.004, y));
  }
  // Lathes start at +z, so this arc is centred on the front.
  const geometry = new LatheGeometry(points, 24, -0.36, 0.72);
  return new Mesh(
    geometry,
    new MeshStandardMaterial({ map, transparent: true, roughness: 0.4, depthWrite: false })
  );
}

export function createHandpiece() {
  const M = makeMaterials();
  const root = new Group();
  // Everything below is built from the tip up; the pivot is the middle.
  const axis = new Group();
  axis.position.y = -HALF;
  root.add(axis);

  const part = {};
  for (const name of Object.keys(TRAVEL)) {
    part[name] = new Group();
    axis.add(part[name]);
  }
  const add = (group, geometry, material, x = 0, y = 0, z = 0) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = material !== M.glass;
    group.add(mesh);
    return mesh;
  };
  const ring = (group, radius, y, tube, material) => {
    const mesh = add(group, new TorusGeometry(radius, tube, 14, 80), material, 0, y, 0);
    mesh.rotation.x = Math.PI / 2;
    return mesh;
  };

  // Cap: a dome with a gold seam and a purple crown.
  const capR = bodyRadius(BODY_TOP);
  add(part.cap, lathe([[0, 3.62], [capR - 0.03, 3.62], ...arc(capR, 3.64, 0.17, 4.12, 14), [0.17, 4.12]]), M.shell);
  add(part.cap, lathe([...arc(0.17, 4.11, 0, LENGTH, 8)]), M.purple);
  ring(part.cap, 0.17, 4.115, 0.014, M.gold);
  add(part.cap, new CylinderGeometry(capR - 0.012, capR - 0.012, 0.07, 80), M.gold, 0, 3.595, 0);

  // Gas chamber: a machined cylinder with cooling grooves and a return spring.
  const grooves = [[0, 2.44], [0.2, 2.44], [0.27, 2.5]];
  for (let y = 2.56; y < 3.2; y += 0.09) {
    grooves.push([0.3, y], [0.3, y + 0.05], [0.272, y + 0.06], [0.272, y + 0.08]);
  }
  grooves.push([0.3, 3.24], [0.3, 3.34], ...arc(0.3, 3.36, 0.1, 3.46, 6), [0.1, 3.52], [0, 3.52]);
  add(part.chamber, lathe(grooves), M.chrome);
  ring(part.chamber, 0.3, 3.29, 0.022, M.gold);
  ring(part.chamber, 0.285, 2.52, 0.02, M.gold);
  const coil = [];
  for (let i = 0; i <= 150; i++) {
    const a = (i / 150) * Math.PI * 2 * 6;
    coil.push(new Vector3(Math.cos(a) * 0.17, 1.92 + (i / 150) * 0.52, Math.sin(a) * 0.17));
  }
  add(part.chamber, new TubeGeometry(new CatmullRomCurve3(coil), 260, 0.019, 8), M.gold);
  add(part.chamber, new CylinderGeometry(0.05, 0.05, 0.56, 24), M.chrome, 0, 2.16, 0);
  add(part.chamber, new CylinderGeometry(0.2, 0.2, 0.05, 48), M.purple, 0, 1.89, 0);

  // Body: an open shell, so it reads as hollow once the chamber lifts out.
  const outer = [];
  for (let i = 0; i <= 40; i++) {
    const y = BODY_BOTTOM + ((BODY_TOP - BODY_BOTTOM) * i) / 40;
    outer.push([bodyRadius(y), y]);
  }
  const lip = 0.045;
  add(part.body, lathe([[bodyRadius(BODY_BOTTOM) - lip, BODY_BOTTOM], ...outer, [capR - lip, BODY_TOP]], 96), M.shell);
  add(
    part.body,
    lathe([[bodyRadius(BODY_BOTTOM) - lip, BODY_BOTTOM], [0.36, 2.6], [capR - lip, BODY_TOP]], 64),
    M.inner
  );
  ring(part.body, bodyRadius(1.78) + 0.002, 1.78, 0.022, M.gold);
  ring(part.body, bodyRadius(1.85) + 0.002, 1.85, 0.009, M.purple);
  part.body.add(wordmark());

  // Trigger, set into a gold bezel.
  const by = 3.22;
  const bz = bodyRadius(by);
  const bezel = add(part.body, new TorusGeometry(0.105, 0.017, 14, 48), M.gold, 0, by, bz - 0.004);
  bezel.scale.set(1, 1.45, 1);
  const button = add(part.body, new SphereGeometry(0.1, 32, 20), M.button, 0, by, bz - 0.006);
  button.scale.set(1, 1.45, 0.42);

  // Vial: glass between two collars, with the serum inside.
  const vialBottom = 0.92;
  const vialTop = 1.74;
  const serumHeight = vialTop - vialBottom - 0.12;
  const serum = add(part.vial, new CylinderGeometry(0.235, 0.235, serumHeight, 56), M.serum);
  const glass = add(part.vial, new CylinderGeometry(0.3, 0.3, vialTop - vialBottom, 64, 1, true), M.glass, 0, (vialTop + vialBottom) / 2, 0);
  glass.renderOrder = 3;
  ring(part.vial, 0.29, vialTop - 0.01, 0.026, M.chrome);
  ring(part.vial, 0.29, vialBottom + 0.02, 0.026, M.chrome);
  add(part.vial, new CylinderGeometry(0.28, 0.28, 0.04, 56), M.chrome, 0, vialBottom + 0.01, 0);

  // Nozzle: a tapered head that ends in a flat, soft ring. No needle.
  add(
    part.nozzle,
    lathe([[0.17, 0.12], [0.17, 0.2], [0.185, 0.3], [0.23, 0.42], [0.29, 0.56], [0.34, 0.69], [0.36, 0.74], [0.36, 0.88], [0.34, 0.9], [0, 0.9]]),
    M.shell
  );
  add(part.nozzle, new CylinderGeometry(0.368, 0.368, 0.07, 80), M.gold, 0, 0.81, 0);
  ring(part.nozzle, 0.186, 0.3, 0.013, M.gold);
  add(part.nozzle, lathe([[0.05, 0.02], [0.05, 0], [0.18, 0], ...arc(0.205, 0.03, 0.17, 0.15, 6)]), M.rubber);

  const labels = {
    chamber: { group: part.chamber, point: new Vector3(0.3, 2.98, 0) },
    serum: { group: part.vial, point: new Vector3(0.3, 1.34, 0) },
    nozzle: { group: part.nozzle, point: new Vector3(0.2, 0.2, 0) },
  };

  function update({ explode, level }) {
    for (const name of Object.keys(TRAVEL)) part[name].position.y = TRAVEL[name] * explode;
    const fill = Math.max(0.04, level);
    serum.scale.y = fill;
    serum.position.y = vialBottom + 0.05 + (serumHeight * fill) / 2;
  }

  /** World position of a labelled part, on the side facing the camera's right. */
  function labelPosition(name, out) {
    const { group, point } = labels[name];
    // Undo the spin about the long axis so the label stays on one side.
    out.copy(point).applyAxisAngle(UP, -root.rotation.y);
    return group.localToWorld(out);
  }

  return { root, update, labelPosition };
}

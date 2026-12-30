// A block of skin, cut away so its layers show: epidermis, dermis with
// collagen fibres, fat and muscle. The surface sits at y = 0 and the front
// face at z = HALF_Z. Illustrative, not anatomical.

import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Quaternion,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const HALF_X = 2.3;
export const HALF_Z = 1.4;

const FAT_TOP = -1.12;
const FAT_BOTTOM = -2.12;
const BASE = -2.62;
// Share of its height the fat layer gives up when it slims.
const SLIM = 0.36;

const { sin, cos, exp, abs, sign, pow, PI } = Math;

/* ---- Where one layer meets the next ---- */

// Fine creases in the surface; `renew` smooths them away.
const creases = (x, z) =>
  [-1.25, -0.52, 0.66, 1.38].reduce((sum, at, i) => {
    const d = x - at - 0.09 * sin(z * (1.7 + i * 0.4) + i * 2);
    return sum - 0.085 * exp((-d * d) / 0.004);
  }, 0);
const surface = (x, z) => 0.018 * sin(x * 2.1 + z * 1.6) + 0.012 * sin(x * 4.3 - z * 2.7);
const junction = (x, z) => -0.25 + 0.045 * sin(x * 7.4 + z * 1.8) + 0.02 * sin(x * 13.1 - z * 3);
const fatTop = (x, z) => FAT_TOP + 0.05 * sin(x * 2.2 + 1) + 0.03 * sin(z * 3 + x);
const fatBottom = (x, z) => FAT_BOTTOM + 0.035 * sin(x * 2.7 + z);
// How far a point rises when the skin is lifted: most in the middle of the
// surface, not at all where the dermis meets the fat.
const liftAt = (x, y) => 0.2 * exp((-x * x) / 1.9) * Math.max(0, Math.min(1, (y - FAT_TOP) / -FAT_TOP));

// Rounded-rectangle footprint of the block, sampled evenly along its edge:
// t runs once around it from 0 to 1.
const OUTLINE = (() => {
  const steps = 2400;
  const points = [];
  let length = 0;
  for (let i = 0; i <= steps; i++) {
    const c = cos((i / steps) * 2 * PI);
    const s = sin((i / steps) * 2 * PI);
    const x = sign(c) * pow(abs(c), 0.3) * HALF_X;
    const z = sign(s) * pow(abs(s), 0.3) * HALF_Z;
    if (i) length += Math.hypot(x - points[i - 1].x, z - points[i - 1].z);
    points.push({ x, z, at: length });
  }
  const even = [];
  let j = 0;
  for (let i = 0; i <= 960; i++) {
    const at = (i / 960) * length;
    while (j < points.length - 2 && points[j + 1].at < at) j++;
    const a = points[j];
    const b = points[j + 1];
    const f = b.at > a.at ? (at - a.at) / (b.at - a.at) : 0;
    even.push([(a.x + (b.x - a.x) * f) / HALF_X, (a.z + (b.z - a.z) * f) / HALF_Z]);
  }
  return even;
})();
const footprint = (t, inset = 0) => {
  const [x, z] = OUTLINE[Math.round(t * 960) % 960];
  return [x * (HALF_X - inset), z * (HALF_Z - inset)];
};

/**
 * One layer: a lid that follows `top` and a wall down to `bottom`. `morphs`
 * are functions of (x, y, z, wallDepth) that return how far a vertex moves up.
 */
function layerGeometry({ top, bottom, inset = 0, round = 0, morphs = [] }) {
  const around = 240;
  const rings = 52;
  const wallRows = 8;
  const positions = [];
  const uvs = [];
  const depths = [];
  const index = [];

  const edge = (r) => (round ? -round * pow(Math.max(0, (r - 0.93) / 0.07), 2.4) : 0);

  for (let j = 0; j <= rings; j++) {
    const r = pow(j / rings, 0.8);
    for (let i = 0; i <= around; i++) {
      const [fx, fz] = footprint(i / around, inset);
      const x = fx * r;
      const z = fz * r;
      positions.push(x, top(x, z) + edge(r), z);
      uvs.push(x / 2 + 0.5, z / 2 + 0.5);
      depths.push(0);
    }
  }
  const row = around + 1;
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < around; i++) {
      const a = j * row + i;
      index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  }
  const lidIndices = index.length;
  const wallStart = positions.length / 3;
  for (let j = 0; j <= wallRows; j++) {
    const t = j / wallRows;
    for (let i = 0; i <= around; i++) {
      const [x, z] = footprint(i / around, inset);
      const from = top(x, z) + edge(1);
      positions.push(x, from + (bottom(x, z) - from) * t, z);
      uvs.push((i / around) * 6, 1 - t);
      depths.push(t);
    }
  }
  for (let j = 0; j < wallRows; j++) {
    for (let i = 0; i < around; i++) {
      const a = wallStart + j * row + i;
      index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  geometry.addGroup(0, lidIndices, 0);
  geometry.addGroup(lidIndices, index.length - lidIndices, 1);

  if (morphs.length) {
    // Each target is computed on a moved copy, so its normals are right too.
    const base = geometry.attributes.position.array;
    const baseNormals = geometry.attributes.normal.array;
    geometry.morphAttributes.position = [];
    geometry.morphAttributes.normal = [];
    geometry.morphTargetsRelative = true;
    for (const morph of morphs) {
      const moved = base.slice();
      for (let i = 0; i < depths.length; i++) {
        moved[i * 3 + 1] += morph(base[i * 3], base[i * 3 + 1], base[i * 3 + 2], depths[i]);
      }
      const copy = new BufferGeometry();
      copy.setAttribute("position", new BufferAttribute(moved, 3));
      copy.setIndex(index);
      copy.computeVertexNormals();
      const normals = copy.attributes.normal.array;
      geometry.morphAttributes.position.push(new BufferAttribute(moved.map((v, i) => v - base[i]), 3));
      geometry.morphAttributes.normal.push(new BufferAttribute(normals.map((v, i) => v - baseNormals[i]), 3));
    }
  }
  return geometry;
}

/* ---- Textures, drawn once at start-up ---- */

function drawTexture(width, height, draw, { color = false } = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d"), width, height);
  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.anisotropy = 4;
  if (color) texture.colorSpace = SRGBColorSpace;
  return texture;
}

// Fine crossing lines, like skin seen close up.
const reliefTexture = (random) =>
  drawTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = "#a0a0a0";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 620; i++) {
      const x = random() * w;
      const y = random() * h;
      const a = (i % 2 ? 0.7 : -0.75) + (random() - 0.5) * 0.7;
      const l = 16 + random() * 46;
      ctx.strokeStyle = `rgba(40,40,40,${0.12 + random() * 0.22})`;
      ctx.lineWidth = 0.8 + random() * 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + cos(a) * l, y + sin(a) * l);
      ctx.stroke();
    }
  });

// Soft blotches (dermis) or long streaks (muscle) over a base colour.
const tissueTexture = (random, base, marks, { stretch = 1, count = 900 } = {}) =>
  drawTexture(
    512,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < count; i++) {
        const r = 2 + random() * 9;
        ctx.globalAlpha = 0.05 + random() * 0.13;
        ctx.fillStyle = marks[i % marks.length];
        ctx.beginPath();
        ctx.ellipse(random() * w, random() * h, r * stretch, r / Math.sqrt(stretch), 0, 0, PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
    { color: true }
  );

/* ---- Collagen ---- */

// Rounds off the ends of a tube, which three.js leaves open.
function taper(geometry, path) {
  const { tubularSegments, radialSegments } = geometry.parameters;
  const position = geometry.attributes.position;
  const centre = new Vector3();
  const vertex = new Vector3();
  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    const k = Math.sqrt(Math.min(1, Math.min(t, 1 - t) / 0.09));
    if (k === 1) continue;
    path.getPointAt(t, centre);
    for (let j = 0; j <= radialSegments; j++) {
      const n = i * (radialSegments + 1) + j;
      vertex.fromBufferAttribute(position, n).lerp(centre, 1 - k);
      position.setXYZ(n, vertex.x, vertex.y, vertex.z);
    }
  }
  return geometry;
}

// Fibres run along the front face, half sunk into the dermis. Three shapes:
// thin and slack, thick and slack, then thick and pulled taut.
function collagenGeometry(random, count) {
  const versions = [[], [], []];
  for (let n = 0; n < count; n++) {
    const y = -0.42 - ((n + 0.5) / count) * 0.6 + (random() - 0.5) * 0.05;
    const length = 1.1 + random() * 1.5;
    const mid = (random() - 0.5) * 2 * (HALF_X - 0.35 - length / 2);
    const phase = random() * 6.28;
    const waves = 2.2 + random() * 1.8;
    const slant = (random() - 0.5) * 0.22;
    const amp = 0.055 + random() * 0.035;
    const radius = 0.013 + random() * 0.007;
    const curve = (slack, lifted) => {
      const points = [];
      for (let i = 0; i <= 18; i++) {
        const t = i / 18;
        const x = mid + (t - 0.5) * length * (slack ? 1 : 1.07);
        let py = y + slant * (t - 0.5) * (slack ? 1 : 0.5);
        py += amp * (slack ? 1 : 0.14) * sin(phase + t * waves * 6.28);
        if (lifted) py += liftAt(x, py);
        points.push(new Vector3(x, py, HALF_Z + 0.012 + 0.012 * sin(phase * 3 + t * 9)));
      }
      return new CatmullRomCurve3(points);
    };
    const tube = (path, r) => taper(new TubeGeometry(path, 54, r, 7), path);
    versions[0].push(tube(curve(true, false), radius * 0.75));
    versions[1].push(tube(curve(true, false), radius * 1.75));
    versions[2].push(tube(curve(false, true), radius * 1.75));
  }
  const [thin, thick, taut] = versions.map((list) => {
    const merged = mergeGeometries(list);
    list.forEach((g) => g.dispose());
    return merged;
  });
  const relative = (to, from) => {
    const a = to.array;
    const b = from.array;
    return new BufferAttribute(a.map((v, i) => v - b[i]), 3);
  };
  // Morphs add up: `collagen` goes thin to thick, `lift` thick to taut.
  thin.morphTargetsRelative = true;
  thin.morphAttributes.position = [
    relative(thick.attributes.position, thin.attributes.position),
    relative(taut.attributes.position, thick.attributes.position),
  ];
  thin.morphAttributes.normal = [
    relative(thick.attributes.normal, thin.attributes.normal),
    relative(taut.attributes.normal, thick.attributes.normal),
  ];
  thick.dispose();
  taut.dispose();
  return thin;
}

/* ---- Fat ---- */

// Pack cells of mixed sizes around the visible edge of the fat layer.
function packCells(random, tries) {
  const cells = [];
  for (let n = 0; n < tries; n++) {
    // Largest first, so small ones fill the gaps.
    const r = 0.23 - 0.15 * Math.sqrt(n / tries) + random() * 0.02;
    const [x, z] = footprint(random(), r * 0.72);
    // The back is never seen.
    if (z < -HALF_Z * 0.55) continue;
    const y = FAT_BOTTOM + r * 0.7 + random() * (FAT_TOP - FAT_BOTTOM - r * 1.4);
    const clear = cells.every((c) => {
      const min = (c.r + r) * 0.8;
      return (c.x - x) ** 2 + (c.y - y) ** 2 + (c.z - z) ** 2 > min * min;
    });
    if (clear) cells.push({ x, y, z, r, shrink: 0.75 + random() * 0.5 });
  }
  return cells;
}

/* ---- The block ---- */

export function createSkin({ random, mobile }) {
  const root = new Group();
  // Everything above the fat settles together when the fat shrinks.
  const upper = new Group();
  root.add(upper);

  const relief = reliefTexture(random);
  const morphed = [];
  const addLayer = (parent, options, materials) => {
    const mesh = new Mesh(layerGeometry(options), materials);
    mesh.receiveShadow = true;
    parent.add(mesh);
    if (options.morphs) morphed.push(mesh);
    return mesh;
  };

  // Epidermis. Target 0 lifts, target 1 fills the creases.
  const lid = new MeshPhysicalMaterial({
    color: 0xf0bd9b,
    roughness: 0.52,
    bumpMap: relief,
    bumpScale: 0.9,
    sheen: 0.5,
    sheenColor: 0xffd9c2,
    sheenRoughness: 0.45,
    clearcoat: 0.18,
    clearcoatRoughness: 0.45,
    emissive: 0xffc27a,
    emissiveIntensity: 0,
  });
  const rim = new MeshStandardMaterial({ color: 0xf6cfb0, roughness: 0.6 });
  // A band of light that sweeps across the surface as it renews.
  const sweep = { value: 0 };
  lid.onBeforeCompile = (shader) => {
    shader.uniforms.uSweep = sweep;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vSkin;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSkin = position.xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vSkin;\nuniform float uSweep;")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float band = vSkin.x - vSkin.y * 0.35 - mix(-3.4, 3.4, uSweep);
        totalEmissiveRadiance += vec3(1.0, 0.72, 0.36) * exp(-band * band * 5.0) * 0.75 * step(0.001, uSweep) * step(uSweep, 0.999);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.07, 1.05, 1.06), smoothstep(0.3, -0.3, band) * step(0.001, uSweep));`
      );
  };
  addLayer(
    upper,
    {
      top: (x, z) => surface(x, z) + creases(x, z),
      bottom: junction,
      round: 0.07,
      morphs: [
        (x, y, z) => liftAt(x, y),
        (x, y, z, depth) => -creases(x, z) * (1 - depth),
      ],
    },
    [lid, rim]
  );

  // Dermis.
  const dermisWall = new MeshPhysicalMaterial({
    map: tissueTexture(random, "#e78f8b", ["#f7b9a8", "#cf6a74", "#f3a49c"]),
    roughness: 0.5,
    clearcoat: 0.35,
    clearcoatRoughness: 0.4,
  });
  addLayer(
    upper,
    { top: junction, bottom: fatTop, inset: 0.004, morphs: [(x, y) => liftAt(x, y)] },
    [dermisWall, dermisWall]
  );

  const collagen = new Mesh(
    collagenGeometry(random, mobile ? 16 : 24),
    new MeshPhysicalMaterial({
      color: 0xffe9dc,
      roughness: 0.32,
      clearcoat: 0.6,
      clearcoatRoughness: 0.25,
      emissive: 0xffb79a,
      emissiveIntensity: 0.08,
    })
  );
  collagen.morphTargetInfluences = [0, 0];
  upper.add(collagen);

  // Two vessels along the foot of the dermis.
  const vessel = (offset, color) => {
    const points = [];
    for (let i = 0; i <= 26; i++) {
      const x = (i / 13 - 1) * (HALF_X - 0.3);
      points.push(new Vector3(x, FAT_TOP + 0.09 + offset + 0.035 * sin(x * 3 + offset * 40), HALF_Z - 0.006));
    }
    const mesh = new Mesh(
      new TubeGeometry(new CatmullRomCurve3(points), 120, 0.024, 8),
      new MeshPhysicalMaterial({ color, roughness: 0.3, clearcoat: 0.8 })
    );
    upper.add(mesh);
  };
  vessel(0, 0xc02a44);
  vessel(0.075, 0x6050b8);

  // Fat: an amber bed with the cells pressed into its edge.
  const bed = addLayer(
    root,
    {
      top: (x, z) => fatTop(x, z) - FAT_BOTTOM + 0.02,
      bottom: (x, z) => fatBottom(x, z) - FAT_BOTTOM - 0.02,
      inset: 0.05,
    },
    [0, 0].map(() => new MeshStandardMaterial({ color: 0xb8692c, roughness: 0.8 }))
  );
  bed.position.y = FAT_BOTTOM;
  const cells = packCells(random, mobile ? 4000 : 6000);
  const fat = new InstancedMesh(
    new SphereGeometry(1, mobile ? 18 : 26, mobile ? 12 : 18),
    new MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.3,
      clearcoat: 0.7,
      clearcoatRoughness: 0.2,
      emissive: 0xb86a14,
      emissiveIntensity: 0.16,
    }),
    cells.length
  );
  fat.frustumCulled = false;
  const tone = new Color();
  cells.forEach((cell, i) => {
    tone.setHSL(0.108 + random() * 0.022, 0.92, 0.55 + random() * 0.09);
    fat.setColorAt(i, tone);
  });
  root.add(fat);

  // Muscle.
  const muscleWall = new MeshPhysicalMaterial({
    map: tissueTexture(random, "#a33a48", ["#c95a62", "#7d2233", "#d9777a"], { stretch: 9, count: 1100 }),
    roughness: 0.42,
    clearcoat: 0.4,
    clearcoatRoughness: 0.35,
  });
  addLayer(root, { top: fatBottom, bottom: () => BASE, inset: 0.012 }, [muscleWall, muscleWall]);

  const matrix = new Matrix4();
  const position = new Vector3();
  const rotation = new Quaternion();
  const scale = new Vector3();
  let lastSlim = -1;

  function placeCells(slim) {
    cells.forEach((cell, i) => {
      const k = 1 - 0.34 * slim * cell.shrink;
      position.set(cell.x, FAT_BOTTOM + (cell.y - FAT_BOTTOM) * (1 - SLIM * slim), cell.z);
      scale.set(cell.r * (1 - 0.2 * slim * cell.shrink), cell.r * k, cell.r * (1 - 0.2 * slim));
      fat.setMatrixAt(i, matrix.compose(position, rotation, scale));
    });
    fat.instanceMatrix.needsUpdate = true;
  }

  const settle = (slim) => -(FAT_TOP - FAT_BOTTOM) * SLIM * slim;

  function update({ collagen: grow, renew, lift, slim }) {
    morphed.forEach((mesh) => {
      mesh.morphTargetInfluences[0] = lift;
      if (mesh.morphTargetInfluences.length > 1) mesh.morphTargetInfluences[1] = renew;
    });
    sweep.value = renew;
    collagen.morphTargetInfluences[0] = grow;
    collagen.morphTargetInfluences[1] = lift;
    collagen.material.emissiveIntensity = 0.08 + 0.22 * grow;
    upper.position.y = settle(slim);
    bed.scale.y = 1 - SLIM * slim;
    if (Math.abs(slim - lastSlim) > 0.001) {
      lastSlim = slim;
      placeCells(slim);
    }
  }

  const heights = { epidermis: -0.11, dermis: -0.66, fat: (FAT_TOP + FAT_BOTTOM) / 2 };
  /** World position for a layer's label, on the left edge of the front face. */
  function labelPosition(name, out) {
    return root.localToWorld(out.set(-HALF_X + 0.1, heights[name], HALF_Z));
  }

  return { root, upper, update, labelPosition };
}

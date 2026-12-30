// Choreography for the homepage V Jet story. No DOM and no WebGL in here, so
// the scroll code and the renderer can share it.
//
// `u` is the position in the story. Chapter i is pinned on screen while u runs
// from 2i to 2i + 1; the scroll that carries the page to the next chapter
// covers 2i + 1 to 2i + 2. Each frame below lists only what changes: anything
// left out keeps its value from the frame before.

export const LAST_U = 8;

// The treatments chapter (u 6 to 7) steps through its list in equal parts.
export const TREATMENT_COUNT = 4;

export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/*
 * az, el       camera angle around the target, radians
 * tx, ty, tz   camera target
 * fit          size on screen; 1 = five world units across the chapter's slot
 * px, py, pz   centre of the handpiece
 * rx, ry, rz   its rotation
 * explode      0 assembled, 1 taken apart
 * level        serum left in the vial
 * halo         the three gold rings around the handpiece
 * orbit        serum droplets circling it
 * skin         0 below the stage, 1 in place
 * jet          the shot of serum
 * plume        serum that has settled in the dermis
 * collagen     fibres thicken
 * renew        surface creases smooth out, light passes over the skin
 * lift         fibres pull taut and the surface rises
 * slim         fat cells shrink
 * parts/layers opacity of the two sets of labels
 * gr, gg, gb   colour of the glow behind the stage
 */
const FRAMES = [
  // 0 – the handpiece, whole, inside the rings from the logo
  {
    u: 0,
    az: 0, el: 0.06, tx: 0, ty: 0, tz: 0, fit: 0.98,
    px: 0, py: 0, pz: 0, rx: 0.22, ry: -0.35, rz: -0.5,
    explode: 0, level: 1, halo: 1, orbit: 1,
    skin: 0, jet: 0, plume: 0, collagen: 0, renew: 0, lift: 0, slim: 0,
    parts: 0, layers: 0,
    gr: 0.62, gg: 0.3, gb: 0.86,
  },
  { u: 1, ry: 0.1, rz: -0.4 },

  // 1 – it comes apart to show what is inside
  { u: 2, rx: 0.1, ry: 0.35, rz: -0.14, halo: 0, orbit: 0.35, fit: 0.9, gr: 0.5, gg: 0.34, gb: 0.98 },
  { u: 2.6, explode: 1, ty: 0.5, tx: 0.08, fit: 0.68, ry: 0.65, orbit: 0, parts: 1 },
  { u: 3, ry: 0.85 },

  // 2 – back together, onto the skin, and one shot of serum. In each hand-over
  // the labels go first and the move is over before the next copy appears.
  { u: 3.12, parts: 0 },
  {
    u: 3.65,
    explode: 0, tx: 0, ty: 0.7, tz: 0, fit: 0.7, az: 0.42, el: 0.24,
    px: 0, py: 3.3, pz: 1.12, rx: 0, ry: 0.5, rz: 0,
    skin: 1, gr: 0.72, gg: 0.32, gb: 0.62,
  },
  { u: 4 },
  { u: 4.3, py: 2.1, layers: 1 },
  { u: 4.5, jet: 1, plume: 0.3, level: 0.8 },
  { u: 5, plume: 1, level: 0.3 },

  // 3 – in close, one treatment at a time
  { u: 5.12, jet: 0, layers: 0 },
  {
    u: 5.7,
    plume: 0.75, py: 6.2,
    az: 0.3, el: 0.2, tx: 0, ty: -0.72, tz: 0.9, fit: 1.06,
    gr: 0.84, gg: 0.34, gb: 0.6,
  },
  { u: 6 },
  { u: 6.18, collagen: 1 },
  { u: 6.25 },
  { u: 6.43, renew: 1, ty: -0.42, el: 0.36, gr: 0.92, gg: 0.46, gb: 0.62 },
  { u: 6.5 },
  { u: 6.68, lift: 1, ty: -0.5, el: 0.2, az: 0.18, gr: 0.72, gg: 0.32, gb: 0.86 },
  { u: 6.75 },
  { u: 6.93, slim: 1, ty: -1.15, az: 0.34, plume: 0.35, gr: 0.84, gg: 0.42, gb: 0.52 },
  { u: 7 },

  // 4 – the skin sinks away as the handpiece comes back down, whole
  {
    u: 7.42,
    py: 2.3, halo: 0.45, orbit: 0.45,
    skin: 0, plume: 0, az: 0, el: 0.06, tx: 0, ty: 0, tz: 0, fit: 0.94,
    pz: 0, rx: 0.16, ry: -0.5, rz: 0.42, level: 1,
    gr: 0.62, gg: 0.3, gb: 0.86,
  },
  { u: 7.9, py: 0, ry: 0.4, halo: 1, orbit: 1 },
  { u: 8 },
];

const KEYS = Object.keys(FRAMES[0]).filter((key) => key !== "u");

// Fill in the gaps so every frame carries every key.
const TIMELINE = FRAMES.reduce((frames, frame) => {
  frames.push({ ...frames[frames.length - 1], ...frame });
  return frames;
}, []);

/** Writes the pose at `u` into `out` and returns it. */
export function sampleTimeline(u, out = {}) {
  const v = clamp(u, 0, LAST_U);
  let i = 0;
  while (i < TIMELINE.length - 2 && v > TIMELINE[i + 1].u) i++;
  const a = TIMELINE[i];
  const b = TIMELINE[i + 1];
  const t = smoothstep(a.u, b.u, v);
  for (const key of KEYS) out[key] = lerp(a[key], b[key], t);
  return out;
}

/** The nearest finished pose, for visitors who asked for less motion. */
export function stillFrame(u) {
  if (u < 1.5) return 0;
  if (u < 3.5) return 3;
  if (u < 5.5) return 5;
  if (u < 7.5) {
    const step = Math.min(TREATMENT_COUNT - 1, Math.floor(clamp(u - 6) * TREATMENT_COUNT));
    return 6 + (step + 1) / TREATMENT_COUNT;
  }
  return LAST_U;
}

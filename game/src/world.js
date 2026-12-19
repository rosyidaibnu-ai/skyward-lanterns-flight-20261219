// Skyward Lanterns — the valley of Aurel: procedural terrain, river, towns,
// lantern rings and the home runway. Everything is a pure function of (x, z)
// so the world is endless, identical for every pilot, and cheap to sample.

export function hash2(x, z) {
  let h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

function smoothNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi);
  const c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x, z, octaves = 4) {
  let sum = 0, amp = 0.55, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * smoothNoise(x * freq, z * freq);
    norm += amp; amp *= 0.52; freq *= 2.13;
  }
  return sum / norm;
}

// The river Senn winds north through the valley; distance to its centreline
// carves the flood plain and paints the water.
export function riverX(z) {
  return Math.sin(z * 0.0016) * 420 + Math.sin(z * 0.00043 + 1.7) * 650;
}

export const RUNWAY = { x: 260, z: 0, heading: 0, length: 900, width: 46 };

export function terrainHeight(x, z) {
  const valley = Math.abs(x - riverX(z));
  const hills = fbm(x * 0.0011 + 7.3, z * 0.0011 - 2.1, 4);
  const ridge = Math.pow(fbm(x * 0.00042 - 3.0, z * 0.00042 + 5.0, 3), 2.2);
  let h = 14 + hills * 95 + ridge * 430;
  // Flatten toward the river so the valley floor reads as farmland.
  const flat = Math.min(1, Math.max(0, (valley - 130) / 620));
  h = 10 + (h - 10) * (0.12 + 0.88 * flat * flat);
  // Carve the river channel itself.
  const chan = Math.max(0, 1 - valley / 95);
  h -= chan * chan * 16;
  // Level a shelf for the home runway and its apron.
  const dx = Math.abs(x - RUNWAY.x), dz = Math.abs(z - RUNWAY.z);
  const shelf = Math.max(0, 1 - Math.max(dx / 190, dz / 620));
  if (shelf > 0) h = h * (1 - shelf * shelf) + 22 * shelf * shelf;
  return h;
}

export function terrainColor(x, z, h, slope) {
  const valley = Math.abs(x - riverX(z));
  if (valley < 62 && h < 9) return [46, 116, 150];            // river water
  if (valley < 70 && h < 11) return [190, 170, 122];         // sandy bank
  const field = hash2(Math.floor(x / 105), Math.floor(z / 105));
  if (h < 58 && slope < 0.55) {                              // patchwork fields
    const palette = [
      [104, 156, 74], [126, 170, 80], [150, 170, 86], [172, 160, 84],
      [92, 142, 78], [148, 164, 76], [160, 148, 82], [104, 152, 90],
    ];
    return palette[Math.floor(field * palette.length) % palette.length];
  }
  if (h < 150) return [86, 128, 70];                         // pasture / scrub
  if (h < 260) return [74, 108, 66];                         // pine slopes
  if (h < 380) return [118, 112, 104];                       // rock
  return [232, 236, 242];                                    // snow caps
}

// Three patrols: dawn rings over the river, a noon canyon run, dusk landing.
export const COURSES = [
  {
    id: 'dawn', name: 'Dawn Patrol', sub: 'Light every lantern ring over the Senn',
    sky: 'dawn', par: 150,
    rings: [
      [120, 150, 900], [-180, 190, 1750], [240, 230, 2650], [-60, 300, 3600],
      [380, 260, 4550], [-320, 340, 5550], [90, 280, 6550], [520, 380, 7600],
      [-140, 320, 8650], [300, 240, 9700],
    ],
  },
  {
    id: 'noon', name: 'Canyon Courier', sub: 'Thread the high rings, mind the ridges',
    sky: 'noon', par: 170,
    rings: [
      [-520, 330, 1000], [620, 420, 2100], [-760, 380, 3300], [180, 520, 4500],
      [880, 460, 5700], [-420, 560, 6900], [540, 400, 8100], [-880, 500, 9300],
      [120, 360, 10500], [700, 300, 11700],
    ],
  },
  {
    id: 'dusk', name: 'Dusk Homecoming', sub: 'Rings at last light, then land at Aurel Field',
    sky: 'dusk', par: 190, landAtEnd: true,
    rings: [
      [300, 210, 1100], [-260, 260, 2300], [460, 300, 3500], [-480, 240, 4700],
      [60, 360, 5900], [640, 280, 7100], [-180, 220, 8300], [380, 180, 9500],
    ],
  },
];

export function makeRings(course) {
  return course.rings.map(([x, y, z], i) => ({
    x, y, z, r: 52, id: i, lit: false, pulse: i * 0.7,
  }));
}

// Villages hug the river: a deterministic scatter of lit houses and pines
// that the renderer billboards. Generated per chunk, cached by the caller.
export function chunkProps(cx, cz) {
  const props = [];
  const size = 600;
  for (let i = 0; i < 26; i++) {
    const x = cx * size + hash2(cx * 31 + i, cz * 17) * size;
    const z = cz * size + hash2(cx * 13, cz * 29 + i) * size;
    const h = terrainHeight(x, z);
    if (h < 12 || h > 210) continue;
    const nearRiver = Math.abs(x - riverX(z)) < 520;
    const roll = hash2(i * 7 + cx, cz * 3 - i);
    if (nearRiver && roll < 0.34) props.push({ kind: 'house', x, z, h, s: 0.8 + roll, rot: roll * 6.28 });
    else if (roll < 0.92) props.push({ kind: 'pine', x, z, h, s: 0.7 + roll * 0.9, rot: roll * 6.28 });
    else props.push({ kind: 'lantern', x, z, h, s: 1, rot: 0 });
  }
  return props;
}

export function cloudField(seed = 4) {
  const clouds = [];
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: (hash2(i, seed) - 0.5) * 9000,
      y: 620 + hash2(i + 90, seed) * 380,
      z: hash2(i + 40, seed) * 14000 - 1500,
      s: 260 + hash2(i + 7, seed) * 520,
      drift: 2 + hash2(i + 3, seed) * 4,
    });
  }
  return clouds;
}

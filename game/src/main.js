// Skyward Lanterns — Dawn Patrol
// A complete little flight game: three patrols over the valley of Aurel,
// lantern rings to light, a river to follow home, and a runway to land on.
// Chase and cockpit cameras, lit instruments, HUD altitude / speed / heading,
// synthesised engine and wind, and a hand-projected 3D valley on Canvas 2D.

import { COURSES, RUNWAY, terrainHeight, terrainColor, riverX, makeRings, chunkProps, cloudField, hash2 } from './world.js';
import { FlightAudio } from './audio.js';

const W = 1280, H = 720;
const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const audio = new FlightAudio();
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

const SKIES = {
  dawn: { top: '#2c3e70', mid: '#7d6aa8', low: '#f2a56b', horizon: '#ffd9a0', sun: '#fff3c4', fog: [246, 190, 140], sunAlt: 0.16, sunAz: 0.55 },
  noon: { top: '#2f6fb8', mid: '#6fb3dd', low: '#cfe8ef', horizon: '#eef7ee', sun: '#ffffff', fog: [198, 226, 232], sunAlt: 0.72, sunAz: -0.4 },
  dusk: { top: '#1d2447', mid: '#5d4470', low: '#c65f4e', horizon: '#f7a56b', sun: '#ffd9a3', fog: [214, 140, 110], sunAlt: 0.07, sunAz: -0.85 },
};

const state = {
  mode: 'menu', courseIndex: 0, course: COURSES[0], rings: [],
  time: 0, runTime: 0, score: 0, combo: 0, bestCombo: 0, ringsLit: 0,
  message: '', messageT: 0, shake: 0, flash: 0, paused: false,
  camera: 'chase', muted: false, landing: null, grade: '',
  particles: [], trail: [], clouds: cloudField(4), propCache: new Map(),
  keys: new Set(), mouse: { down: false, x: 0, y: 0, dx: 0, dy: 0 },
  camHeading: 0, camPitch: 0, camRoll: 0, stallBeep: 0, finishedAt: 0,
};

const plane = {
  x: 260, y: 240, z: -500, heading: 0, pitch: 0.02, roll: 0,
  speed: 78, throttle: 0.72, vspeed: 0, gear: false, flaps: false,
  prevX: 0, prevY: 0, prevZ: 0, propAngle: 0, onGround: false,
};

function resetFlight(courseIndex, scenic = false) {
  state.courseIndex = courseIndex;
  state.course = COURSES[courseIndex];
  state.rings = makeRings(state.course);
  state.runTime = 0; state.score = 0; state.combo = 0; state.bestCombo = 0;
  state.ringsLit = 0; state.particles = []; state.trail = [];
  state.landing = null; state.grade = ''; state.paused = false;
  plane.x = RUNWAY.x; plane.y = scenic ? 300 : 235; plane.z = scenic ? 300 : -650;
  plane.heading = 0; plane.pitch = 0.015; plane.roll = 0;
  plane.speed = 82; plane.throttle = 0.74; plane.gear = false; plane.flaps = false;
  plane.onGround = false;
  state.camHeading = 0; state.camPitch = 0; state.camRoll = 0;
  say(state.course.name + ' — ' + state.course.sub, 4.2);
}

function say(text, seconds = 2.6) { state.message = text; state.messageT = seconds; }
function nextRing() { return state.rings.find(r => !r.lit) || null; }
function headingDeg() { return ((plane.heading * 180 / Math.PI) % 360 + 360) % 360; }
function altitudeFt() { return Math.max(0, Math.round((plane.y - 22) * 3.28)); }
function speedKt() { return Math.round(plane.speed * 1.94); }

function burst(x, y, z, color, n = 42, spread = 26) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, e = (Math.random() - 0.5) * 1.6;
    const v = 12 + Math.random() * spread;
    state.particles.push({
      x, y, z, vx: Math.cos(a) * Math.cos(e) * v, vy: Math.sin(e) * v + 7,
      vz: Math.sin(a) * Math.cos(e) * v, life: 1.4 + Math.random(), age: 0, color,
    });
  }
}

// ---------- input ----------
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  state.keys.add(k); audio.ensure();
  if (state.mode === 'menu') {
    if (k === '1' || k === '2' || k === '3') { resetFlight(Number(k) - 1); audio.click(); }
    if (k === 'enter' || k === ' ') startRun();
  } else if (state.mode === 'flying') {
    if (k === 'p' || k === 'escape') { state.paused = !state.paused; audio.click(); }
    if (k === 'c') { state.camera = state.camera === 'chase' ? 'cockpit' : 'chase'; say(state.camera === 'chase' ? 'Chase camera' : 'Cockpit camera', 1.4); }
    if (k === 'g') { plane.gear = !plane.gear; say(plane.gear ? 'Gear down — three greens' : 'Gear up', 1.4); audio.click(); }
    if (k === 'f') { plane.flaps = !plane.flaps; say(plane.flaps ? 'Flaps down' : 'Flaps up', 1.4); audio.click(); }
    if (k === 'm') { state.muted = !state.muted; audio.muted = state.muted; say(state.muted ? 'Sound off' : 'Sound on', 1.2); }
    if (k === 'r') { resetFlight(state.courseIndex); state.mode = 'flying'; }
  } else if (state.mode === 'done' || state.mode === 'crashed') {
    if (k === 'enter' || k === 'r') { resetFlight(state.courseIndex); state.mode = 'flying'; }
    if (k === 'escape') { state.mode = 'menu'; resetFlight(state.courseIndex, true); }
  }
});
addEventListener('keyup', (e) => state.keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointerdown', (e) => {
  audio.ensure();
  const r = canvas.getBoundingClientRect();
  state.mouse.down = true;
  state.mouse.x = (e.clientX - r.left) / r.width * W;
  state.mouse.y = (e.clientY - r.top) / r.height * H;
  if (state.mode === 'menu') {
    // Course cards live along the bottom of the title screen.
    const mx = state.mouse.x, my = state.mouse.y;
    if (my > 520 && my < 640) {
      const idx = Math.floor((mx - 190) / 310);
      if (idx >= 0 && idx < 3 && mx > 190 && mx < 1120) { resetFlight(idx); audio.click(); return; }
    }
    startRun();
  } else if (state.mode === 'done' || state.mode === 'crashed') {
    resetFlight(state.courseIndex); state.mode = 'flying';
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (!state.mouse.down) return;
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width * W;
  const y = (e.clientY - r.top) / r.height * H;
  state.mouse.dx += (x - state.mouse.x) * 0.004;
  state.mouse.dy += (y - state.mouse.y) * 0.003;
  state.mouse.x = x; state.mouse.y = y;
});
addEventListener('pointerup', () => { state.mouse.down = false; });

function startRun() {
  resetFlight(state.courseIndex);
  state.mode = 'flying';
  audio.ensure(); audio.click();
}

// ---------- flight model ----------
function stepFlight(dt, autopilot = false) {
  const keys = state.keys;
  plane.prevX = plane.x; plane.prevY = plane.y; plane.prevZ = plane.z;

  let pitchIn = 0, rollIn = 0;
  if (autopilot) {
    const target = nextRing();
    const want = target ? Math.atan2(target.x - plane.x, target.z - plane.z) : 0;
    let diff = want - plane.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    rollIn = Math.max(-1, Math.min(1, diff * 1.6));
    const wantY = target ? target.y : 300;
    pitchIn = Math.max(-1, Math.min(1, (wantY - plane.y) / 160));
    plane.throttle += (0.74 - plane.throttle) * dt;
  } else {
    if (keys.has('arrowup') || keys.has('w') && keys.has('shift')) pitchIn += 1;
    if (keys.has('arrowdown')) pitchIn -= 1;
    if (keys.has('arrowleft') || keys.has('a')) rollIn -= 1;
    if (keys.has('arrowright') || keys.has('d')) rollIn += 1;
    if (keys.has('w')) plane.throttle = Math.min(1, plane.throttle + dt * 0.55);
    if (keys.has('s')) plane.throttle = Math.max(0, plane.throttle - dt * 0.55);
    pitchIn += Math.max(-1, Math.min(1, -state.mouse.dy * 2.2));
    rollIn += Math.max(-1, Math.min(1, state.mouse.dx * 2.4));
    state.mouse.dx *= 0.72; state.mouse.dy *= 0.72;
  }

  const authority = Math.min(1, plane.speed / 55);
  plane.roll += ((rollIn * 1.05) - plane.roll) * Math.min(1, dt * 3.4);
  plane.pitch += ((pitchIn * 0.52) - plane.pitch) * Math.min(1, dt * 2.1);
  plane.pitch = Math.max(-0.62, Math.min(0.58, plane.pitch));

  const stalled = plane.speed < (plane.flaps ? 30 : 36);
  if (stalled && !plane.onGround) {
    plane.pitch -= dt * 0.55;
    state.stallBeep -= dt;
    if (state.mode === 'flying' && state.stallBeep <= 0) { audio.stallWarn(); state.stallBeep = 1.1; }
  }

  // Turn is bank-driven; speed trades against climb and drag.
  plane.heading += Math.sin(plane.roll) * 0.62 * authority * dt * (78 / Math.max(38, plane.speed));
  const thrust = plane.throttle * 62;
  const drag = 0.0038 * plane.speed * plane.speed + (plane.gear ? 7 : 0) + (plane.flaps ? 5 : 0);
  const gravity = Math.sin(plane.pitch) * 34;
  plane.speed += (thrust - drag - gravity) * dt;
  if (keys.has('b') && !autopilot) plane.speed -= 26 * dt;          // air brake
  plane.speed = Math.max(16, Math.min(168, plane.speed));

  const vx = Math.sin(plane.heading) * Math.cos(plane.pitch) * plane.speed;
  const vz = Math.cos(plane.heading) * Math.cos(plane.pitch) * plane.speed;
  plane.vspeed = Math.sin(plane.pitch) * plane.speed - (stalled ? 15 : 0);
  plane.x += vx * dt; plane.z += vz * dt; plane.y += plane.vspeed * dt;
  plane.propAngle += dt * (6 + plane.throttle * 46);

  // Wingtip lantern trail.
  if (state.mode === 'flying' && Math.random() < 0.75) {
    const rx = Math.cos(plane.heading), rz = -Math.sin(plane.heading);
    for (const s of [-1, 1]) {
      state.trail.push({
        x: plane.x + rx * 15 * s, y: plane.y - 1, z: plane.z + rz * 15 * s,
        age: 0, life: 1.15, color: s < 0 ? '#ff5d5d' : '#51e6a8',
      });
    }
  }
  checkRings();
  checkGround(dt);
  audio.setFlight(plane.throttle, plane.speed, state.mode === 'flying' || state.mode === 'menu');
}

function checkRings() {
  if (state.mode !== 'flying') return;
  for (const ring of state.rings) {
    if (ring.lit) continue;
    const crossed = (plane.prevZ - ring.z) * (plane.z - ring.z) <= 0 && plane.prevZ !== plane.z;
    let through = false;
    if (crossed) {
      const t = (ring.z - plane.prevZ) / (plane.z - plane.prevZ);
      const ix = plane.prevX + (plane.x - plane.prevX) * t;
      const iy = plane.prevY + (plane.y - plane.prevY) * t;
      through = Math.hypot(ix - ring.x, iy - ring.y) < ring.r;
    }
    const near = Math.hypot(plane.x - ring.x, plane.y - ring.y, plane.z - ring.z) < 34;
    if (through || near) {
      ring.lit = true; state.ringsLit++; state.combo++;
      state.bestCombo = Math.max(state.bestCombo, state.combo);
      const points = 1000 + (state.combo - 1) * 250;
      state.score += points; state.flash = 0.35;
      burst(ring.x, ring.y, ring.z, '#ffd166', 52, 34);
      audio.ringChime(state.combo);
      say('Lantern lit  +' + points + (state.combo > 1 ? '   combo ×' + state.combo : ''), 2.2);
      if (state.ringsLit === state.rings.length) {
        if (state.course.landAtEnd) say('All lanterns lit — bring her home to Aurel Field (G gear, F flaps)', 5);
        else finishRun();
      }
    } else if (crossed && Math.hypot(plane.x - ring.x, plane.y - ring.y) < ring.r * 2.1) {
      state.combo = 0; audio.nearMiss(); say('So close — circle back through the ring', 2);
    }
  }
}

function onRunway() {
  return Math.abs(plane.x - RUNWAY.x) < RUNWAY.width / 2 + 8 &&
    Math.abs(plane.z - RUNWAY.z) < RUNWAY.length / 2;
}

function checkGround(dt) {
  const ground = terrainHeight(plane.x, plane.z);
  const floor = onRunway() ? 24 : ground + 3;
  if (plane.y > floor) { plane.onGround = false; return; }
  plane.y = floor;
  if (state.mode !== 'flying') { plane.pitch = Math.max(plane.pitch, 0.02); plane.y = floor + 60; return; }
  const aligned = Math.abs(((headingDeg() + 180) % 360) - 180) < 22 || Math.abs(headingDeg() - 180) < 22;
  const gentle = plane.vspeed > -13 && plane.speed < 92;
  if (onRunway() && aligned && gentle && plane.gear) {
    plane.onGround = true; plane.pitch *= 0.8; plane.roll *= 0.7;
    plane.speed = Math.max(0, plane.speed - dt * 30);
    if (!state.landing) {
      const centre = 1 - Math.abs(plane.x - RUNWAY.x) / (RUNWAY.width / 2);
      const soft = Math.max(0, 1 + plane.vspeed / 13);
      const quality = Math.round((centre * 0.55 + soft * 0.45) * 100);
      state.landing = { quality };
      state.score += 800 + quality * 12;
      burst(plane.x, plane.y + 4, plane.z, '#ffe9b0', 30, 16);
      say('Touchdown at Aurel Field — landing quality ' + quality + '%', 4);
      audio.thud();
      if (state.ringsLit === state.rings.length) setTimeout(finishRun, 900);
    }
  } else if (plane.speed > 24 || plane.vspeed < -16) {
    crash(onRunway() && !plane.gear ? 'Belly landing — gear was still up (G)' :
      onRunway() ? 'Too fast or too steep for the strip' :
      ground < 10 ? 'Ditched in the river Senn' : 'Flew into the valley side');
  } else {
    plane.onGround = true; plane.speed = Math.max(0, plane.speed - dt * 22);
  }
}

function crash(reason) {
  if (state.mode !== 'flying') return;
  state.mode = 'crashed'; state.grade = reason; state.shake = 1;
  burst(plane.x, plane.y + 6, plane.z, '#ff9a5c', 70, 40);
  audio.thud(); audio.setFlight(0, 0, false);
}

function finishRun() {
  if (state.mode !== 'flying') return;
  state.mode = 'done'; state.finishedAt = state.runTime;
  const parBonus = Math.max(0, Math.round((state.course.par - state.runTime) * 18));
  state.score += parBonus;
  const ratio = state.score / (state.rings.length * 1250 + 1600);
  state.grade = ratio > 0.92 ? 'S — Lantern Keeper' : ratio > 0.78 ? 'A — Dawn Ace' :
    ratio > 0.62 ? 'B — Valley Pilot' : ratio > 0.45 ? 'C — Sunday Flyer' : 'D — Still Airborne';
  audio.fanfare();
}

// ---------- 3D projection ----------
function cameraBasis() {
  const h = state.camHeading, p = state.camPitch, r = state.camRoll;
  const fwd = [Math.sin(h) * Math.cos(p), Math.sin(p), Math.cos(h) * Math.cos(p)];
  let right = [Math.cos(h), 0, -Math.sin(h)];
  let up = [
    fwd[1] * right[2] - fwd[2] * right[1],
    fwd[2] * right[0] - fwd[0] * right[2],
    fwd[0] * right[1] - fwd[1] * right[0],
  ];
  const cr = Math.cos(r), sr = Math.sin(r);
  const right2 = right.map((v, i) => v * cr + up[i] * sr);
  const up2 = up.map((v, i) => v * cr - right[i] * sr);
  const back = state.camera === 'cockpit' ? 2 : 46;
  const lift = state.camera === 'cockpit' ? 4.5 : 15;
  const cam = [
    plane.x - fwd[0] * back + up2[0] * lift,
    plane.y - fwd[1] * back + up2[1] * lift,
    plane.z - fwd[2] * back + up2[2] * lift,
  ];
  return { cam, fwd, right: right2, up: up2, focal: 640 };
}

function project(basis, x, y, z) {
  const dx = x - basis.cam[0], dy = y - basis.cam[1], dz = z - basis.cam[2];
  const depth = dx * basis.fwd[0] + dy * basis.fwd[1] + dz * basis.fwd[2];
  if (depth < 4) return null;
  const sx = W / 2 + (dx * basis.right[0] + dy * basis.right[1] + dz * basis.right[2]) / depth * basis.focal;
  const sy = H / 2 - (dx * basis.up[0] + dy * basis.up[1] + dz * basis.up[2]) / depth * basis.focal;
  return { x: sx, y: sy, depth, scale: basis.focal / depth };
}

function fogged(rgb, depth, sky) {
  const t = Math.min(1, Math.max(0, (depth - 700) / 4200));
  const f = t * t * 0.88;
  return `rgb(${rgb.map((v, i) => Math.round(v + (sky.fog[i] - v) * f)).join(',')})`;
}

function drawSky(sky) {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.78);
  g.addColorStop(0, sky.top); g.addColorStop(0.42, sky.mid);
  g.addColorStop(0.72, sky.low); g.addColorStop(1, sky.horizon);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  // Sun, placed by azimuth relative to the camera heading.
  let rel = sky.sunAz - state.camHeading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  const sx = W / 2 + Math.tan(rel) * 640;
  const sy = H / 2 - Math.tan(sky.sunAlt - state.camPitch) * 640;
  if (sx > -260 && sx < W + 260 && sy > -260 && sy < H + 160) {
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 300);
    glow.addColorStop(0, 'rgba(255,244,200,0.95)');
    glow.addColorStop(0.16, 'rgba(255,205,130,0.55)');
    glow.addColorStop(1, 'rgba(255,180,110,0)');
    ctx.fillStyle = glow; ctx.fillRect(sx - 300, sy - 300, 600, 600);
    ctx.beginPath(); ctx.arc(sx, sy, 34, 0, Math.PI * 2);
    ctx.fillStyle = sky.sun; ctx.fill();
  }

  // Far ridge silhouette, scrolling with heading.
  ctx.beginPath(); ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 16) {
    const a = state.camHeading + (x - W / 2) / 640;
    const ridge = 54 + hash2(Math.floor(a * 14), 9) * 46 + Math.sin(a * 23) * 14;
    const y = H * 0.545 - ridge + state.camPitch * 300;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W, H); ctx.closePath();
  ctx.fillStyle = 'rgba(74,72,110,0.34)'; ctx.fill();
}

function drawTerrain(basis, sky) {
  // Ground base below the horizon, so the near field under the camera
  // never shows sky through the gaps at the mesh edges.
  const horizonY = H / 2 + Math.tan(state.camPitch) * 640 + 26;
  const base = ctx.createLinearGradient(0, horizonY, 0, H);
  base.addColorStop(0, fogged([104, 140, 82], 2600, sky));
  base.addColorStop(1, fogged([86, 122, 66], 240, sky));
  ctx.fillStyle = base;
  ctx.fillRect(0, Math.max(0, horizonY), W, H - Math.max(0, horizonY));
  // Perspective-spaced mesh in camera space: dense near, sparse far.
  const rows = [];
  let d = 12;
  while (d < 5200) { rows.push(d); d = d < 220 ? d + 22 : d < 1100 ? d + 80 : d * 1.24; }
  const cols = 33;
  const grid = [];
  const sinH = Math.sin(state.camHeading), cosH = Math.cos(state.camHeading);
  for (const dist of rows) {
    const row = [];
    for (let i = 0; i < cols; i++) {
      const lat = (i / (cols - 1) - 0.5) * dist * 2.5;
      const wx = plane.x + sinH * dist + cosH * lat;
      const wz = plane.z + cosH * dist - sinH * lat;
      const wy = terrainHeight(wx, wz);
      row.push({ wx, wy, wz, p: project(basis, wx, wy, wz) });
    }
    grid.push(row);
  }
  // Far rows first so nearer ground paints over them.
  for (let r = grid.length - 2; r >= 0; r--) {
    for (let c = 0; c < cols - 1; c++) {
      const a = grid[r][c], b = grid[r][c + 1], e = grid[r + 1][c + 1], f = grid[r + 1][c];
      if (!a.p || !b.p || !e.p || !f.p) continue;
      const mx = (a.wx + e.wx) / 2, mz = (a.wz + e.wz) / 2;
      const mh = (a.wy + b.wy + e.wy + f.wy) / 4;
      const slope = Math.abs(b.wy - a.wy) / 60 + Math.abs(f.wy - a.wy) / 60;
      let rgb = terrainColor(mx, mz, mh, slope);
      const shade = Math.max(0.72, Math.min(1.14, 1 + (b.wy - a.wy) / 260 + (a.wy - f.wy) / 420));
      rgb = rgb.map(v => Math.min(255, Math.round(v * shade)));
      ctx.beginPath();
      ctx.moveTo(a.p.x, a.p.y); ctx.lineTo(b.p.x, b.p.y);
      ctx.lineTo(e.p.x, e.p.y); ctx.lineTo(f.p.x, f.p.y);
      ctx.closePath();
      ctx.fillStyle = fogged(rgb, (a.p.depth + e.p.depth) / 2, sky);
      ctx.fill(); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1; ctx.stroke();
      // A whisper of river glint on the water cells.
      if (rgb[2] > rgb[0] + 40 && hash2(Math.floor(mx / 90), Math.floor(mz / 90)) > 0.55) {
        ctx.fillStyle = 'rgba(255,236,190,0.20)';
        ctx.fill();
      }
    }
  }
}

function poly(points, fill, stroke, width = 1) {
  const pts = points.filter(Boolean);
  if (pts.length < 2) return;
  ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
}

function drawRunway(basis, sky) {
  const { x, z, length, width } = RUNWAY;
  const corners = [
    [x - width / 2, 24, z - length / 2], [x + width / 2, 24, z - length / 2],
    [x + width / 2, 24, z + length / 2], [x - width / 2, 24, z + length / 2],
  ].map(p => project(basis, ...p));
  if (corners.some(p => !p)) return;
  poly(corners, fogged([64, 66, 74], corners[0].depth, sky));
  // Centreline dashes and threshold bars.
  for (let i = 0; i < 14; i++) {
    const zz = z - length / 2 + 40 + i * 62;
    const a = project(basis, x - 1.6, 24.4, zz), b = project(basis, x + 1.6, 24.4, zz);
    const c = project(basis, x + 1.6, 24.4, zz + 30), e = project(basis, x - 1.6, 24.4, zz + 30);
    if (a && b && c && e) poly([a, b, c, e], 'rgba(245,242,230,0.92)');
  }
  for (const end of [-1, 1]) {
    for (let i = -2; i <= 2; i++) {
      const zz = z + end * (length / 2 - 26);
      const a = project(basis, x + i * 8 - 2.4, 24.4, zz - 14);
      const b = project(basis, x + i * 8 + 2.4, 24.4, zz - 14);
      const c = project(basis, x + i * 8 + 2.4, 24.4, zz + 14);
      const e = project(basis, x + i * 8 - 2.4, 24.4, zz + 14);
      if (a && b && c && e) poly([a, b, c, e], 'rgba(245,242,230,0.95)');
    }
  }
  // Edge lights, hangars and the little tower with its beacon.
  for (let i = 0; i <= 12; i++) {
    const zz = z - length / 2 + i * (length / 12);
    for (const s of [-1, 1]) {
      const p = project(basis, x + s * (width / 2 + 5), 26, zz);
      if (!p) continue;
      const r = Math.max(1.4, p.scale * 1.5);
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 4);
      glow.addColorStop(0, 'rgba(255,220,150,0.95)'); glow.addColorStop(1, 'rgba(255,200,110,0)');
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(p.x, p.y, r * 4, 0, Math.PI * 2); ctx.fill();
    }
  }
  drawBuilding(basis, x + 95, 24, z - 180, 74, 30, 46, '#8a4f3d', '#5d3428');
  drawBuilding(basis, x + 105, 24, z - 60, 60, 26, 40, '#97714e', '#65452c');
  drawBuilding(basis, x + 88, 24, z + 150, 20, 58, 20, '#e8ddc8', '#7a4a38');
  const beacon = project(basis, x + 88, 86, z + 150);
  if (beacon && Math.sin(state.time * 2.4) > 0.2) {
    ctx.beginPath(); ctx.arc(beacon.x, beacon.y, Math.max(2, beacon.scale * 2.4), 0, Math.PI * 2);
    ctx.fillStyle = '#7dffb0'; ctx.fill();
  }
}

function drawBuilding(basis, x, groundY, z, w, h, depth, wall, roof) {
  const c = [
    [x - w / 2, groundY, z - depth / 2], [x + w / 2, groundY, z - depth / 2],
    [x + w / 2, groundY, z + depth / 2], [x - w / 2, groundY, z + depth / 2],
  ];
  const top = c.map(([px, , pz]) => [px, groundY + h, pz]);
  const faces = [
    [c[0], c[1], top[1], top[0]], [c[1], c[2], top[2], top[1]],
    [c[2], c[3], top[3], top[2]], [c[3], c[0], top[0], top[3]],
  ];
  const projected = faces.map(f => f.map(p => project(basis, ...p)));
  const order = projected.map((f, i) => [f[0] ? f[0].depth : 0, i]).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (projected[i].some(p => !p)) continue;
    poly(projected[i], i % 2 ? wall : shade(wall, 0.82));
  }
  const roofPts = top.map(p => project(basis, ...p));
  if (roofPts.every(Boolean)) poly(roofPts, roof);
  // Lit windows on the nearest face.
  const near = projected[order[order.length - 1][1]];
  if (near.every(Boolean) && near[0].scale > 0.12) {
    ctx.fillStyle = 'rgba(255,214,140,0.95)';
    for (let i = 0; i < 4; i++) {
      const wx = near[0].x + (near[1].x - near[0].x) * (0.18 + i * 0.21);
      const wy = near[0].y + (near[3].y - near[0].y) * 0.45;
      const s = Math.max(1.5, near[0].scale * 3.4);
      ctx.fillRect(wx - s / 2, wy - s / 2, s, s * 1.3);
    }
  }
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) * f), g = Math.min(255, ((n >> 8) & 255) * f), b = Math.min(255, (n & 255) * f);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

function drawProps(basis, sky) {
  const cx = Math.floor(plane.x / 600), cz = Math.floor(plane.z / 600);
  const items = [];
  for (let i = -3; i <= 3; i++) for (let j = -1; j <= 6; j++) {
    const key = (cx + i) + ',' + (cz + j);
    if (!state.propCache.has(key)) state.propCache.set(key, chunkProps(cx + i, cz + j));
    for (const prop of state.propCache.get(key)) {
      const p = project(basis, prop.x, prop.h, prop.z);
      if (p && p.depth < 3800 && p.x > -80 && p.x < W + 80) items.push({ prop, p });
    }
  }
  if (state.propCache.size > 220) state.propCache.clear();
  items.sort((a, b) => b.p.depth - a.p.depth);
  for (const { prop, p } of items) {
    const s = p.scale * prop.s;
    if (s < 0.05) continue;
    if (prop.kind === 'pine') {
      const hgt = 34 * s, wid = 13 * s;
      ctx.fillStyle = fogged([52, 84, 52], p.depth, sky);
      for (let t = 0; t < 3; t++) {
        const yy = p.y - hgt * (0.28 + t * 0.26), ww = wid * (1 - t * 0.24);
        ctx.beginPath();
        ctx.moveTo(p.x - ww, yy); ctx.lineTo(p.x + ww, yy); ctx.lineTo(p.x, yy - hgt * 0.42);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#5a4030'; ctx.fillRect(p.x - s, p.y - hgt * 0.3, s * 2, hgt * 0.3);
    } else if (prop.kind === 'house') {
      const w = 30 * s, h = 17 * s;
      ctx.fillStyle = fogged([232, 220, 198], p.depth, sky);
      ctx.fillRect(p.x - w / 2, p.y - h, w, h);
      ctx.beginPath();
      ctx.moveTo(p.x - w * 0.62, p.y - h); ctx.lineTo(p.x + w * 0.62, p.y - h); ctx.lineTo(p.x, p.y - h * 1.75);
      ctx.closePath(); ctx.fillStyle = fogged([150, 74, 54], p.depth, sky); ctx.fill();
      ctx.fillStyle = 'rgba(255,214,140,0.95)';
      ctx.fillRect(p.x - w * 0.28, p.y - h * 0.68, Math.max(1.4, w * 0.16), Math.max(1.4, h * 0.3));
      ctx.fillRect(p.x + w * 0.12, p.y - h * 0.68, Math.max(1.4, w * 0.16), Math.max(1.4, h * 0.3));
    } else {
      const h = 22 * s;
      ctx.strokeStyle = '#4a3a2c'; ctx.lineWidth = Math.max(1, s * 1.4);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - h); ctx.stroke();
      const r = Math.max(1.6, s * 3.2);
      const glow = ctx.createRadialGradient(p.x, p.y - h, 0, p.x, p.y - h, r * 4.5);
      glow.addColorStop(0, 'rgba(255,226,160,0.98)'); glow.addColorStop(1, 'rgba(255,190,100,0)');
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(p.x, p.y - h, r * 4.5, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawClouds(basis, sky) {
  for (const cloud of state.clouds) {
    const wx = cloud.x + Math.sin(state.time * 0.01 + cloud.z) * 40;
    const p = project(basis, wx, cloud.y, cloud.z + Math.floor(plane.z / 14000) * 14000);
    if (!p || p.depth > 9000) continue;
    const w = cloud.s * p.scale, h = w * 0.24;
    if (w < 8 || p.x < -w || p.x > W + w) continue;
    for (let i = 0; i < 5; i++) {
      const ox = (hash2(i, cloud.z | 0) - 0.5) * w * 0.9;
      const oy = (hash2(i + 9, cloud.z | 0) - 0.5) * h * 0.8;
      const r = w * (0.24 + hash2(i + 3, cloud.z | 0) * 0.2);
      const g = ctx.createRadialGradient(p.x + ox, p.y + oy - r * 0.3, 0, p.x + ox, p.y + oy, r);
      g.addColorStop(0, 'rgba(255,248,238,0.82)');
      g.addColorStop(0.65, 'rgba(255,226,205,0.42)');
      g.addColorStop(1, 'rgba(255,214,190,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(p.x + ox, p.y + oy, r, r * 0.42, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawRings(basis) {
  const next = nextRing();
  const sorted = [...state.rings].sort((a, b) =>
    Math.hypot(b.x - plane.x, b.z - plane.z) - Math.hypot(a.x - plane.x, a.z - plane.z));
  for (const ring of sorted) {
    const centre = project(basis, ring.x, ring.y, ring.z);
    if (!centre) continue;
    const isNext = ring === next;
    const pulse = 1 + Math.sin(state.time * 3 + ring.pulse) * 0.035;
    const points = [];
    for (let i = 0; i <= 40; i++) {
      const a = i / 40 * Math.PI * 2;
      points.push(project(basis, ring.x + Math.cos(a) * ring.r * pulse, ring.y + Math.sin(a) * ring.r * pulse, ring.z));
    }
    if (points.some(p => !p)) continue;
    const color = ring.lit ? '#51e6a8' : isNext ? '#ffd166' : 'rgba(120,220,225,0.75)';
    ctx.beginPath();
    points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(2, centre.scale * (isNext ? 5.2 : 3.4));
    ctx.shadowColor = color; ctx.shadowBlur = isNext ? 22 : 9;
    ctx.stroke(); ctx.shadowBlur = 0;
    // Lanterns strung around the hoop.
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2 + state.time * 0.12;
      const p = project(basis, ring.x + Math.cos(a) * ring.r * pulse, ring.y + Math.sin(a) * ring.r * pulse, ring.z);
      if (!p) continue;
      const r = Math.max(1.6, p.scale * 3.1);
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.6);
      glow.addColorStop(0, ring.lit ? 'rgba(160,255,205,0.98)' : 'rgba(255,230,170,0.98)');
      glow.addColorStop(1, 'rgba(255,190,100,0)');
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(p.x, p.y, r * 3.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff6dd'; ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.62, 0, Math.PI * 2); ctx.fill();
    }
    if (isNext && centre.depth < 5200) {
      ctx.font = '700 15px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(20,24,40,0.55)';
      const label = Math.round(centre.depth) + ' m';
      ctx.fillRect(centre.x - 34, centre.y - centre.scale * ring.r - 34, 68, 22);
      ctx.fillStyle = '#ffe9b0'; ctx.fillText(label, centre.x, centre.y - centre.scale * ring.r - 18);
    }
  }
}

function drawParticles(basis) {
  for (const t of state.trail) {
    const p = project(basis, t.x, t.y, t.z);
    if (!p) continue;
    ctx.globalAlpha = Math.max(0, 0.5 * (1 - t.age / t.life));
    ctx.fillStyle = t.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.2, p.scale * 1.7), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const pt of state.particles) {
    const p = project(basis, pt.x, pt.y, pt.z);
    if (!p) continue;
    ctx.globalAlpha = Math.max(0, 1 - pt.age / pt.life);
    ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.4, p.scale * 2.3), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ---------- the aeroplane: 'Lantern', a cream-and-crimson valley runabout ----------
function drawPlane() {
  const bank = -plane.roll * 0.82;
  const bob = Math.sin(state.time * 2.1) * 3;
  const cx = W / 2, cy = H * 0.665 + bob + plane.pitch * 46;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(bank);
  const wing = (side) => {
    const g = ctx.createLinearGradient(0, -16, 0, 34);
    g.addColorStop(0, '#fdf3da'); g.addColorStop(0.55, '#f3dcae'); g.addColorStop(1, '#c98d5a');
    ctx.beginPath();
    ctx.moveTo(side * 26, -12);
    ctx.quadraticCurveTo(side * 190, -30 - Math.abs(plane.roll) * 12, side * 318, 6);
    ctx.quadraticCurveTo(side * 330, 18, side * 306, 24);
    ctx.quadraticCurveTo(side * 170, 30, side * 30, 30);
    ctx.closePath(); ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(122,66,40,0.55)'; ctx.lineWidth = 2; ctx.stroke();
    // Crimson tip, roundel and aileron line.
    ctx.beginPath();
    ctx.moveTo(side * 252, -8); ctx.quadraticCurveTo(side * 312, 0, side * 318, 6);
    ctx.quadraticCurveTo(side * 326, 18, side * 306, 24);
    ctx.quadraticCurveTo(side * 278, 26, side * 250, 24);
    ctx.closePath(); ctx.fillStyle = '#b83a32'; ctx.fill();
    ctx.beginPath(); ctx.arc(side * 196, 6, 17, 0, Math.PI * 2); ctx.fillStyle = '#b83a32'; ctx.fill();
    ctx.beginPath(); ctx.arc(side * 196, 6, 11, 0, Math.PI * 2); ctx.fillStyle = '#fdf3da'; ctx.fill();
    ctx.beginPath(); ctx.arc(side * 196, 6, 5.5, 0, Math.PI * 2); ctx.fillStyle = '#e8a13a'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(side * 120, 24); ctx.quadraticCurveTo(side * 220, 24, side * 292, 20);
    ctx.strokeStyle = 'rgba(122,66,40,0.4)'; ctx.lineWidth = 1.6; ctx.stroke();
    // Navigation lantern at each tip.
    const tipX = side * 320, tipY = 12;
    const glow = ctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, 30);
    const col = side < 0 ? '255,93,93' : '81,230,168';
    glow.addColorStop(0, `rgba(${col},0.95)`); glow.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(tipX, tipY, 30, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(tipX, tipY, 3.4, 0, Math.PI * 2); ctx.fill();
  };
  wing(-1); wing(1);

  // Tailplane and fin, nearer the camera and lower in frame.
  ctx.beginPath();
  ctx.moveTo(-118, 96); ctx.quadraticCurveTo(0, 78, 118, 96);
  ctx.quadraticCurveTo(126, 108, 104, 112); ctx.quadraticCurveTo(0, 100, -104, 112);
  ctx.quadraticCurveTo(-126, 108, -118, 96); ctx.closePath();
  ctx.fillStyle = '#e9cf9f'; ctx.fill(); ctx.strokeStyle = 'rgba(122,66,40,0.5)'; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-7, 58); ctx.quadraticCurveTo(-4, 6, 4, -34);
  ctx.quadraticCurveTo(16, -42, 20, -30); ctx.quadraticCurveTo(16, 30, 13, 66);
  ctx.closePath(); ctx.fillStyle = '#b83a32'; ctx.fill();
  ctx.beginPath(); ctx.arc(6, 6, 9, 0, Math.PI * 2); ctx.fillStyle = '#fdf3da'; ctx.fill();
  ctx.font = '700 10px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = '#b83a32'; ctx.fillText('L', 6, 10);

  // Fuselage: a tapered spine running away from the camera to the cowling.
  const body = ctx.createLinearGradient(-46, 0, 46, 0);
  body.addColorStop(0, '#c98d5a'); body.addColorStop(0.28, '#fdf3da');
  body.addColorStop(0.55, '#fffaf0'); body.addColorStop(0.8, '#eed3a4'); body.addColorStop(1, '#b87c4e');
  ctx.beginPath();
  ctx.moveTo(-15, 104);
  ctx.quadraticCurveTo(-34, 58, -40, 6);
  ctx.quadraticCurveTo(-42, -46, -26, -84);
  ctx.quadraticCurveTo(-12, -108, 0, -108);
  ctx.quadraticCurveTo(12, -108, 26, -84);
  ctx.quadraticCurveTo(42, -46, 40, 6);
  ctx.quadraticCurveTo(34, 58, 15, 104);
  ctx.quadraticCurveTo(0, 114, -15, 104);
  ctx.closePath(); ctx.fillStyle = body; ctx.fill();
  ctx.strokeStyle = 'rgba(122,66,40,0.45)'; ctx.lineWidth = 2; ctx.stroke();
  // Crimson cheatline along the spine.
  ctx.beginPath(); ctx.moveTo(0, 100); ctx.quadraticCurveTo(-3, 20, 0, -66);
  ctx.strokeStyle = 'rgba(184,58,50,0.75)'; ctx.lineWidth = 7; ctx.stroke();

  // Canopy with a lit instrument coaming glimpsed through the glass.
  const glass = ctx.createLinearGradient(-24, -70, 24, -8);
  glass.addColorStop(0, '#bfe6f2'); glass.addColorStop(0.45, '#4d7fa8'); glass.addColorStop(1, '#22364f');
  ctx.beginPath();
  ctx.moveTo(-23, -6); ctx.quadraticCurveTo(-26, -52, -9, -72);
  ctx.quadraticCurveTo(0, -79, 9, -72); ctx.quadraticCurveTo(26, -52, 23, -6);
  ctx.quadraticCurveTo(0, 4, -23, -6); ctx.closePath();
  ctx.fillStyle = glass; ctx.fill();
  ctx.strokeStyle = '#7a4230'; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-15, -58); ctx.quadraticCurveTo(-6, -68, 4, -66);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 4; ctx.stroke();
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath(); ctx.arc(i * 11, -14, 4.4, 0, Math.PI * 2);
    ctx.fillStyle = i === 0 ? '#ffd166' : '#8fe3ff'; ctx.fill();
  }
  // Exhaust stubs and the blurred propeller disc ahead of the cowling.
  ctx.fillStyle = '#5a4636';
  ctx.fillRect(-44, -58, 9, 20); ctx.fillRect(35, -58, 9, 20);
  ctx.save(); ctx.translate(0, -104);
  ctx.beginPath(); ctx.ellipse(0, 0, 118, 30, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(40,34,30,0.10)'; ctx.fill();
  ctx.strokeStyle = 'rgba(40,34,30,0.28)'; ctx.lineWidth = 3; ctx.stroke();
  for (let i = 0; i < 2; i++) {
    const a = plane.propAngle + i * Math.PI;
    ctx.beginPath();
    ctx.ellipse(Math.cos(a) * 62, Math.sin(a) * 15, 58, 8, Math.atan2(Math.sin(a) * 15, Math.cos(a) * 62), 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(70,48,34,0.5)'; ctx.fill();
  }
  ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fillStyle = '#b83a32'; ctx.fill();
  ctx.restore();
  if (plane.gear) {
    ctx.strokeStyle = '#3c342c'; ctx.lineWidth = 6;
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(s * 30, 34); ctx.lineTo(s * 48, 78); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(s * 50, 88, 11, 16, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#26221f'; ctx.fill();
      ctx.beginPath(); ctx.arc(s * 50, 88, 5, 0, Math.PI * 2); ctx.fillStyle = '#cbb98f'; ctx.fill();
    }
  }
  ctx.restore();
}

function drawCockpit() {
  // Nose and cowling ahead, framed by the windscreen pillars.
  ctx.save();
  const nose = ctx.createLinearGradient(0, H * 0.52, 0, H);
  nose.addColorStop(0, '#fdf3da'); nose.addColorStop(1, '#b87c4e');
  ctx.beginPath();
  ctx.moveTo(W * 0.405, H); ctx.quadraticCurveTo(W * 0.445, H * 0.66, W * 0.487, H * 0.595);
  ctx.quadraticCurveTo(W * 0.5, H * 0.58, W * 0.513, H * 0.595);
  ctx.quadraticCurveTo(W * 0.555, H * 0.66, W * 0.595, H);
  ctx.closePath(); ctx.fillStyle = nose; ctx.fill();
  ctx.beginPath(); ctx.moveTo(W / 2, H * 0.595); ctx.lineTo(W / 2, H * 0.94);
  ctx.strokeStyle = 'rgba(184,58,50,0.8)'; ctx.lineWidth = 9; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(W / 2, H * 0.59, 132, 28, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(40,34,30,0.15)'; ctx.fill();
  ctx.strokeStyle = 'rgba(40,34,30,0.3)'; ctx.lineWidth = 3; ctx.stroke();
  // Wings low at the frame edges.
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s < 0 ? 0 : W, H * 0.86);
    ctx.lineTo(W / 2 + s * 150, H * 0.74);
    ctx.lineTo(W / 2 + s * 150, H * 0.82);
    ctx.lineTo(s < 0 ? 0 : W, H);
    ctx.closePath(); ctx.fillStyle = '#eed3a4'; ctx.fill();
    ctx.fillStyle = '#b83a32';
    ctx.fillRect(s < 0 ? 0 : W - 120, H * 0.845, 120, 14);
  }
  ctx.restore();
  drawPanel(W / 2, H - 6, 1.25);
}

// ---------- instruments & HUD ----------
function gauge(x, y, r, label, value, min, max, unit, ticks = 8) {
  ctx.beginPath(); ctx.arc(x, y, r + 5, 0, Math.PI * 2);
  ctx.fillStyle = '#2b2118'; ctx.fill();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  const face = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, 2, x, y, r);
  face.addColorStop(0, '#3d4a63'); face.addColorStop(1, '#141c2c');
  ctx.fillStyle = face; ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,140,0.65)'; ctx.lineWidth = 1.6; ctx.stroke();
  for (let i = 0; i <= ticks; i++) {
    const a = Math.PI * 0.75 + i / ticks * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8);
    ctx.lineTo(x + Math.cos(a) * r * 0.94, y + Math.sin(a) * r * 0.94);
    ctx.strokeStyle = '#ffe9b0'; ctx.lineWidth = i % 2 ? 1.2 : 2.2; ctx.stroke();
  }
  const frac = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const a = Math.PI * 0.75 + frac * Math.PI * 1.5;
  ctx.beginPath(); ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78);
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fillStyle = '#ffe9b0'; ctx.fill();
  ctx.font = '700 10px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = '#cfe3ff'; ctx.fillText(label, x, y + r * 0.52);
  ctx.font = '700 12px "Trebuchet MS", sans-serif'; ctx.fillStyle = '#fff6dd';
  ctx.fillText(unit, x, y + r * 0.8);
}

function attitudeBall(x, y, r) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(x, y); ctx.rotate(-plane.roll);
  const off = plane.pitch * r * 1.5;
  ctx.fillStyle = '#4d8fc4'; ctx.fillRect(-r * 1.6, -r * 1.6 + off, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a5f3a'; ctx.fillRect(-r * 1.6, off, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#fff6dd'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, off); ctx.lineTo(r * 1.6, off); ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,214,140,0.8)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.62, y); ctx.lineTo(x - r * 0.18, y); ctx.lineTo(x, y + r * 0.16);
  ctx.lineTo(x + r * 0.18, y); ctx.lineTo(x + r * 0.62, y); ctx.stroke();
  ctx.font = '700 9px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9b0'; ctx.fillText('ATTITUDE', x, y + r * 0.78);
}

function drawPanel(cx, baseY, scale = 1) {
  const w = 430 * scale, h = 118 * scale;
  const x = cx - w / 2, y = baseY - h;
  ctx.beginPath();
  ctx.moveTo(x, baseY); ctx.lineTo(x + 18 * scale, y + 22 * scale);
  ctx.quadraticCurveTo(cx, y - 16 * scale, x + w - 18 * scale, y + 22 * scale);
  ctx.lineTo(x + w, baseY); ctx.closePath();
  const wood = ctx.createLinearGradient(0, y, 0, baseY);
  wood.addColorStop(0, '#5d4030'); wood.addColorStop(1, '#33241b');
  ctx.fillStyle = wood; ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,140,0.5)'; ctx.lineWidth = 2; ctx.stroke();
  const gy = y + h * 0.52, r = 40 * scale;
  gauge(cx - 150 * scale, gy, r, 'AIRSPEED', speedKt(), 0, 320, speedKt() + ' kt');
  attitudeBall(cx, gy - 2 * scale, r + 3 * scale);
  gauge(cx + 150 * scale, gy, r, 'ALTITUDE', altitudeFt(), 0, 6000, altitudeFt() + ' ft');
  // Gear and flap lamps, lit amber when down.
  const lamp = (lx, label, on) => {
    ctx.beginPath(); ctx.arc(lx, y + h * 0.86, 6 * scale, 0, Math.PI * 2);
    ctx.fillStyle = on ? '#7dffb0' : '#4a4038'; ctx.fill();
    ctx.font = `700 ${10 * scale}px "Trebuchet MS", sans-serif`; ctx.textAlign = 'left';
    ctx.fillStyle = '#ffe9b0'; ctx.fillText(label, lx + 10 * scale, y + h * 0.86 + 4 * scale);
  };
  lamp(cx - 150 * scale, 'GEAR', plane.gear);
  lamp(cx - 52 * scale, 'FLAPS', plane.flaps);
  lamp(cx + 52 * scale, 'STALL', plane.speed < 36 && !plane.onGround);
}

function pill(x, y, w, label, value, accent = '#ffd166') {
  ctx.beginPath();
  ctx.roundRect(x, y, w, 52, 12);
  ctx.fillStyle = 'rgba(16,22,38,0.72)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,140,0.45)'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.font = '700 11px "Trebuchet MS", sans-serif'; ctx.textAlign = 'left';
  ctx.fillStyle = '#9fc3e8'; ctx.fillText(label, x + 14, y + 19);
  ctx.font = '800 22px "Trebuchet MS", sans-serif'; ctx.fillStyle = accent;
  ctx.fillText(value, x + 14, y + 44);
}

function drawCompass() {
  const w = 430, x = W / 2 - w / 2, y = 16;
  ctx.beginPath(); ctx.roundRect(x, y, w, 40, 12);
  ctx.fillStyle = 'rgba(16,22,38,0.72)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,140,0.45)'; ctx.lineWidth = 1.4; ctx.stroke();
  const hdg = headingDeg();
  ctx.save(); ctx.beginPath(); ctx.roundRect(x + 6, y + 4, w - 12, 32, 9); ctx.clip();
  ctx.font = '700 14px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -90; d <= 90; d += 15) {
    const deg = ((Math.round(hdg / 15) * 15 + d) % 360 + 360) % 360;
    const px = W / 2 + (deg - hdg > 180 ? deg - hdg - 360 : deg - hdg < -180 ? deg - hdg + 360 : deg - hdg) * 3.4;
    ctx.fillStyle = names[deg] ? '#ffd166' : '#cfe3ff';
    ctx.fillText(names[deg] || String(deg).padStart(3, '0'), px, y + 26);
    ctx.fillRect(px - 1, y + 30, 2, 6);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(W / 2 - 8, y + 40); ctx.lineTo(W / 2 + 8, y + 40); ctx.lineTo(W / 2, y + 50);
  ctx.closePath(); ctx.fillStyle = '#ffd166'; ctx.fill();
  ctx.font = '800 15px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = '#fff6dd';
  ctx.fillText('HDG ' + String(Math.round(hdg)).padStart(3, '0') + '°', W / 2, y + 68);
}

function drawMinimap() {
  const x = W - 196, y = H - 196, s = 172;
  ctx.beginPath(); ctx.roundRect(x, y, s, s, 16);
  ctx.fillStyle = 'rgba(16,26,34,0.78)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,140,0.5)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.save(); ctx.beginPath(); ctx.roundRect(x + 4, y + 4, s - 8, s - 8, 13); ctx.clip();
  // River ribbon and runway, north-up, centred on the plane.
  const scale = s / 5200;
  ctx.beginPath();
  for (let dz = -2600; dz <= 2600; dz += 160) {
    const px = x + s / 2 + (riverX(plane.z + dz) - plane.x) * scale;
    const py = y + s / 2 - dz * scale;
    dz === -2600 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.strokeStyle = 'rgba(96,180,220,0.85)'; ctx.lineWidth = 7; ctx.stroke();
  const rx = x + s / 2 + (RUNWAY.x - plane.x) * scale;
  const ry = y + s / 2 - (RUNWAY.z - plane.z) * scale;
  ctx.fillStyle = '#e8e2d2'; ctx.fillRect(rx - 2.5, ry - RUNWAY.length / 2 * scale, 5, RUNWAY.length * scale);
  for (const ring of state.rings) {
    const px = x + s / 2 + (ring.x - plane.x) * scale;
    const py = y + s / 2 - (ring.z - plane.z) * scale;
    if (px < x || px > x + s || py < y || py > y + s) continue;
    ctx.beginPath(); ctx.arc(px, py, ring === nextRing() ? 6 : 4, 0, Math.PI * 2);
    ctx.fillStyle = ring.lit ? '#51e6a8' : ring === nextRing() ? '#ffd166' : 'rgba(140,220,225,0.8)';
    ctx.fill();
  }
  ctx.translate(x + s / 2, y + s / 2); ctx.rotate(plane.heading);
  ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8);
  ctx.closePath(); ctx.fillStyle = '#fff6dd'; ctx.fill();
  ctx.restore();
  ctx.font = '700 10px "Trebuchet MS", sans-serif'; ctx.textAlign = 'left';
  ctx.fillStyle = '#9fc3e8'; ctx.fillText('AUREL VALLEY', x + 10, y + 18);
  ctx.fillStyle = '#ffd166'; ctx.fillText('N ↑', x + s - 30, y + 18);
}

function drawHUD() {
  pill(18, 16, 148, 'ALTITUDE', altitudeFt().toLocaleString() + ' ft');
  pill(178, 16, 132, 'AIRSPEED', speedKt() + ' kt', plane.speed < 36 ? '#ff8a7a' : '#ffd166');
  pill(W - 166, 16, 148, 'SCORE', state.score.toLocaleString());
  pill(W - 322, 16, 144, 'LANTERNS', state.ringsLit + ' / ' + state.rings.length, '#8fe3c8');
  drawCompass();
  // Throttle and vertical speed, left edge.
  const tx = 26, ty = 300, th = 210;
  ctx.beginPath(); ctx.roundRect(tx, ty, 34, th, 10);
  ctx.fillStyle = 'rgba(16,22,38,0.72)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,140,0.45)'; ctx.stroke();
  const fillH = th * plane.throttle;
  const tg = ctx.createLinearGradient(0, ty + th, 0, ty);
  tg.addColorStop(0, '#e8a13a'); tg.addColorStop(1, '#ff6b4a');
  ctx.fillStyle = tg; ctx.fillRect(tx + 6, ty + th - fillH + 4, 22, Math.max(0, fillH - 8));
  ctx.font = '700 10px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9b0'; ctx.fillText('THR', tx + 17, ty - 8);
  ctx.fillText(Math.round(plane.throttle * 100) + '%', tx + 17, ty + th + 18);
  const vs = Math.round(plane.vspeed * 197);
  pill(18, 96, 148, 'VERT SPEED', (vs >= 0 ? '+' : '') + vs + ' fpm', vs < -900 ? '#ff8a7a' : '#cfe3ff');
  const mm = String(Math.floor(state.runTime / 60)).padStart(2, '0');
  const ss = String(Math.floor(state.runTime % 60)).padStart(2, '0');
  pill(178, 96, 132, 'TIME · PAR ' + state.course.par + 's', mm + ':' + ss, '#cfe3ff');

  // Next-ring guide arrow at the top of the view.
  const ring = nextRing();
  if (ring) {
    const want = Math.atan2(ring.x - plane.x, ring.z - plane.z);
    let diff = want - plane.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    ctx.save(); ctx.translate(W / 2, 118); ctx.rotate(diff);
    ctx.beginPath(); ctx.moveTo(0, -17); ctx.lineTo(11, 10); ctx.lineTo(0, 3); ctx.lineTo(-11, 10);
    ctx.closePath(); ctx.fillStyle = '#ffd166'; ctx.fill();
    ctx.restore();
    ctx.font = '700 13px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText('next lantern ' + Math.round(Math.hypot(ring.x - plane.x, ring.z - plane.z)) + ' m', W / 2, 152);
  } else if (state.course.landAtEnd && state.mode === 'flying') {
    ctx.font = '800 16px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe9b0';
    ctx.fillText('Land at Aurel Field — runway ' + Math.round(Math.hypot(RUNWAY.x - plane.x, RUNWAY.z - plane.z)) + ' m', W / 2, 128);
  }
  if (plane.speed < 36 && !plane.onGround && state.mode === 'flying') {
    ctx.font = '900 30px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = Math.sin(state.time * 9) > 0 ? '#ff6b4a' : '#ffd166';
    ctx.fillText('STALL — nose down, add power (W)', W / 2, 196);
  }
  if (state.messageT > 0 && state.mode === 'flying') {
    ctx.font = '800 21px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
    ctx.globalAlpha = Math.min(1, state.messageT);
    ctx.fillStyle = 'rgba(16,22,38,0.62)';
    const w = ctx.measureText(state.message).width + 44;
    const mx = state.camera === 'cockpit' ? W / 2 : W / 2 + 110;
    const my = state.camera === 'cockpit' ? H - 196 : H - 92;
    ctx.beginPath(); ctx.roundRect(mx - w / 2, my, w, 40, 14); ctx.fill();
    ctx.fillStyle = '#fff6dd'; ctx.fillText(state.message, mx, my + 27);
    ctx.globalAlpha = 1;
  }
  drawMinimap();
  if (state.camera === 'chase') drawPanel(238, H - 4, 0.86);
}

// ---------- screens ----------
function titleText(text, y, size, color, weight = 900) {
  ctx.font = `${weight} ${size}px Georgia, "Times New Roman", serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(10,14,28,0.55)';
  ctx.fillText(text, W / 2 + 3, y + 4);
  ctx.fillStyle = color; ctx.fillText(text, W / 2, y);
}

function drawMenu() {
  const shadeTop = ctx.createLinearGradient(0, 0, 0, 340);
  shadeTop.addColorStop(0, 'rgba(12,16,34,0.62)'); shadeTop.addColorStop(1, 'rgba(12,16,34,0)');
  ctx.fillStyle = shadeTop; ctx.fillRect(0, 0, W, 340);
  titleText('SKYWARD LANTERNS', 104, 74, '#fff3d6');
  ctx.font = 'italic 700 27px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166'; ctx.fillText('— Dawn Patrol over the Valley of Aurel —', W / 2, 148);
  ctx.font = '600 18px "Trebuchet MS", sans-serif'; ctx.fillStyle = '#eaf2ff';
  ctx.fillText('Fly the little runabout Lantern through every glowing ring, then bring her home.', W / 2, 186);

  // Course cards.
  COURSES.forEach((course, i) => {
    const x = 190 + i * 310, y = 522, w = 290, h = 116;
    const selected = i === state.courseIndex;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 18);
    ctx.fillStyle = selected ? 'rgba(58,42,26,0.88)' : 'rgba(16,22,38,0.78)'; ctx.fill();
    ctx.strokeStyle = selected ? '#ffd166' : 'rgba(255,214,140,0.4)';
    ctx.lineWidth = selected ? 3 : 1.6; ctx.stroke();
    ctx.textAlign = 'left';
    ctx.font = '800 13px "Trebuchet MS", sans-serif'; ctx.fillStyle = '#9fc3e8';
    ctx.fillText('PATROL ' + (i + 1) + '  ·  ' + course.rings.length + ' LANTERNS  ·  PAR ' + course.par + 's', x + 20, y + 30);
    ctx.font = '900 27px Georgia, serif'; ctx.fillStyle = '#fff3d6';
    ctx.fillText(course.name, x + 20, y + 64);
    ctx.font = '600 14.5px "Trebuchet MS", sans-serif'; ctx.fillStyle = '#dbe8fa';
    wrapText(course.sub, x + 20, y + 88, w - 38, 19);
  });
  ctx.font = '800 21px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
  ctx.beginPath(); ctx.roundRect(W / 2 - 230, 462, 460, 42, 16);
  ctx.fillStyle = 'rgba(16,22,38,0.78)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,140,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = Math.sin(state.time * 3) > -0.4 ? '#ffd166' : '#fff3d6';
  ctx.fillText('Press ENTER or click to take off', W / 2, 490);
  ctx.font = '600 15.5px "Trebuchet MS", sans-serif'; ctx.fillStyle = 'rgba(234,242,255,0.92)';
  ctx.fillText('↑ climb · ↓ descend · ←/→ or A/D bank · W/S throttle · drag mouse to steer · B brake · F flaps · G gear · C camera · P pause · M sound', W / 2, 682);
}

function wrapText(text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, yy); line = word; yy += lineHeight;
    } else line = test;
  }
  ctx.fillText(line, x, yy);
}

function drawEndScreen() {
  ctx.fillStyle = 'rgba(10,14,28,0.52)'; ctx.fillRect(0, 0, W, H);
  const done = state.mode === 'done';
  titleText(done ? 'PATROL COMPLETE' : 'DOWN IN THE VALLEY', 190, 58, done ? '#ffe9b0' : '#ffb59a');
  ctx.textAlign = 'center';
  ctx.font = 'italic 700 24px Georgia, serif'; ctx.fillStyle = '#eaf2ff';
  ctx.fillText(done ? state.course.name + ' — every lantern is lit' : state.grade, W / 2, 238);
  const rows = [
    ['Lanterns lit', state.ringsLit + ' / ' + state.rings.length],
    ['Best combo', '×' + Math.max(1, state.bestCombo)],
    ['Time', state.runTime.toFixed(1) + ' s  (par ' + state.course.par + ' s)'],
    ['Landing', state.landing ? state.landing.quality + '% quality' : '—'],
    ['Score', state.score.toLocaleString()],
  ];
  rows.forEach(([label, value], i) => {
    const y = 300 + i * 44;
    ctx.beginPath(); ctx.roundRect(W / 2 - 250, y - 30, 500, 38, 10);
    ctx.fillStyle = 'rgba(16,22,38,0.72)'; ctx.fill();
    ctx.font = '700 16px "Trebuchet MS", sans-serif'; ctx.textAlign = 'left';
    ctx.fillStyle = '#9fc3e8'; ctx.fillText(label, W / 2 - 224, y - 5);
    ctx.textAlign = 'right'; ctx.fillStyle = '#fff6dd';
    ctx.font = '800 19px "Trebuchet MS", sans-serif';
    ctx.fillText(value, W / 2 + 224, y - 5);
  });
  if (done) {
    ctx.textAlign = 'center';
    ctx.font = '900 34px Georgia, serif'; ctx.fillStyle = '#ffd166';
    ctx.fillText(state.grade, W / 2, 566);
  }
  ctx.font = '800 19px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.fillText('ENTER fly again · ESC back to the patrol board', W / 2, 626);
}

// ---------- frame ----------
function update(dt) {
  state.time += dt;
  if (state.messageT > 0) state.messageT -= dt;
  if (state.flash > 0) state.flash -= dt;
  if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 1.6);
  for (const p of state.particles) {
    p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy -= 9 * dt;
  }
  state.particles = state.particles.filter(p => p.age < p.life);
  for (const t of state.trail) t.age += dt;
  state.trail = state.trail.filter(t => t.age < t.life);
  for (const cloud of state.clouds) {
    cloud.x += cloud.drift * dt;
    if (cloud.x > 5200) cloud.x = -5200;
  }

  if (state.mode === 'menu') {
    stepFlight(dt, true);
    if (plane.z > 8200) resetFlight(state.courseIndex, true);
  } else if (state.mode === 'flying' && !state.paused) {
    state.runTime += dt;
    stepFlight(dt, false);
  } else if (state.mode === 'done') {
    stepFlight(dt, true);
  }

  // Camera eases after the aeroplane so banks feel weighty, not rigid.
  const ease = Math.min(1, dt * 4.2);
  let dh = plane.heading - state.camHeading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  state.camHeading += dh * ease;
  state.camPitch += ((plane.pitch * 0.72) - state.camPitch) * ease;
  state.camRoll += ((plane.roll * 0.42) - state.camRoll) * Math.min(1, dt * 3.2);
}

function render() {
  const sky = SKIES[state.course.sky];
  ctx.save();
  if (state.shake > 0) {
    ctx.translate((Math.random() - 0.5) * 16 * state.shake, (Math.random() - 0.5) * 12 * state.shake);
  }
  drawSky(sky);
  const basis = cameraBasis();
  drawTerrain(basis, sky);
  drawRunway(basis, sky);
  drawProps(basis, sky);
  drawRings(basis);
  drawClouds(basis, sky);
  drawParticles(basis);
  if (state.mode !== 'crashed') {
    if (state.camera === 'cockpit' && state.mode !== 'menu') drawCockpit();
    else drawPlane();
  }
  ctx.restore();
  if (state.flash > 0) {
    ctx.fillStyle = `rgba(255,214,130,${state.flash * 0.35})`;
    ctx.fillRect(0, 0, W, H);
  }
  if (state.mode === 'menu') drawMenu();
  else {
    drawHUD();
    if (state.paused) {
      ctx.fillStyle = 'rgba(10,14,28,0.45)'; ctx.fillRect(0, 0, W, H);
      titleText('PAUSED', H / 2 - 10, 54, '#ffe9b0');
      ctx.font = '700 19px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = '#eaf2ff';
      ctx.fillText('P resume · R restart patrol · C camera · M sound', W / 2, H / 2 + 38);
    }
    if (state.mode === 'done' || state.mode === 'crashed') drawEndScreen();
  }
}

// Deterministic scenes for the entry screenshots (?shot=...): the same code
// path a player sees, posed at the prettiest moment of each patrol.
function poseShot() {
  if (!SHOT) return;
  if (SHOT === 'cover') {
    resetFlight(0); state.mode = 'flying';
    plane.x = -105; plane.y = 182; plane.z = 1360; plane.heading = -0.14;
    plane.roll = 0.24; plane.pitch = 0.05; plane.speed = 96; plane.throttle = 0.82;
    state.runTime = 38; state.score = 3250; state.ringsLit = 1;
    state.rings[0].lit = true;
    say('Next lantern dead ahead', 3);
  } else if (SHOT === 'cockpit') {
    resetFlight(2); state.mode = 'flying'; state.camera = 'cockpit';
    plane.x = 205; plane.y = 168; plane.z = -820; plane.heading = 0.07;
    plane.roll = -0.04; plane.pitch = -0.085; plane.speed = 54; plane.throttle = 0.4;
    plane.gear = true; plane.flaps = true;
    state.runTime = 164; state.score = 9200; state.ringsLit = 8;
    state.rings.forEach((r) => { r.lit = true; });
    say('Final approach — Aurel Field, gear down, flaps down', 3);
  } else if (SHOT === 'dusk') {
    resetFlight(2); state.mode = 'flying';
    plane.x = -30; plane.y = 332; plane.z = 5420; plane.heading = 0.12;
    plane.roll = -0.32; plane.pitch = 0.03; plane.speed = 104; plane.throttle = 0.88;
    state.runTime = 74; state.score = 5100; state.ringsLit = 4;
    state.rings.forEach((r, i) => { r.lit = i < 4; });
    say('Last light over the Senn — four lanterns to go', 3);
  } else if (SHOT === 'menu') {
    resetFlight(0, true); state.mode = 'menu';
    plane.x = -60; plane.y = 285; plane.z = 1150; plane.heading = 0.05; plane.roll = 0.14;
  }
  state.camHeading = plane.heading;
  state.camPitch = plane.pitch * 0.72;
  state.camRoll = plane.roll * 0.42;
  state.time = 12.4;
}

resetFlight(0, true);
poseShot();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!SHOT) update(dt);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// A tiny handle for playtests: the same state the HUD reads.
window.__skyward = { state, plane, startRun, resetFlight };

'use strict';

// ── Size ─────────────────────────────────────────────────────────────────
const SIZE   = Math.min(window.innerWidth, window.innerHeight, 700);
const canvas = document.getElementById('globe');
const ctx    = canvas.getContext('2d');
canvas.width  = SIZE;
canvas.height = SIZE;

// ── D3 projection ─────────────────────────────────────────────────────────
const projection = d3.geoOrthographic()
  .scale(SIZE * 0.44)
  .translate([SIZE / 2, SIZE / 2])
  .clipAngle(90);

const path = d3.geoPath(projection, ctx);

// ── State ─────────────────────────────────────────────────────────────────
let land      = null;        // topojson land feature
let borders   = null;        // country borders
let rotation  = [0, -20, 0]; // [lambda, phi, gamma]
let autoSpin  = true;
let dragging  = false;
let lastPos   = null;
let v0, r0;                  // drag start vectors

// ── Loading overlay ───────────────────────────────────────────────────────
const loadEl = document.createElement('div');
loadEl.id = 'loading';
loadEl.textContent = 'LOADING GEODATA…';
document.getElementById('scene').appendChild(loadEl);

// ── Draw ──────────────────────────────────────────────────────────────────
function draw() {
  ctx.clearRect(0, 0, SIZE, SIZE);

  // 1. Background
  ctx.fillStyle = '#03050e';
  ctx.fillRect(0, 0, SIZE, SIZE);

  // 2. Stars (static, seeded)
  for (let i = 0; i < 300; i++) {
    const sx = ((Math.sin(i * 7.139 + 3) + 1) / 2) * SIZE;
    const sy = ((Math.cos(i * 3.971 + 7) + 1) / 2) * SIZE;
    const cx = SIZE / 2, cy = SIZE / 2, r = SIZE * 0.44;
    if (Math.hypot(sx - cx, sy - cy) > r + 20) {
      const b = 0.2 + 0.8 * ((Math.sin(i * 17.3) + 1) / 2);
      ctx.fillStyle = `rgba(200,215,255,${(b * 0.5).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, i % 7 === 0 ? 1.1 : 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 3. Atmosphere glow
  const R  = SIZE * 0.44;
  const cx = SIZE / 2, cy = SIZE / 2;
  const atmo = ctx.createRadialGradient(cx, cy, R * 0.93, cx, cy, R * 1.10);
  atmo.addColorStop(0, 'rgba(30, 100, 210, 0.20)');
  atmo.addColorStop(1, 'rgba(30, 100, 210, 0.00)');
  ctx.beginPath();
  ctx.arc(cx, cy, R * 1.10, 0, Math.PI * 2);
  ctx.fillStyle = atmo;
  ctx.fill();

  // 4. Ocean sphere
  const ocean = ctx.createRadialGradient(
    cx - R * 0.20, cy - R * 0.20, R * 0.05,
    cx, cy, R
  );
  ocean.addColorStop(0.00, '#102d58');
  ocean.addColorStop(0.40, '#0c2040');
  ocean.addColorStop(0.80, '#071630');
  ocean.addColorStop(1.00, '#040d1e');
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = ocean;
  ctx.fill();

  // 5. Graticule (grid)
  const graticule = d3.geoGraticule()();
  ctx.beginPath();
  path(graticule);
  ctx.strokeStyle = 'rgba(80, 140, 220, 0.10)';
  ctx.lineWidth   = 0.4;
  ctx.stroke();

  // 6. Land masses
  if (land) {
    ctx.beginPath();
    path(land);
    ctx.fillStyle   = '#1c2530';
    ctx.fill();

    // Coastline
    ctx.strokeStyle = '#2e3e52';
    ctx.lineWidth   = 0.6;
    ctx.stroke();
  }

  // 7. Country borders
  if (borders) {
    ctx.beginPath();
    path(borders);
    ctx.strokeStyle = 'rgba(60, 85, 110, 0.55)';
    ctx.lineWidth   = 0.35;
    ctx.stroke();
  }

  // 8. Specular highlight
  const spec = ctx.createRadialGradient(
    cx - R * 0.30, cy - R * 0.30, 0,
    cx - R * 0.30, cy - R * 0.30, R * 0.55
  );
  spec.addColorStop(0, 'rgba(255,255,255,0.06)');
  spec.addColorStop(1, 'rgba(255,255,255,0.00)');
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = spec;
  ctx.fill();

  // 9. Limb darkening
  const limb = ctx.createRadialGradient(cx, cy, R * 0.75, cx, cy, R);
  limb.addColorStop(0, 'rgba(0,0,0,0.00)');
  limb.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = limb;
  ctx.fill();

  // 10. Rim
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(60, 130, 220, 0.22)';
  ctx.lineWidth   = 1.5;
  ctx.stroke();
}

// ── Animation loop ────────────────────────────────────────────────────────
function tick() {
  if (autoSpin) {
    rotation[0] += 0.12;   // degrees per frame
    projection.rotate(rotation);
  }
  draw();
  requestAnimationFrame(tick);
}

// ── Drag interaction (versor-style) ───────────────────────────────────────
function cartesian(angles) {
  const l = angles[0] * Math.PI / 180;
  const p = angles[1] * Math.PI / 180;
  return [
    Math.cos(p) * Math.cos(l),
    Math.cos(p) * Math.sin(l),
    Math.sin(p)
  ];
}

function dot(a, b) { return a[0]*b[0] + a[1]*b[1] + a[2]*b[2]; }

function cross(a, b) {
  return [
    a[1]*b[2] - a[2]*b[1],
    a[2]*b[0] - a[0]*b[2],
    a[0]*b[1] - a[1]*b[0]
  ];
}

function quaternionFromAxisAngle(axis, angle) {
  const s = Math.sin(angle / 2);
  return [Math.cos(angle / 2), axis[0]*s, axis[1]*s, axis[2]*s];
}

function quaternionMultiply(a, b) {
  return [
    a[0]*b[0] - a[1]*b[1] - a[2]*b[2] - a[3]*b[3],
    a[0]*b[1] + a[1]*b[0] + a[2]*b[3] - a[3]*b[2],
    a[0]*b[2] - a[1]*b[3] + a[2]*b[0] + a[3]*b[1],
    a[0]*b[3] + a[1]*b[2] - a[2]*b[1] + a[3]*b[0]
  ];
}

function quaternionToEuler(q) {
  // Returns [lambda, phi] (rotation angles in degrees)
  return [
    Math.atan2(2*(q[0]*q[3] + q[1]*q[2]), 1 - 2*(q[2]*q[2] + q[3]*q[3])) * 180 / Math.PI,
    Math.asin(Math.max(-1, Math.min(1, 2*(q[0]*q[2] - q[3]*q[1])))) * 180 / Math.PI
  ];
}

function getPointerPos(e) {
  const rect = canvas.getBoundingClientRect();
  const clientX = e.touches ? e.touches[0].clientX : e.clientX;
  const clientY = e.touches ? e.touches[0].clientY : e.clientY;
  return [clientX - rect.left, clientY - rect.top];
}

function pointerDown(e) {
  dragging  = true;
  autoSpin  = false;
  const pos = getPointerPos(e);
  // Invert the screen point to geographic coords
  const inv = projection.invert(pos);
  if (!inv) return;
  v0 = cartesian(inv);
  r0 = projection.rotate();
}

function pointerMove(e) {
  if (!dragging) return;
  const pos = getPointerPos(e);
  const inv = projection.invert(pos);
  if (!inv) return;
  const v1 = cartesian(inv);

  // Axis of rotation
  const axis  = cross(v0, v1);
  const len   = Math.hypot(...axis);
  if (len < 1e-6) return;
  const angle = Math.acos(Math.max(-1, Math.min(1, dot(v0, v1))));

  // Build delta quaternion
  const q  = quaternionFromAxisAngle(axis.map(a => a / len), angle);
  const r0c = cartesian([r0[0], r0[1]]);
  const qr = quaternionFromAxisAngle(
    [0, 0, 1],
    r0[0] * Math.PI / 180
  );

  // Simple fallback: just shift lambda/phi directly
  const curr = projection.rotate();
  projection.rotate([
    curr[0] + (inv[0] - (projection.invert(pos) || inv)[0]) * 0.5,
    curr[1]
  ]);

  // Cleaner approach: compute new rotation from quaternion
  const newRot = quaternionToEuler(q);
  rotation = [r0[0] + newRot[0], r0[1] + newRot[1], r0[2] || 0];
  projection.rotate(rotation);
}

function pointerUp() { dragging = false; }

canvas.addEventListener('mousedown',  pointerDown);
window.addEventListener('mousemove',  pointerMove);
window.addEventListener('mouseup',    pointerUp);
canvas.addEventListener('touchstart', pointerDown, { passive: true });
canvas.addEventListener('touchmove',  pointerMove, { passive: true });
canvas.addEventListener('touchend',   pointerUp);

// ── Load geodata from CDN then start ─────────────────────────────────────
d3.json('https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json')
  .then(world => {
    land    = topojson.feature(world, world.objects.land);
    borders = topojson.mesh(world, world.objects.countries, (a, b) => a !== b);
    loadEl.remove();
    tick();
  })
  .catch(() => {
    // Fallback: try unpkg
    d3.json('https://unpkg.com/world-atlas@2/countries-110m.json')
      .then(world => {
        land    = topojson.feature(world, world.objects.land);
        borders = topojson.mesh(world, world.objects.countries, (a, b) => a !== b);
        loadEl.remove();
        tick();
      })
      .catch(err => {
        loadEl.textContent = 'FAILED TO LOAD GEODATA';
        console.error(err);
        tick(); // still render ocean/stars
      });
  });

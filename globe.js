'use strict';

// ── Canvas setup ──────────────────────────────────────────────────────────
const SIZE   = Math.min(window.innerWidth, window.innerHeight, 700);
const canvas = document.getElementById('globe');
const ctx    = canvas.getContext('2d');
canvas.width  = SIZE;
canvas.height = SIZE;

// ── D3 orthographic projection ────────────────────────────────────────────
const projection = d3.geoOrthographic()
  .scale(SIZE * 0.44)
  .translate([SIZE / 2, SIZE / 2])
  .clipAngle(90)
  .rotate([0, -20, 0]);

const pathGen = d3.geoPath(projection, ctx);

// Graticule (grid lines)
const graticule = d3.geoGraticule()();

// ── State ─────────────────────────────────────────────────────────────────
let autoSpin  = true;
let dragging  = false;
let v0, r0;

// ── Draw ──────────────────────────────────────────────────────────────────
function draw() {
  const R  = SIZE * 0.44;
  const cx = SIZE / 2;
  const cy = SIZE / 2;

  ctx.clearRect(0, 0, SIZE, SIZE);

  // 1. Background
  ctx.fillStyle = '#03050e';
  ctx.fillRect(0, 0, SIZE, SIZE);

  // 2. Stars
  for (let i = 0; i < 300; i++) {
    const sx = ((Math.sin(i * 7.139 + 3) + 1) / 2) * SIZE;
    const sy = ((Math.cos(i * 3.971 + 7) + 1) / 2) * SIZE;
    if (Math.hypot(sx - cx, sy - cy) > R + 20) {
      const b = 0.2 + 0.8 * ((Math.sin(i * 17.3) + 1) / 2);
      ctx.fillStyle = `rgba(200,215,255,${(b * 0.5).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, i % 7 === 0 ? 1.1 : 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 3. Atmosphere glow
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

  // 5. Grid lines
  ctx.beginPath();
  pathGen(graticule);
  ctx.strokeStyle = 'rgba(80, 140, 220, 0.09)';
  ctx.lineWidth   = 0.4;
  ctx.stroke();

  // 6. Land — rendered from embedded GeoJSON (WORLD_GEOJSON)
  ctx.beginPath();
  pathGen(WORLD_GEOJSON);
  ctx.fillStyle   = '#1c2530';
  ctx.fill();
  ctx.strokeStyle = '#2e3e52';
  ctx.lineWidth   = 0.6;
  ctx.stroke();

  // 7. Specular highlight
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

  // 8. Limb darkening
  const limb = ctx.createRadialGradient(cx, cy, R * 0.75, cx, cy, R);
  limb.addColorStop(0, 'rgba(0,0,0,0.00)');
  limb.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = limb;
  ctx.fill();

  // 9. Rim stroke
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(60, 130, 220, 0.22)';
  ctx.lineWidth   = 1.5;
  ctx.stroke();
}

// ── Animation loop ────────────────────────────────────────────────────────
function tick() {
  if (autoSpin) {
    const r = projection.rotate();
    projection.rotate([r[0] + 0.12, r[1], r[2]]);
  }
  draw();
  requestAnimationFrame(tick);
}

// ── Drag (versor rotation) ────────────────────────────────────────────────
function getXY(e) {
  const rect = canvas.getBoundingClientRect();
  const src  = e.touches ? e.touches[0] : e;
  return [src.clientX - rect.left, src.clientY - rect.top];
}

canvas.addEventListener('mousedown', e => {
  dragging = true;
  autoSpin = false;
  v0 = projection.invert(getXY(e));
  r0 = projection.rotate();
});

window.addEventListener('mousemove', e => {
  if (!dragging) return;
  const v1 = projection.invert(getXY(e));
  if (!v0 || !v1) return;
  const r  = projection.rotate();
  projection.rotate([
    r0[0] + (v1[0] - v0[0]),
    r0[1] + (v1[1] - v0[1]),
    r0[2]
  ]);
});

window.addEventListener('mouseup', () => { dragging = false; });

canvas.addEventListener('touchstart', e => {
  dragging = true;
  autoSpin = false;
  v0 = projection.invert(getXY(e));
  r0 = projection.rotate();
}, { passive: true });

canvas.addEventListener('touchmove', e => {
  if (!dragging) return;
  const v1 = projection.invert(getXY(e));
  if (!v0 || !v1) return;
  const r  = projection.rotate();
  projection.rotate([
    r0[0] + (v1[0] - v0[0]),
    r0[1] + (v1[1] - v0[1]),
    r0[2]
  ]);
}, { passive: true });

canvas.addEventListener('touchend', () => { dragging = false; });

// ── Start ─────────────────────────────────────────────────────────────────
tick();

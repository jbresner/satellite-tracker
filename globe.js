'use strict';

const SIZE = Math.min(window.innerWidth, window.innerHeight, 700);
const canvas = document.getElementById('globe');
const ctx = canvas.getContext('2d');
canvas.width = SIZE;
canvas.height = SIZE;

const projection = d3.geoOrthographic()
  .scale(SIZE * 0.44)
  .translate([SIZE / 2, SIZE / 2])
  .clipAngle(90)
  .rotate([0, -20, 0]);

const pathGen   = d3.geoPath(projection, ctx);
const graticule = d3.geoGraticule()();

let land    = null;
let borders = null;
let autoSpin = true;
let dragging = false;
let v0, r0;

function draw() {
  const R = SIZE * 0.44, cx = SIZE / 2, cy = SIZE / 2;
  ctx.clearRect(0, 0, SIZE, SIZE);

  // Background
  ctx.fillStyle = '#03050e';
  ctx.fillRect(0, 0, SIZE, SIZE);

  // Stars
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

  // Atmosphere
  const atmo = ctx.createRadialGradient(cx, cy, R * 0.93, cx, cy, R * 1.10);
  atmo.addColorStop(0, 'rgba(30,100,210,0.20)');
  atmo.addColorStop(1, 'rgba(30,100,210,0.00)');
  ctx.beginPath(); ctx.arc(cx, cy, R * 1.10, 0, Math.PI * 2);
  ctx.fillStyle = atmo; ctx.fill();

  // Ocean
  const ocean = ctx.createRadialGradient(cx - R * 0.20, cy - R * 0.20, R * 0.05, cx, cy, R);
  ocean.addColorStop(0.00, '#102d58');
  ocean.addColorStop(0.40, '#0c2040');
  ocean.addColorStop(0.80, '#071630');
  ocean.addColorStop(1.00, '#040d1e');
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = ocean; ctx.fill();

  // Grid
  ctx.beginPath(); pathGen(graticule);
  ctx.strokeStyle = 'rgba(80,140,220,0.09)'; ctx.lineWidth = 0.4; ctx.stroke();

  // Land
  if (land) {
    ctx.beginPath(); pathGen(land);
    ctx.fillStyle = '#1c2530'; ctx.fill();
    ctx.strokeStyle = '#2e3e52'; ctx.lineWidth = 0.6; ctx.stroke();
  }

  // Borders
  if (borders) {
    ctx.beginPath(); pathGen(borders);
    ctx.strokeStyle = 'rgba(60,85,110,0.5)'; ctx.lineWidth = 0.35; ctx.stroke();
  }

  // Specular
  const spec = ctx.createRadialGradient(cx - R * 0.30, cy - R * 0.30, 0, cx - R * 0.30, cy - R * 0.30, R * 0.55);
  spec.addColorStop(0, 'rgba(255,255,255,0.06)');
  spec.addColorStop(1, 'rgba(255,255,255,0.00)');
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = spec; ctx.fill();

  // Limb
  const limb = ctx.createRadialGradient(cx, cy, R * 0.75, cx, cy, R);
  limb.addColorStop(0, 'rgba(0,0,0,0.00)');
  limb.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = limb; ctx.fill();

  // Rim
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(60,130,220,0.22)'; ctx.lineWidth = 1.5; ctx.stroke();
}

function tick() {
  if (autoSpin) {
    const r = projection.rotate();
    projection.rotate([r[0] + 0.12, r[1], r[2]]);
  }
  draw();
  requestAnimationFrame(tick);
}

function getXY(e) {
  const rect = canvas.getBoundingClientRect();
  const src = e.touches ? e.touches[0] : e;
  return [src.clientX - rect.left, src.clientY - rect.top];
}

canvas.addEventListener('mousedown', e => {
  dragging = true; autoSpin = false;
  v0 = projection.invert(getXY(e)); r0 = projection.rotate();
});
window.addEventListener('mousemove', e => {
  if (!dragging) return;
  const v1 = projection.invert(getXY(e));
  if (!v0 || !v1) return;
  projection.rotate([r0[0] + (v1[0] - v0[0]), r0[1] - (v1[1] - v0[1]), r0[2]]);
});
window.addEventListener('mouseup', () => { dragging = false; });
canvas.addEventListener('touchstart', e => {
  dragging = true; autoSpin = false;
  v0 = projection.invert(getXY(e)); r0 = projection.rotate();
}, { passive: true });
canvas.addEventListener('touchmove', e => {
  if (!dragging) return;
  const v1 = projection.invert(getXY(e));
  if (!v0 || !v1) return;
  projection.rotate([r0[0] + (v1[0] - v0[0]), r0[1] - (v1[1] - v0[1]), r0[2]]);
}, { passive: true });
canvas.addEventListener('touchend', () => { dragging = false; });

// Start spinning immediately — land appears once fetch resolves
tick();

d3.json('https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json').then(world => {
  land    = topojson.feature(world, world.objects.land);
  borders = topojson.mesh(world, world.objects.countries, (a, b) => a !== b);
  document.getElementById('loading').style.display = 'none';
}).catch(() => {
  d3.json('https://unpkg.com/world-atlas@2/countries-110m.json').then(world => {
    land    = topojson.feature(world, world.objects.land);
    borders = topojson.mesh(world, world.objects.countries, (a, b) => a !== b);
    document.getElementById('loading').style.display = 'none';
  });
});

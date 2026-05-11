'use strict';

// ── Canvas setup ─────────────────────────────────────────────────────────
const canvas = document.getElementById('globe');
const ctx    = canvas.getContext('2d');

const SIZE = Math.min(window.innerWidth, window.innerHeight, 700);
const R    = SIZE * 0.44;          // globe radius in pixels
const CX   = SIZE / 2;
const CY   = SIZE / 2;

canvas.width  = SIZE;
canvas.height = SIZE;

// ── State ─────────────────────────────────────────────────────────────────
let rotY       = 0.5;              // Y-axis rotation (longitude offset)
let isDragging = false;
let lastX      = 0;
let autoSpin   = true;

// ── 3-D helpers ───────────────────────────────────────────────────────────
/**
 * Convert geographic [lon, lat] (degrees) to a unit-sphere ECI point,
 * scaled by radius r.
 */
function geoToXYZ(lon, lat, r) {
  const phi   = (90 - lat) * Math.PI / 180;   // polar angle from north
  const theta = lon          * Math.PI / 180;   // azimuth
  return {
    x:  r * Math.sin(phi) * Math.cos(theta),
    y:  r * Math.cos(phi),
    z:  r * Math.sin(phi) * Math.sin(theta),
  };
}

/**
 * Rotate point around the Y axis by `ry` radians, then project
 * orthographically onto the canvas.
 * Returns { sx, sy, depth } — depth > 0 means facing the viewer.
 */
function project(x, y, z, ry) {
  const c  = Math.cos(ry);
  const s  = Math.sin(ry);
  const rx =  x * c + z * s;
  const rz = -x * s + z * c;
  return { sx: CX + rx, sy: CY - y, depth: rz };
}

// ── Pre-cache projected grid points so they aren't recomputed per frame ──
// (land polygons are projected fresh each frame because rotY changes)

// ── Draw ──────────────────────────────────────────────────────────────────
function draw() {
  ctx.clearRect(0, 0, SIZE, SIZE);

  // ── 1. Deep-space background ──────────────────────────────────────────
  ctx.fillStyle = '#03050e';
  ctx.fillRect(0, 0, SIZE, SIZE);

  // ── 2. Subtle star field (static — seeded by index) ───────────────────
  for (let i = 0; i < 280; i++) {
    const sx = ((Math.sin(i * 7.139 + 3) + 1) / 2) * SIZE;
    const sy = ((Math.cos(i * 3.971 + 7) + 1) / 2) * SIZE;
    const d  = Math.hypot(sx - CX, sy - CY);
    if (d > R + 18) {
      const brightness = 0.25 + 0.75 * ((Math.sin(i * 17.3) + 1) / 2);
      ctx.fillStyle = `rgba(200,215,255,${(brightness * 0.55).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, i % 5 === 0 ? 1.0 : 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // ── 3. Atmosphere halo ────────────────────────────────────────────────
  const atmoGrad = ctx.createRadialGradient(CX, CY, R * 0.93, CX, CY, R * 1.09);
  atmoGrad.addColorStop(0, 'rgba(25, 90, 190, 0.18)');
  atmoGrad.addColorStop(1, 'rgba(25, 90, 190, 0.00)');
  ctx.beginPath();
  ctx.arc(CX, CY, R * 1.09, 0, Math.PI * 2);
  ctx.fillStyle = atmoGrad;
  ctx.fill();

  // ── 4. Ocean sphere ───────────────────────────────────────────────────
  // A richer, more visible dark-blue ocean. Gradient gives depth.
  const oceanGrad = ctx.createRadialGradient(
    CX - R * 0.22, CY - R * 0.22, R * 0.05,
    CX, CY, R
  );
  oceanGrad.addColorStop(0.00, '#0e2a52');   // bright centre highlight
  oceanGrad.addColorStop(0.35, '#0a1e3d');   // mid ocean
  oceanGrad.addColorStop(0.75, '#071530');   // deeper
  oceanGrad.addColorStop(1.00, '#040d20');   // limb shadow
  ctx.beginPath();
  ctx.arc(CX, CY, R, 0, Math.PI * 2);
  ctx.fillStyle = oceanGrad;
  ctx.fill();

  // ── 5. Grid lines ─────────────────────────────────────────────────────
  ctx.lineWidth   = 0.4;
  ctx.strokeStyle = 'rgba(80, 140, 220, 0.10)';

  // Parallels
  for (let lat = -75; lat <= 75; lat += 15) {
    ctx.beginPath();
    let penDown = false;
    for (let lon = -180; lon <= 180; lon += 3) {
      const { x, y, z } = geoToXYZ(lon, lat, R);
      const p = project(x, y, z, rotY);
      if (p.depth > 0) {
        penDown ? ctx.lineTo(p.sx, p.sy) : ctx.moveTo(p.sx, p.sy);
        penDown = true;
      } else { penDown = false; }
    }
    ctx.stroke();
  }

  // Meridians
  for (let lon = -180; lon <= 180; lon += 15) {
    ctx.beginPath();
    let penDown = false;
    for (let lat = -90; lat <= 90; lat += 3) {
      const { x, y, z } = geoToXYZ(lon, lat, R);
      const p = project(x, y, z, rotY);
      if (p.depth > 0) {
        penDown ? ctx.lineTo(p.sx, p.sy) : ctx.moveTo(p.sx, p.sy);
        penDown = true;
      } else { penDown = false; }
    }
    ctx.stroke();
  }

  // ── 6. Land polygons ─────────────────────────────────────────────────
  // We draw each polygon twice:
  //   Pass A — fill only visible (front-facing) sections
  //   This avoids "wrap-around" artefacts on polygons that straddle the limb

  for (const polygon of LAND_POLYGONS) {
    // Project all vertices
    const pts = polygon.map(([lon, lat]) => {
      const { x, y, z } = geoToXYZ(lon, lat, R);
      return project(x, y, z, rotY);
    });

    // Draw only runs of visible (depth >= 0) consecutive points
    ctx.beginPath();
    let penDown = false;
    let prevVisible = false;

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const visible = p.depth >= -R * 0.04; // slight tolerance at limb

      if (visible) {
        if (!penDown || !prevVisible) {
          ctx.moveTo(p.sx, p.sy);
          penDown = true;
        } else {
          ctx.lineTo(p.sx, p.sy);
        }
        prevVisible = true;
      } else {
        prevVisible = false;
      }
    }

    ctx.closePath();

    // Land fill: dark charcoal with a slight blue-grey tint
    ctx.fillStyle   = '#1c2530';
    ctx.fill();

    // Subtle coastline
    ctx.strokeStyle = '#2e3d50';
    ctx.lineWidth   = 0.7;
    ctx.stroke();
  }

  // ── 7. Specular highlight (upper-left sheen) ──────────────────────────
  const specGrad = ctx.createRadialGradient(
    CX - R * 0.32, CY - R * 0.32, 0,
    CX - R * 0.32, CY - R * 0.32, R * 0.55
  );
  specGrad.addColorStop(0, 'rgba(255, 255, 255, 0.055)');
  specGrad.addColorStop(1, 'rgba(255, 255, 255, 0.000)');
  ctx.beginPath();
  ctx.arc(CX, CY, R, 0, Math.PI * 2);
  ctx.fillStyle = specGrad;
  ctx.fill();

  // ── 8. Limb darkening ring ────────────────────────────────────────────
  const limbGrad = ctx.createRadialGradient(CX, CY, R * 0.78, CX, CY, R);
  limbGrad.addColorStop(0, 'rgba(0,0,0,0.00)');
  limbGrad.addColorStop(1, 'rgba(0,0,0,0.38)');
  ctx.beginPath();
  ctx.arc(CX, CY, R, 0, Math.PI * 2);
  ctx.fillStyle = limbGrad;
  ctx.fill();

  // ── 9. Thin atmosphere rim stroke ────────────────────────────────────
  ctx.beginPath();
  ctx.arc(CX, CY, R, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(60, 130, 220, 0.25)';
  ctx.lineWidth   = 1.2;
  ctx.stroke();
}

// ── Animation loop ────────────────────────────────────────────────────────
function tick() {
  if (autoSpin) rotY += 0.0018;
  draw();
  requestAnimationFrame(tick);
}

// ── Interaction ───────────────────────────────────────────────────────────
canvas.addEventListener('mousedown', e => {
  isDragging = true;
  autoSpin   = false;
  lastX      = e.clientX;
});

window.addEventListener('mousemove', e => {
  if (!isDragging) return;
  rotY  += (e.clientX - lastX) * 0.005;
  lastX  = e.clientX;
});

window.addEventListener('mouseup', () => { isDragging = false; });

// Touch support
canvas.addEventListener('touchstart', e => {
  isDragging = true;
  autoSpin   = false;
  lastX      = e.touches[0].clientX;
}, { passive: true });

canvas.addEventListener('touchmove', e => {
  if (!isDragging) return;
  rotY  += (e.touches[0].clientX - lastX) * 0.005;
  lastX  = e.touches[0].clientX;
}, { passive: true });

canvas.addEventListener('touchend', () => { isDragging = false; });

// ── Kick off ──────────────────────────────────────────────────────────────
tick();

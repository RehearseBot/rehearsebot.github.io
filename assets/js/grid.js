// The page's backdrop after the film: the sandbox floor, a blue grid on near-black running to the horizon. It is drawn
// with the film's last camera (anchors.json camera_end) through the same cover crop as the film's frames, so the film's
// last frame, which shows only this grid, fades into it without a seam. drift (metres) dollies the camera forward a
// little as the reader goes down the page; the grid is redrawn only when the drift has moved.
//
// The film's grid: lines every 0.1 m on the ground plane around (0.45, 0), about 3.5 mm wide, fading linearly with
// the distance from the camera from 1 m to 14 m (scene2.py's horizon_grid); after the film's tone mapping the light
// falls off faster and the far lines blur away, so the page uses 1.05 * fall^1.5, faded again beyond 8 m, fitted to the
// brightness of the last frame's rows.

const CELL = 0.1, ORIGIN = [0.45, 0], WIDTH = 0.0035, NEAR = 1.0, FAR = 14.0;
const COLOR = [16, 124, 188];   // a near line in the film's last frame
const BINS = 28;                // segments are batched by depth, one stroke per bin

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export function initGrid(canvas, cameraEnd, { frameW = 1920, frameH = 1080 } = {}) {
  const ctx = canvas.getContext("2d");
  const fwd0 = norm(sub(cameraEnd.target, cameraEnd.pos));
  const right = norm(cross(fwd0, [0, 0, 1]));
  const up = cross(right, fwd0);
  const ahead = norm([fwd0[0], fwd0[1], 0]);           // the dolly runs level with the floor
  const k = cameraEnd.lens / cameraEnd.sensor;          // focal length over sensor width (Blender: sensor fit = width)
  let drawn = null;

  function size() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    drawn = null;
  }

  function draw(drift = 0) {
    if (!canvas.width || !canvas.height) size();
    const key = `${canvas.width}x${canvas.height}:${drift.toFixed(3)}`;
    if (key === drawn) return;
    drawn = key;
    const W = canvas.width, H = canvas.height;
    // the cover crop of a frameW x frameH film frame, centred (the film's last frames have their point of interest there)
    const s = Math.max(W / frameW, H / frameH), dw = frameW * s, dh = frameH * s, ox = (W - dw) / 2, oy = (H - dh) / 2;
    const fpx = k * dw;
    const pos = [cameraEnd.pos[0] + ahead[0] * drift, cameraEnd.pos[1] + ahead[1] * drift, cameraEnd.pos[2]];
    const proj = (x, y) => {
      const d = sub([x, y, 0], pos), z = dot(d, fwd0);
      return [ox + dw / 2 + fpx * dot(d, right) / z, oy + dh / 2 - fpx * dot(d, up) / z, z, Math.hypot(d[0], d[1], d[2])];
    };
    const bins = Array.from({ length: BINS }, () => new Path2D());
    const binOf = (dist) => Math.min(BINS - 1, Math.max(0, Math.floor(Math.log(dist / 0.5) / Math.log(FAR / 0.5) * BINS)));
    const distOf = (b) => 0.5 * Math.pow(FAR / 0.5, (b + 0.5) / BINS);
    const R = FAR + 1;
    // one family of lines along y (x fixed), one along x (y fixed); each sampled at steps that grow with the distance
    for (const axis of [0, 1]) {
      const c = axis === 0 ? pos[0] : pos[1];
      const o = ORIGIN[axis];
      const first = Math.ceil((c - R - o) / CELL), last = Math.floor((c + R - o) / CELL);
      for (let i = first; i <= last; i++) {
        const u = o + i * CELL;                               // the line's fixed coordinate
        const off = Math.abs(u - c); if (off > R) continue;
        const half = Math.sqrt(R * R - off * off);
        const v0 = axis === 0 ? pos[1] : pos[0];
        const ts = [];
        for (let t = 0, st = 0.12; t < half; t += st, st *= 1.12) { ts.push(v0 + t); if (t > 0) ts.unshift(v0 - t); }
        let prev = null;
        for (const v of ts) {
          const p = axis === 0 ? proj(u, v) : proj(v, u);
          if (prev && p[2] > 0.05 && prev[2] > 0.05) {
            const minx = Math.min(p[0], prev[0]), maxx = Math.max(p[0], prev[0]), miny = Math.min(p[1], prev[1]), maxy = Math.max(p[1], prev[1]);
            if (maxx >= 0 && minx <= W && maxy >= 0 && miny <= H) {
              const dist = (p[3] + prev[3]) / 2;
              if (dist < FAR) { const path = bins[binOf(dist)]; path.moveTo(prev[0], prev[1]); path.lineTo(p[0], p[1]); }
            }
          }
          prev = p;
        }
      }
    }
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = "butt";
    for (let b = 0; b < BINS; b++) {
      const dist = distOf(b), depth = dist * 0.9;
      const fall = Math.min(1, Math.max(0, (FAR - dist) / (FAR - NEAR)));
      let width = WIDTH * fpx / depth, alpha = 1.05 * Math.pow(fall, 1.5) * Math.min(1, Math.max(0, (12.5 - dist) / 4.5));   // fitted to the rendered rows
      if (width < 1) { alpha *= width; width = 1; }         // thinner than a pixel: keep the line's light, spread it
      if (alpha < 0.01) continue;
      ctx.strokeStyle = `rgba(${COLOR[0]}, ${COLOR[1]}, ${COLOR[2]}, ${alpha.toFixed(3)})`;
      ctx.lineWidth = width;
      ctx.stroke(bins[b]);
    }
  }

  size();
  return { draw, size };
}

// The page's packed meshes (written by scripts/recon30/pack.py): one gzip stream of byte planes. Positions in steps of
// 0.05 mm and texture coordinates, column by column, each from the one before it; then the triangles' corners, each as how
// far it lies behind the next unused one.
const STEP = 5e-5;              // metres: a position's unit

// The k-th of n whole numbers whose four bytes lie in four planes.
const whole = (bytes, at, n, k) => (bytes[at + k] | (bytes[at + k + n] << 8) | (bytes[at + k + 2 * n] << 16) | (bytes[at + k + 3 * n] << 24)) >>> 0;

// Columns of steps, each from the number before it, back to numbers.
function sums(bytes, at, columns, rows, put) {
  for (let c = 0; c < columns; c++) {
    for (let r = 0, v = 0; r < rows; r++) {
      const u = whole(bytes, at, columns * rows, c * rows + r);
      v += u & 1 ? -((u + 1) / 2) : u / 2;
      put(r * columns + c, v, c);
    }
  }
}

// A gzipped file, unpacked in the browser: a static host serves it as it is.
export async function unpacked(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return new Response(r.body.pipeThrough(new DecompressionStream("gzip")));
}

// Beans: where each lies, how it is turned and the light on its 42 corners. Each is an ellipsoid of one size and colour:
// two ends of its long axis and five rings of eight corners between them (`beans` in scripts/recon30/things.py).
export async function readBeans(url, meta) {
  const raw = new Uint8Array(await (await unpacked(url)).arrayBuffer()), n = meta.count, unit = [[1, 0, 0]], sides = [];
  for (let a = 1; a < 6; a++) for (let b = 0; b < 8; b++) unit.push([Math.cos(a * Math.PI / 6), Math.sin(a * Math.PI / 6) * Math.cos(b * Math.PI / 4), Math.sin(a * Math.PI / 6) * Math.sin(b * Math.PI / 4)]);
  unit.push([-1, 0, 0]);
  for (let k = 0; k < 8; k++) {
    const m = (k + 1) % 8;
    sides.push(0, 1 + k, 1 + m, 41, 33 + m, 33 + k);
    for (let r = 1; r < 33; r += 8) sides.push(r + k, r + 8 + k, r + 8 + m, r + k, r + 8 + m, r + m);
  }
  const at = new Float32Array(3 * n), signed = new Int8Array(raw.buffer, 12 * n, 4 * n), C = unit.length;
  sums(raw, 0, 3, n, (i, v, c) => { at[i] = meta.low[c] + v * STEP; });
  const position = new Float32Array(3 * C * n), colour = new Uint8Array(3 * C * n), index = new Uint32Array(sides.length * n);
  const own = meta.colour.map((v) => v ** 2.2);
  for (let i = 0; i < n; i++) {
    let [w, x, y, z] = [0, 1, 2, 3].map((c) => signed[c * n + i]);
    const long = Math.hypot(w, x, y, z);
    w /= long; x /= long; y /= long; z /= long;
    for (let c = 0; c < C; c++) {
      const p = unit[c].map((v, k) => v * meta.size[k]), o = 3 * (C * i + c), light = (raw[16 * n + c * n + i] / 255) ** 2.2;
      position[o] = at[3 * i] + (1 - 2 * (y * y + z * z)) * p[0] + 2 * (x * y - w * z) * p[1] + 2 * (x * z + w * y) * p[2];
      position[o + 1] = at[3 * i + 1] + 2 * (x * y + w * z) * p[0] + (1 - 2 * (x * x + z * z)) * p[1] + 2 * (y * z - w * x) * p[2];
      position[o + 2] = at[3 * i + 2] + 2 * (x * z - w * y) * p[0] + 2 * (y * z + w * x) * p[1] + (1 - 2 * (x * x + y * y)) * p[2];
      for (let k = 0; k < 3; k++) colour[o + k] = 255 * (own[k] * light) ** (1 / 2.2);
    }
    index.set(sides.map((s) => s + C * i), sides.length * i);
  }
  return { position, colour, index };
}

export async function readMesh(url, meta) {
  const raw = new Uint8Array(await (await unpacked(url)).arrayBuffer()), n = meta.corners;
  const position = new Float32Array(3 * n), uv = new Float32Array(2 * n), index = new Uint32Array(3 * meta.triangles);
  sums(raw, 0, 3, n, (i, v, c) => { position[i] = meta.low[c] + v * STEP; });
  sums(raw, 12 * n, 2, n, (i, v) => { uv[i] = v / 16384; });
  for (let i = 0, next = 0; i < index.length; i++) {      // how far behind the next unused corner
    const back = whole(raw, 20 * n, index.length, i);
    index[i] = next - back;
    if (!back) next++;
  }
  return { position, uv, index };
}

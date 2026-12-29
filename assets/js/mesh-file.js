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

// Loose grains: where each lies, and its colour in its light.
export async function readGrains(url, meta) {
  const raw = new Uint8Array(await (await unpacked(url)).arrayBuffer()), n = meta.count;
  const position = new Float32Array(3 * n), colour = new Uint8Array(3 * n);
  sums(raw, 0, 3, n, (i, v, c) => { position[i] = meta.low[c] + v * STEP; });
  for (let c = 0; c < 3; c++) for (let r = 0; r < n; r++) colour[3 * r + c] = raw[12 * n + c * n + r];
  return { position, colour };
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

// One reconstruction in 3D, seen through the photo's own camera (its pose and its lens) and turned about the point the
// middle of the photo looks at. Its light is already in its surface (scripts/recon30/light.py), so nothing is lit here.
// Drawn only when something changed.
import * as THREE from "three";

const KEPT = 6;                 // models held on the graphics card
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const STEP = 5e-5;              // metres: a position's unit (scripts/recon30/pack.py)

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

// A plain picture on the surface. Patches of the unfolded surface lie close together in it, so a pixel is taken inside its
// triangle (centroid) and never from a smaller copy than half size: else a patch's neighbor shows along its edge.
const surface = (map, side) => new THREE.ShaderMaterial({
  glslVersion: "300 es", side, uniforms: { map: { value: map } },
  vertexShader: "out vec2 free; centroid out vec2 at; void main() { free = at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `uniform sampler2D map; in vec2 free; centroid in vec2 at; out vec4 shown;
    void main() {
      vec2 size = vec2(textureSize(map, 0)), x = dFdx(free) * size, y = dFdy(free) * size;
      shown = vec4(textureLod(map, at, clamp(0.5 * log2(max(dot(x, x), dot(y, y))), 0.0, 1.0)).rgb, 1.0);
    }`,
});

export function createViewer(canvas, { reducedMotion = false, onHome } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0xffffff, 1);
  const world = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), loader = new THREE.TextureLoader();
  camera.matrixAutoUpdate = false;
  camera.matrixWorldAutoUpdate = false;
  const models = new Map();     // "s01/ours" -> promise of a mesh, the latest used last
  const now = { az: 0, el: 0 }, goal = { az: 0, el: 0 };
  let shown = null, view = null, queued = 0, last = 0, homing = false;

  async function read(scene, method) {
    const base = `assets/data/recon30/${scene.id}/${method}`, meta = scene.built[method];
    const [bytes, map] = await Promise.all([
      fetch(`${base}.bin`).then((r) => { if (!r.ok) throw new Error(`${base}.bin: ${r.status}`); return new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(); }),
      loader.loadAsync(`${base}.webp`),
    ]);
    const raw = new Uint8Array(bytes), n = meta.corners;
    const position = new Float32Array(3 * n), uv = new Float32Array(2 * n), index = new Uint32Array(3 * meta.triangles);
    sums(raw, 0, 3, n, (i, v, c) => { position[i] = meta.low[c] + v * STEP; });
    sums(raw, 12 * n, 2, n, (i, v) => { uv[i] = v / 16384; });
    for (let i = 0, next = 0; i < index.length; i++) {      // how far behind the next unused corner
      const back = whole(raw, 20 * n, index.length, i);
      index[i] = next - back;
      if (!back) next++;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(position, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    // Both sides are drawn, the back of a surface a hair farther away: where the two meet at an outline, the dark
    // underside would else win single pixels.
    const front = new THREE.Mesh(g, surface(map, 0)), back = new THREE.Mesh(g, surface(map, 1));
    Object.assign(back.material, { polygonOffset: true, polygonOffsetFactor: 0.2, polygonOffsetUnits: 8 });
    const model = new THREE.Group().add(front, back);
    model.free = () => { g.dispose(); map.dispose(); front.material.dispose(); back.material.dispose(); };
    return model;
  }

  function load(scene, method) {
    const key = `${scene.id}/${method}`;
    const mesh = models.get(key) || read(scene, method);
    models.delete(key);
    models.set(key, mesh);
    mesh.catch(() => models.delete(key));
    for (const [old, was] of models) {
      if (models.size <= KEPT) break;
      if (old === key) continue;
      models.delete(old);
      was.then((m) => { if (m !== shown) m.free(); }, () => {});
    }
    return mesh;
  }

  function show(scene, mesh) {
    if (shown !== mesh) { if (shown) world.remove(shown); world.add(mesh); shown = mesh; }
    const c = scene.camera, col = (k) => new THREE.Vector3(c[0][k], c[1][k], c[2][k]);
    const right = col(0), down = col(1), ahead = col(2), at = col(3);
    view = {
      scene, right, middle: at.clone().addScaledVector(ahead, scene.depth), rise: Math.asin(clamp(-ahead.z, -1, 1)),
      pose: new THREE.Matrix4().makeBasis(right, down.clone().negate(), ahead.clone().negate()).setPosition(at),
    };
    size();
    request();
  }

  // The photo's lens, over the whole canvas: what is shown of the photo (its frame) lies in the middle, as large as fits.
  function size() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!view || !w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    const [left, top, right, bottom] = view.scene.frame, [fx, fy, cx, cy] = view.scene.K, s = Math.min(w / (right - left), h / (bottom - top));
    const near = view.scene.depth * 0.05, far = view.scene.depth * 40;
    const x = w / 2 + (cx - (left + right) / 2) * s, y = h / 2 + (cy - (top + bottom) / 2) * s;
    camera.projectionMatrix.set(
      (2 * fx * s) / w, 0, 1 - (2 * x) / w, 0,
      0, (2 * fy * s) / h, (2 * y) / h - 1, 0,
      0, 0, -(far + near) / (far - near), (-2 * far * near) / (far - near),
      0, 0, -1, 0);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  }

  const step = new THREE.Matrix4();
  function frame(time) {
    queued = 0;
    const dt = Math.min(0.05, last ? (time - last) / 1000 : 0.016), k = reducedMotion ? 1 : 1 - Math.exp(-dt * (homing ? 6 : 14));
    now.az += (goal.az - now.az) * k;
    now.el += (goal.el - now.el) * k;
    const left = Math.max(Math.abs(goal.az - now.az), Math.abs(goal.el - now.el));
    if (left < 1e-3) Object.assign(now, goal);
    if (view) {
      const { middle: m } = view;
      camera.matrix.makeTranslation(m.x, m.y, m.z)
        .multiply(step.makeRotationZ(now.az)).multiply(step.makeRotationAxis(view.right, -now.el))
        .multiply(step.makeTranslation(-m.x, -m.y, -m.z)).multiply(view.pose);
      camera.matrixWorld.copy(camera.matrix);
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
      renderer.render(world, camera);
    }
    if (left >= 1e-3) { last = time; request(); return; }
    last = 0;
    if (homing) { homing = false; onHome?.(); }
  }
  const request = () => { if (!queued) queued = requestAnimationFrame(frame); };
  new ResizeObserver(() => { size(); request(); }).observe(canvas);

  return {
    load, show, now, goal,
    turn(az, el) {
      homing = false;
      goal.az += az;
      const rise = view ? view.rise : 0.7;
      goal.el = clamp(goal.el + el, 0.05 - rise, 1.54 - rise);
      request();
    },
    home() {
      now.az = Math.atan2(Math.sin(now.az), Math.cos(now.az));   // the short way round
      Object.assign(goal, { az: 0, el: 0 });
      homing = true;
      request();
    },
  };
}

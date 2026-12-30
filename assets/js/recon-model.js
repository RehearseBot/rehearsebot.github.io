// One reconstruction in 3D, seen through the photo's own camera (its pose and its lens) and turned about the point the
// middle of the photo looks at. Its light is already in its surface (scripts/recon30/light.py), so nothing is lit here.
// Drawn only when something changed.
import { fileAt } from "./files.js";
import * as THREE from "three";
import { readBeans, readMesh } from "./mesh-file.js";

const KEPT = 6;                 // models held on the graphics card
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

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

// Beans, their light already in their corners' colours.
const beans = () => new THREE.ShaderMaterial({
  glslVersion: "300 es",
  vertexShader: "in vec3 colour; out vec3 own; void main() { own = colour; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: "in vec3 own; out vec4 shown; void main() { shown = vec4(own, 1.0); }",
});

export function createViewer(canvas, { folder = "recon30", reducedMotion = false, onHome } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0xffffff, 1);
  const world = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), loader = new THREE.TextureLoader();
  camera.matrixAutoUpdate = false;
  camera.matrixWorldAutoUpdate = false;
  const models = new Map();     // "s01/ours" -> promise of a mesh, the latest used last
  const now = { az: 0, el: 0, open: 0 }, goal = { az: 0, el: 0, open: 0 };   // how far it is turned, and how far its drawers are open
  let shown = null, view = null, queued = 0, last = 0, homing = false;

  async function read(scene, method) {
    const base = `assets/data/${folder}/${scene.id}/${method}`, meta = scene.built[method];
    const [{ position, uv, index }, map, loose] = await Promise.all([readMesh(fileAt(`${base}.bin`), meta), loader.loadAsync(fileAt(`${base}.webp`)), meta.grains && readBeans(fileAt(`${base}_grains.bin`), meta.grains)]);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(position, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    // Both sides are drawn, the back of a surface a hair farther away: where the two meet at an outline, the dark
    // underside would else win single pixels.
    const front = surface(map, 0), back = surface(map, 1), model = new THREE.Group();
    Object.assign(back, { polygonOffset: true, polygonOffsetFactor: 0.2, polygonOffsetUnits: 8 });
    // The parts that move lie at the end of the triangles, each drawn by itself over the same corners.
    const moves = meta.moves || [], own = [g];
    for (const m of [{ from: 0, to: moves[0]?.from ?? meta.triangles }, ...moves]) {
      const part = m.along ? new THREE.BufferGeometry() : g, held = new THREE.Group();
      if (m.along) { own.push(part); part.setIndex(g.index); for (const k of ["position", "uv"]) part.setAttribute(k, g.getAttribute(k)); }
      part.setDrawRange(3 * m.from, 3 * (m.to - m.from));
      for (const material of [front, back]) held.add(Object.assign(new THREE.Mesh(part, material), { frustumCulled: false }));
      held.along = m.along;
      model.add(held);
    }
    if (loose) {
      const heap = new THREE.BufferGeometry(), one = beans();
      heap.setAttribute("position", new THREE.BufferAttribute(loose.position, 3));
      heap.setAttribute("colour", new THREE.BufferAttribute(loose.colour, 3, true));
      heap.setIndex(new THREE.BufferAttribute(loose.index, 1));
      own.push(heap, one);
      model.add(Object.assign(new THREE.Mesh(heap, one), { frustumCulled: false }));
    }
    model.free = () => { for (const x of [...own, map, front, back]) x.dispose(); };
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
      scene, right, back: scene.stand?.back ?? 1, up: scene.stand?.rise ?? 0, middle: at.clone().addScaledVector(ahead, scene.depth), rise: Math.asin(clamp(-ahead.z, -1, 1)),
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
    now.open += (goal.open - now.open) * (reducedMotion ? 1 : 1 - Math.exp(-dt * 6));
    for (const part of shown?.children || []) if (part.along) part.position.fromArray(part.along).multiplyScalar(now.open);
    const left = Math.max(Math.abs(goal.az - now.az), Math.abs(goal.el - now.el), Math.abs(goal.open - now.open));
    if (left < 1e-3) Object.assign(now, goal);
    if (view) {
      // a scene with much around its photo (`stand`): the camera steps back and looks higher as the view leaves the photo's;
      // and with drawers (`near`): it comes close to them as they open
      const near = view.scene.near, m = near ? view.middle.clone().lerp(new THREE.Vector3(...near.at), now.open) : view.middle, back = near ? view.back + (near.back - view.back) * now.open : view.back;
      const x = Math.min(1, Math.hypot(now.az, now.el) / 0.7), away = x * x * (3 - 2 * x);
      camera.matrix.makeTranslation(m.x, m.y, m.z + away * view.up * (1 - (near ? now.open : 0)))
        .multiply(step.makeRotationZ(now.az)).multiply(step.makeRotationAxis(view.right, -now.el))
        .multiply(step.makeTranslation(-m.x, -m.y, -m.z)).multiply(view.pose)
        .multiply(step.makeTranslation(0, 0, away * (back - 1) * view.scene.depth));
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
    open(far) { goal.open = far; request(); },      // the drawers: 0 shut, as in the photo, 1 open
    home() {
      now.az = Math.atan2(Math.sin(now.az), Math.cos(now.az));   // the short way round
      Object.assign(goal, { az: 0, el: 0, open: 0 });
      homing = true;
      request();
    },
  };
}

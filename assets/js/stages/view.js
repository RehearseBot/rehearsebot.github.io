// A small live 3D view: one renderer on one canvas, drawn only when something changed and only while on screen. Dragging
// the canvas turns the view; a stage can claim a drag first, to move what is under the pointer.
import * as THREE from "three";

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// A floor of grid lines at height z, faded by the scene's fog.
export function floorGrid(z, half = 4, step = 0.25, centre = [0, 0]) {
  const points = [];
  for (let d = -half; d <= half + 1e-6; d += step) {
    points.push(centre[0] + d, centre[1] - half, z, centre[0] + d, centre[1] + half, z);
    points.push(centre[0] - half, centre[1] + d, z, centre[0] + half, centre[1] + d, z);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  return new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0x6cb4f0, transparent: true, opacity: 0.2 }));
}

export function createView(canvas, { target, distance, azimuth, elevation, fov = 30, fog = [2, 7], reducedMotion = false }) {
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(pixelRatio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const background = new THREE.Color("#0f2d4f");
  const scene = new THREE.Scene();
  scene.background = background;
  scene.fog = new THREE.Fog(background, fog[0], fog[1]);
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.02, 40);
  camera.up.set(0, 0, 1);

  const now = { azimuth, elevation, distance, target: new THREE.Vector3(...target) };
  const goal = { azimuth, elevation, distance, target: now.target.clone() };
  const ticks = new Set(); // each returns true while it still has frames to draw
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let onScreen = false;
  let queued = 0;
  let last = 0;

  function place() {
    const c = Math.cos(now.elevation);
    camera.position.set(
      now.target.x + now.distance * c * Math.cos(now.azimuth),
      now.target.y + now.distance * c * Math.sin(now.azimuth),
      now.target.z + now.distance * Math.sin(now.elevation),
    );
    camera.lookAt(now.target);
  }
  function settle(dt) {
    const k = reducedMotion ? 1 : 1 - Math.exp(-dt * 7);
    let moving = false;
    for (const key of ["azimuth", "elevation", "distance"]) {
      const d = goal[key] - now[key];
      now[key] += d * k;
      if (Math.abs(d) > 1e-4) moving = true;
    }
    const gap = now.target.distanceTo(goal.target);
    now.target.lerp(goal.target, k);
    return moving || gap > 1e-4;
  }
  function frame(time) {
    queued = 0;
    const dt = Math.min(0.05, last ? (time - last) / 1000 : 0.016);
    last = time;
    let again = settle(dt);
    for (const tick of ticks) if (tick(dt)) again = true;
    place();
    renderer.render(scene, camera);
    if (again) request(); else last = 0;
  }
  function request() {
    if (onScreen && !queued) queued = requestAnimationFrame(frame);
  }

  function ndc(e) {
    const r = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    return pointer;
  }
  const view = {
    scene, camera, canvas, goal, request,
    onGrab: null, onDragTo: null, onDrop: null, onHover: null, wouldGrab: null, // a stage's hooks
    addTick(tick) { ticks.add(tick); request(); },
    removeTick(tick) { ticks.delete(tick); },
    look({ target: t, distance: d, azimuth: a, elevation: e } = {}) {
      if (t) goal.target.set(...t);
      if (d !== undefined) goal.distance = d;
      if (a !== undefined) goal.azimuth = a;
      if (e !== undefined) goal.elevation = e;
      request();
    },
    jump() {
      now.azimuth = goal.azimuth; now.elevation = goal.elevation; now.distance = goal.distance; now.target.copy(goal.target);
      request();
    },
    hit(e, objects) {
      ray.setFromCamera(ndc(e), camera);
      return ray.intersectObjects(objects, false)[0] || null;
    },
    onPlane(e, plane, into) {
      ray.setFromCamera(ndc(e), camera);
      return ray.ray.intersectPlane(plane, into);
    },
  };

  let grab = null;
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    grab = view.onGrab?.(e) ? { stage: true } : { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add("is-grabbing");
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!grab) { view.onHover?.(e); return; }
    if (grab.stage) { view.onDragTo?.(e); return; }
    goal.azimuth -= (e.clientX - grab.x) * 0.006;
    goal.elevation = clamp(goal.elevation + (e.clientY - grab.y) * 0.004, 0.08, 1.45);
    grab.x = e.clientX;
    grab.y = e.clientY;
    request();
  });
  const release = () => {
    if (grab?.stage) view.onDrop?.();
    grab = null;
    canvas.classList.remove("is-grabbing");
  };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("pointerleave", () => { if (!grab) view.onHover?.(null); });
  // A finger on an object moves it; anywhere else the page keeps scrolling.
  canvas.addEventListener("touchstart", (e) => {
    if (view.wouldGrab?.(e.touches[0])) e.preventDefault();
  }, { passive: false });
  canvas.addEventListener("keydown", (e) => {
    const turn = { ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key];
    if (!turn) return;
    e.preventDefault();
    goal.azimuth += turn[0];
    goal.elevation = clamp(goal.elevation + turn[1], 0.08, 1.45);
    request();
  });

  new ResizeObserver(() => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    request();
  }).observe(canvas);
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    if (onScreen) request();
  }).observe(canvas);
  place();
  return view;
}

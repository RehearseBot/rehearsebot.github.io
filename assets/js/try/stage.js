// The demo's stage: one canvas over the whole window that holds two worlds, the sandbox and the real side, seen from one camera.
// While a grasp is set the sandbox has all of it; a release slides the real side in. Things are chosen in the scene, and the
// blue hand is moved and turned there. Drawn only when something changed.
import { fileAt } from "../files.js";
import * as THREE from "three";
import { readMesh } from "../mesh-file.js";

const file = (name) => new URL(fileAt(`assets/data/try/${name}`), new URL("../../../", import.meta.url)).href, FOV = 34, CREASE = 0.6;
const BLUE = 0x3aa0f5, ORANGE = 0xf08a2c, RED = 0xd8271c;
const FLOOR = -0.34;            // metres: the ground under the table's top
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (t) => t * t * (3 - 2 * t);

async function loadSet(name, meta) {
  const [{ position, uv, index }, map] = await Promise.all([readMesh(file(`${name}.bin`), meta), new THREE.TextureLoader().loadAsync(file(`${name}.webp`))]);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const shapes = {};
  for (const [body, [from, count]] of Object.entries(meta.parts)) {
    const p = new Float32Array(9 * count), t = new Float32Array(6 * count);
    for (let i = 0; i < 3 * count; i++) {
      const c = index[3 * from + i];
      p.set(position.subarray(3 * c, 3 * c + 3), 3 * i);
      t.set(uv.subarray(2 * c, 2 * c + 2), 2 * i);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(t, 2));
    shapes[body] = THREE.toCreasedNormals(g, CREASE);
  }
  return { shapes, map, gain: meta.gain };
}

// The ground: a grid that fades with distance, blue under the sandbox, warm and unruled under the real side, and the table's shade.
function ground(side) {
  const sandbox = side === "sandbox";
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { line: { value: new THREE.Color(sandbox ? 0x2f86cf : 0xb08a66) }, much: { value: sandbox ? 0.5 : 0 } },
    vertexShader: "varying vec2 at; void main() { at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform vec3 line; uniform float much; varying vec2 at;
      void main() {
        vec2 cell = at / 0.25, d = abs(fract(cell - 0.5) - 0.5) / fwidth(cell);
        float grid = (1.0 - min(min(d.x, d.y), 1.0)) * much * smoothstep(3.0, 0.5, length(at));
        vec2 t = at / vec2(0.72, 0.86);
        float shade = 0.30 * smoothstep(1.25, 0.35, length(t));
        gl_FragColor = vec4(mix(line, vec3(0.10, 0.16, 0.24), shade / max(shade + grid, 1e-4)), max(grid, shade));
      }`,
  }));
  mesh.position.set(0.3, 0, FLOOR);
  mesh.renderOrder = -1;
  return mesh;
}

export async function createStage(canvas, about, { reducedMotion = false } = {}) {
  const listed = await fetch(file("parts.json")).then((r) => { if (!r.ok) throw new Error(`parts.json: ${r.status}`); return r.json(); });
  const [arm, ...both] = await Promise.all(["panda", "sandbox", "libero"].map((n) => loadSet(n, listed[n]))), sets = { sandbox: both[0], libero: both[1] };
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0xffffff, 0);
  renderer.autoClear = false;

  // ---- what is seen, and from where ----
  const at = new THREE.Vector3(0.33, 0.05, 0.25), first = { az: -0.46, el: 0.43, far: 1 }, now = { ...first, split: 0 }, goal = { ...now };
  let queued = 0, last = 0, moves = 0;
  const inset = { top: 0, bottom: 0, right: 0 };
  function frame(time) {
    queued = 0;
    const dt = Math.min(0.05, last ? (time - last) / 1000 : 0.016), k = reducedMotion ? 1 : 1 - Math.exp(-dt * 12), s = reducedMotion ? 1 : 1 - Math.exp(-dt * 6);
    let rest = 0;
    for (const n of Object.keys(now)) { const by = goal[n] - now[n]; now[n] = Math.abs(by) < 4e-4 ? goal[n] : now[n] + by * (n === "split" || moves > 0 ? s : k); rest = Math.max(rest, Math.abs(goal[n] - now[n])); }
    moves = Math.max(0, moves - dt);
    draw();
    stage.onframe?.(now.split);
    if (rest) { last = time; ask(); } else last = 0;
  }
  const ask = () => { if (!queued) queued = requestAnimationFrame(frame); };
  const upright = () => canvas.clientHeight > canvas.clientWidth;      // a phone held upright: the worlds one above the other
  function place(side) {        // a world's part of the window, in CSS pixels from its top left
    const W = canvas.clientWidth, H = canvas.clientHeight, s = now.split;
    if (upright()) return side === "sandbox" ? { x: 0, y: 0, w: W, h: H * (1 - s) } : { x: 0, y: H * (1 - s), w: W, h: H * s };
    return side === "sandbox" ? { x: 0, y: 0, w: W * (1 - s), h: H } : { x: W * (1 - s), y: 0, w: W * s, h: H };
  }
  function look(world, p) {
    const { camera } = world, up = upright(), room = up && world.side === "sandbox" ? { top: inset.top, bottom: inset.bottom * Math.max(0, 1 - 2 * now.split) } : inset;
    const h = Math.max(120, p.h - room.top - room.bottom), aspect = p.w / h;
    const far = Math.max(1.62, 1.62 / aspect) * (up ? 1 : 1 + 0.26 * now.split) * now.far * (p.h / h), c = Math.cos(now.el);
    camera.fov = FOV;
    camera.aspect = p.w / p.h;
    camera.position.set(at.x + far * c * Math.cos(now.az), at.y + far * c * Math.sin(now.az), at.z + far * Math.sin(now.el));
    camera.up.set(0, 0, 1);
    camera.lookAt(at);
    camera.setViewOffset(p.w, p.h, up ? 0 : 0.25 * inset.right * Math.max(0, 1 - 2 * now.split) - 0.2 * now.split * p.w, (room.bottom - room.top) / 2, p.w, p.h);      // alone, a little to the left, clear of the program; beside each other, each to the right, clear of its name
    camera.updateMatrixWorld();
  }
  function draw() {
    const H = canvas.clientHeight;
    renderer.setScissorTest(false);
    renderer.clear();
    renderer.setScissorTest(true);
    for (const world of Object.values(worlds)) {
      const p = place(world.side);
      if (p.w < 2 || p.h < 2) continue;
      look(world, p);
      renderer.setViewport(p.x, H - p.y - p.h, p.w, p.h);
      renderer.setScissor(p.x, H - p.y - p.h, p.w, p.h);
      renderer.render(world.scene, world.camera);
    }
  }

  // ---- a world ----
  function build(side) {
    const things = sets[side], { bodies, named, rest } = about[side], keyOf = Object.fromEntries(Object.entries(named).map(([k, b]) => [b, k]));
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 20);
    const sun = new THREE.DirectionalLight(0xfff6ea, 2.7), sky = new THREE.HemisphereLight(0xffffff, 0xb4b9c2, 1.75), back = new THREE.DirectionalLight(0xdcebff, 0.7);
    sun.position.set(0.9, -0.9, 2.2);
    sun.target.position.set(0.4, 0, 0);
    back.position.set(-1.6, 1.2, 1.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -0.9, right: 0.9, top: 0.9, bottom: -0.9, near: 0.5, far: 4.5 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.004;
    scene.add(sun, sun.target, sky, back, ground(side));
    const metal = new THREE.MeshStandardMaterial({ map: arm.map, metalness: 0, roughness: 0.42 }), byKey = {};
    const moving = bodies.map((name) => {
      const set = arm.shapes[name] ? arm : things.shapes[name] ? things : null;
      if (!set) return null;
      let matter = metal;
      if (set !== arm) { matter = new THREE.MeshStandardMaterial({ map: set.map, metalness: 0, roughness: 0.82, side: THREE.DoubleSide }); matter.color.setScalar(set.gain); }
      const mesh = new THREE.Mesh(set.shapes[name], matter);
      mesh.castShadow = !/table/.test(name);
      mesh.receiveShadow = true;
      mesh.userData.key = keyOf[name];
      if (keyOf[name]) byKey[keyOf[name]] = mesh;
      scene.add(mesh);
      return mesh;
    });
    const marks = new THREE.Group(), path = new THREE.Group(), a = new THREE.Quaternion(), b = new THREE.Quaternion(), n = 7 * bodies.length, hand = 7 * bodies.indexOf("gripper0_right_gripper");
    scene.add(marks, path);
    const empty = (group) => { for (const c of [...group.children]) { group.remove(c); c.traverse?.((o) => { o.material?.dispose(); if (o.userData.own) o.geometry.dispose(); }); } };
    const world = {
      side, scene, camera, byKey, table: moving.filter((m) => m && !m.userData.key),
      // the pose between two frames of a run: numbers holds 7 for each body (place, then w x y z)
      pose(numbers = rest, from = 0, to = from, share = 0) {
        moving.forEach((mesh, i) => {
          if (!mesh) return;
          const p = from * n + 7 * i, q = to * n + 7 * i, mix = (k) => numbers[p + k] + (numbers[q + k] - numbers[p + k]) * share;
          mesh.position.set(mix(0), mix(1), mix(2));
          mesh.quaternion.copy(a.set(numbers[p + 4], numbers[p + 5], numbers[p + 6], numbers[p + 3])).slerp(b.set(numbers[q + 4], numbers[q + 5], numbers[q + 6], numbers[q + 3]), share);
        });
        ask();
      },
      // The way of the fingertips through a run, drawn as far as it has come: way(run) lays it, along(frame) shows it.
      way(run) {
        empty(path);
        world.along = () => {};
        if (!run) return ask();
        const points = [], share = [0], turn = new THREE.Quaternion(), tip = new THREE.Vector3();
        for (let f = 0; f < run.count; f += 4) {
          const i = f * n + hand, r = run.frames;
          tip.set(0, 0, 0.097).applyQuaternion(turn.set(r[i + 4], r[i + 5], r[i + 6], r[i + 3])).add(new THREE.Vector3(r[i], r[i + 1], r[i + 2]));
          const far = points.length ? tip.distanceTo(points[points.length - 1]) : 1;
          if (far > 0.004) points.push(tip.clone());
          share.push(points.length);
        }
        if (points.length < 4) return ask();
        const curve = new THREE.CatmullRomCurve3(points), long = [0];
        points.forEach((p, i) => { if (i) long.push(long[i - 1] + p.distanceTo(points[i - 1])); });
        const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 3 * points.length, 0.0024, 6), new THREE.MeshBasicMaterial({ color: side === "sandbox" ? BLUE : ORANGE, transparent: true, opacity: 0.85 }));
        const pieces = tube.geometry.index.count / 36 | 0;
        tube.userData.own = true;
        path.add(tube);
        world.along = (f) => { const p = clamp(share[Math.min(share.length - 1, Math.floor(f / 4) + 1)] - 1, 0, points.length - 1); tube.geometry.setDrawRange(0, Math.round((pieces * long[p]) / long[long.length - 1]) * 36); };
        ask();
      },
      along() {},
      // Where a thing ended, drawn through whatever hides it: blue as the sandbox had it, orange as it came out here.
      ends(list) {              // [{ side, body, numbers }]
        empty(marks);
        for (const { side: from, body, numbers } of list) {
          const g = sets[from].shapes[body], colour = from === "sandbox" ? BLUE : ORANGE, see = { transparent: true, depthTest: false }, one = new THREE.Group(), lines = new THREE.LineSegments(new THREE.EdgesGeometry(g, 38), new THREE.LineBasicMaterial({ color: colour, opacity: 0.95, ...see }));
          lines.userData.own = true;
          one.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: colour, opacity: 0.42, ...see })), lines);
          one.position.set(numbers[0], numbers[1], numbers[2]);
          one.quaternion.set(numbers[4], numbers[5], numbers[6], numbers[3]);
          one.children.forEach((c) => { c.renderOrder = 4; });
          marks.add(one);
        }
        ask();
      },
      tint(key, colour, much) { const m = byKey[key]?.material; if (m) { m.emissive.setHex(colour); m.emissiveIntensity = much; ask(); } },
      blame(key) { for (const k of Object.keys(byKey)) world.tint(k, RED, k === key ? 0.62 : 0); },
    };
    world.pose();
    return world;
  }
  const worlds = { sandbox: build("sandbox"), libero: build("libero") };

  // ---- the blue hand: where the program would close it, with a ring to turn it by ----
  const ghost = new THREE.Group(), held = new THREE.Group(), tint = new THREE.MeshStandardMaterial({ color: 0x2f96f0, emissive: 0x0b4f91, emissiveIntensity: 0.55, roughness: 0.5, transparent: true, opacity: 0.78, depthWrite: false }), edge = new THREE.LineBasicMaterial({ color: 0x0c4a85, transparent: true, opacity: 0.55 });
  const nearest = new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const parts = ["gripper0_right_gripper", "gripper0_leftfinger", "gripper0_rightfinger"].map((name) => {
    const one = new THREE.Group(), layers = [new THREE.Mesh(arm.shapes[name], nearest), new THREE.Mesh(arm.shapes[name], tint), new THREE.LineSegments(new THREE.EdgesGeometry(arm.shapes[name], 38), edge)];
    layers.forEach((l, i) => { l.renderOrder = i + 1; });
    return one.add(...layers);
  });
  parts.slice(1).forEach((f, i) => { f.position.set(i ? 0.04 : -0.04, 0, 0.0524); f.quaternion.set(0, 0, Math.SQRT1_2, Math.SQRT1_2); });
  held.add(...parts);
  const R = 0.138, HIGH = 0.085, see = { transparent: true, depthTest: false, side: THREE.DoubleSide };
  const ring = new THREE.Mesh(new THREE.RingGeometry(R - 0.0035, R + 0.0035, 72), new THREE.MeshBasicMaterial({ color: BLUE, opacity: 0.75, ...see }));
  const knobs = [0, Math.PI].map((t) => { const k = new THREE.Mesh(new THREE.SphereGeometry(0.0115, 20, 14), new THREE.MeshBasicMaterial({ color: 0x1c66a8, transparent: true, depthTest: false })); k.position.set(R * Math.cos(t), R * Math.sin(t), 0); k.renderOrder = 6; return k; });
  ring.renderOrder = 5;
  const dial = new THREE.Group().add(ring, ...knobs), drop = new THREE.Mesh(new THREE.RingGeometry(0.012, 0.0145, 40), new THREE.MeshBasicMaterial({ color: BLUE, opacity: 0.9, ...see }));
  drop.renderOrder = 5;
  ghost.add(held, dial);
  ghost.visible = false;
  worlds.sandbox.scene.add(ghost);
  const tip = new THREE.Vector3();
  let yawNow = 0;
  function hand(p, yaw = 0) {
    ghost.visible = Boolean(p);
    if (p) {
      tip.set(...p);
      yawNow = yaw;
      const c = Math.cos(yaw), s = Math.sin(yaw), m = new THREE.Matrix4().set(s, c, 0, 0, c, -s, 0, 0, 0, 0, -1, 0.097, 0, 0, 0, 1);
      m.decompose(held.position, held.quaternion, held.scale);
      dial.position.set(0, 0, HIGH);
      dial.rotation.set(0, 0, Math.PI / 2 - yaw);
      ghost.position.copy(tip);
    }
    ask();
  }

  // ---- the pointer: turn the scene, choose a thing, move the hand, turn it ----
  const ray = new THREE.Raycaster(), spot = new THREE.Vector2(), hit = new THREE.Vector3(), plane = new THREE.Plane(), on = new Map();
  let grab = null, over = null, free = false;
  const where = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  function aim(e, side) {
    const { x, y } = where(e), p = place(side);
    spot.set(((x - p.x) / p.w) * 2 - 1, 1 - ((y - p.y) / p.h) * 2);
    ray.setFromCamera(spot, worlds[side].camera);
  }
  const sideAt = (e) => { const { x, y } = where(e), p = place("libero"); return x >= p.x && y >= p.y && p.w > 2 && p.h > 2 ? "libero" : "sandbox"; };
  const ends = { x: new THREE.Vector3(), k: new THREE.Vector3() };
  function find(e) {
    if (sideAt(e) !== "sandbox" || !free) return null;
    aim(e, "sandbox");
    if (ghost.visible) {
      const touch = e.pointerType === "touch" ? 30 : 17, { x, y } = where(e), p = place("sandbox");      // near a knob or the ring, on the screen
      let ringed = false;
      for (let i = 0; i < 40; i++) {
        const t = (i / 40) * 2 * Math.PI + dial.rotation.z;
        ends.k.set(tip.x + R * Math.cos(t), tip.y + R * Math.sin(t), tip.z + HIGH).project(worlds.sandbox.camera);
        const far = Math.hypot(p.x + ((ends.k.x + 1) / 2) * p.w - x, p.y + ((1 - ends.k.y) / 2) * p.h - y);
        if (i % 20 === 0 && far < touch) return { kind: "ring" };
        ringed ||= far < touch * 0.55;
      }
      if (ray.intersectObjects(parts.map((g) => g.children[1]), false).length) return { kind: "hand" };
      if (ringed) return { kind: "ring" };
    }
    const first = ray.intersectObjects([...Object.values(worlds.sandbox.byKey), ...worlds.sandbox.table], false)[0], key = first?.object.userData.key;
    return key && key !== "basket" ? { kind: "thing", key } : null;
  }
  function turnTo(e) {
    aim(e, "sandbox");
    plane.setFromNormalAndCoplanarPoint(ends.x.set(0, 0, 1), ends.k.set(tip.x, tip.y, tip.z + HIGH));
    return ray.ray.intersectPlane(plane, hit) ? Math.atan2(hit.y - tip.y, hit.x - tip.x) : null;
  }
  function lift(e) {            // the pointer on the upright plane the hand is moved in, across the table and up
    aim(e, "sandbox");
    plane.setFromNormalAndCoplanarPoint(ends.x.set(1, 0, 0), tip);
    if (Math.abs(ray.ray.direction.x) < 0.25 || !ray.ray.intersectPlane(plane, hit)) return null;
    return { y: hit.y, z: hit.z };
  }
  function light(next) {
    const same = next?.kind === over?.kind && next?.key === over?.key;
    if (same) return;
    if (over?.kind === "thing") worlds.sandbox.tint(over.key, 0x000000, 0);
    if (next?.kind === "thing") worlds.sandbox.tint(next.key, BLUE, 0.28);
    over = next;
    ring.material.opacity = next?.kind === "ring" ? 1 : 0.75;
    tint.opacity = next?.kind === "hand" ? 0.95 : 0.78;
    canvas.style.cursor = next ? (next.kind === "thing" ? "pointer" : next.kind === "ring" ? "ew-resize" : "move") : "";
    stage.onhover?.(next);
    ask();
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    canvas.setPointerCapture(e.pointerId);
    on.set(e.pointerId, where(e));
    if (on.size === 2) { const [a, b] = [...on.values()]; grab = { kind: "pinch", far: Math.hypot(a.x - b.x, a.y - b.y), from: goal.far }; return; }
    const got = find(e);
    grab = { ...(got || { kind: "scene" }), id: e.pointerId, ...where(e), moved: 0 };
    if (got?.kind === "ring") grab.from = { angle: turnTo(e), yaw: yawNow };
    if (got?.kind === "hand") grab.from = { ...lift(e), tip: tip.clone() };
    light(got);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (on.has(e.pointerId)) on.set(e.pointerId, where(e));
    if (!grab) { if (e.pointerType === "mouse") light(find(e)); return; }
    if (grab.kind === "pinch") { const [a, b] = [...on.values()]; if (b) { goal.far = clamp((grab.from * grab.far) / Math.hypot(a.x - b.x, a.y - b.y), 0.55, 1.5); ask(); } return; }
    if (e.pointerId !== grab.id) return;
    const { x, y } = where(e), dx = x - grab.x, dy = y - grab.y;
    grab.moved += Math.hypot(dx, dy);
    if (grab.kind === "ring") { const t = turnTo(e); if (t !== null && grab.from.angle !== null) stage.onturn?.(grab.from.yaw - Math.atan2(Math.sin(t - grab.from.angle), Math.cos(t - grab.from.angle))); }
    else if (grab.kind === "hand") { const p = lift(e); if (p && grab.from.y !== undefined) stage.onmove?.(grab.from.tip.y + p.y - grab.from.y, grab.from.tip.z + p.z - grab.from.z); }
    else if (grab.kind === "scene" || grab.moved > 6) { turn(-dx * 0.0052, dy * 0.0042); }
    Object.assign(grab, { x, y });
  });
  for (const type of ["pointerup", "pointercancel"]) canvas.addEventListener(type, (e) => {
    on.delete(e.pointerId);
    if (type === "pointerup" && grab?.kind === "thing" && grab.moved <= 6) stage.onpick?.(grab.key);
    grab = null;
    if (e.pointerType !== "mouse") light(null);
  });
  canvas.addEventListener("pointerleave", () => { if (!grab) light(null); });
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); goal.far = clamp(goal.far * Math.exp(e.deltaY * 0.0012), 0.55, 1.5); ask(); }, { passive: false });
  canvas.addEventListener("dblclick", () => home());
  canvas.addEventListener("keydown", (e) => {
    const by = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key];
    if (by) { e.preventDefault(); turn(...by); }
  });
  function turn(az, el) { goal.az += az; goal.el = clamp(goal.el + el, 0.08, 1.45); ask(); }
  function home() { Object.assign(goal, first); ask(); }

  function size() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    draw();
    stage.onframe?.(now.split);
  }
  const stage = {
    worlds, hand, now, goal, home, turn, upright, ask,
    // side by side in halves; one above the other so that what the controls leave free of each is alike
    half() { const H = canvas.clientHeight; return upright() ? (H + inset.bottom) / (2 * H) : 0.5; },
    split(share, at = false) { goal.split = share; if (at || reducedMotion) now.split = share; ask(); },
    free(yes) { free = yes; if (!yes) light(null); },
    inset(top, bottom, right = 0) { Object.assign(inset, { top, bottom, right }); ask(); },
    enter() { if (reducedMotion) return ask(); Object.assign(now, { az: first.az - 0.75, el: 0.95, far: 1.45 }); moves = 2.5; ask(); },      // the first look: a slow way in
    // where a point of the sandbox lies in the window, for words beside it
    screen(p) { const r = place("sandbox"); ends.k.set(...p).project(worlds.sandbox.camera); return { x: r.x + ((ends.k.x + 1) / 2) * r.w, y: r.y + ((1 - ends.k.y) / 2) * r.h }; },
    size,
  };
  new ResizeObserver(size).observe(canvas);
  size();
  return stage;
}

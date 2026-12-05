// The physical sandbox: the twenty scenes of the paper's reconstruction table, one list. Each scene shows the
// simulator's camera and the sandbox rendered from the same camera under one seam (assets/data/recon_eval.json); the
// eleven scenes the page also has as meshes (assets/data/worlds, written by the Reconstructor for the same tasks) can be
// turned in 3D. Its scores sit under it, beside SAM 3D alone's.

const WORLD = {
  put_bottles_into_dustbin: "bottles", classify_objects: "sort", classify_objects_by_language: "language", fill_pen_holder: "pens",
  deposit_coin: "coin", FoodPacking1CansTask: "food", RedItemsInBinTask: "red", BananaInBowlTask: "banana",
  RecycleCartonsVerticalCrateTask: "recycle", MustardInLeftBinTask: "mustard", PutTwoMugsOnShelfTask: "mugs",
};
const BARS = [
  ["ari", "ARI", 1, true, 2, ""],
  ["ospa10", "OSPA@10", 10, false, 1, " cm"],
  ["f1_10", "F1@10", 1, true, 2, ""],
];
const linear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

export async function initSandbox(root, { reducedMotion = false } = {}) {
  const data = await fetch("assets/data/recon_eval.json").then((r) => r.json());
  const scenes = new Map(data.scenes.map((s) => [s.task, s]));
  const state = { task: "FoodPacking1CansTask", builder: "ours", cams: "3", mode: "3d" };
  const view = root.querySelector(".sbx-view");
  const pair = root.querySelector("[data-sbx-pair]");
  const real = pair.querySelector(".pair-real");
  const sim = pair.querySelector(".pair-sim");
  const range = pair.querySelector("input");
  const scores = root.querySelector("[data-sbx-scores]");
  const list = root.querySelector("[data-sbx-list]");
  const box3d = root.querySelector("[data-sbx-3d]");
  const key = () => (state.builder === "sam3d" ? "sam3d" : `astra/${state.cams}`);
  const has = (task, k = key()) => Boolean(scenes.get(task)?.variants[k]);

  for (const env of ["RoboLab", "RoboDojo"]) {
    const group = document.createElement("div");
    group.innerHTML = `<h3>${env}</h3>`;
    for (const s of data.scenes.filter((x) => x.env === env)) {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.task = s.task;
      b.innerHTML = `<span>${s.name}</span>${WORLD[s.task] ? "<small>3D</small>" : ""}`;
      b.addEventListener("click", () => { state.task = s.task; if (!WORLD[s.task]) state.mode = "seam"; render(); });
      group.append(b);
    }
    list.append(group);
  }

  const setSeam = (v) => { pair.style.setProperty("--seam", `${v}%`); range.value = String(v); };
  range.addEventListener("input", () => setSeam(Number(range.value)));
  let sweepFrame = 0;
  function sweep() {
    if (reducedMotion || state.mode !== "seam") return;
    cancelAnimationFrame(sweepFrame);
    const t0 = performance.now();
    const ease = (x) => 0.5 - Math.cos(Math.PI * x) / 2;
    const step = (now) => {
      const t = Math.min(1, (now - t0) / 1300);
      setSeam(Math.round((t < 0.45 ? 50 - 46 * ease(t / 0.45) : 4 + 46 * ease((t - 0.45) / 0.55)) * 10) / 10);
      if (t < 1) sweepFrame = requestAnimationFrame(step);
    };
    sweepFrame = requestAnimationFrame(step);
  }

  for (const b of root.querySelectorAll("[data-sbx-mode] button, [data-sbx-builder] button, [data-sbx-cams] button")) {
    b.addEventListener("click", () => {
      if (b.disabled) return;
      Object.assign(state, Object.fromEntries(Object.entries(b.dataset).filter(([k]) => ["mode", "builder", "cams"].includes(k))));
      if (!has(state.task)) state.task = data.scenes.find((s) => has(s.task)).task;
      render();
    });
  }

  const fmt = (v, d) => Number(v).toFixed(d);
  function bar([k, label, max, higher, digits, unit], shown, other, otherName) {
    const pos = (v) => `${Math.max(0, Math.min(1, v / max)) * 100}%`;
    return `<div class="score"><dt>${label}</dt><dd><b>${fmt(shown[k], digits)}${unit}</b>`
      + `<span class="score-track" role="img" aria-label="${label} ${fmt(shown[k], digits)}${unit}; ${otherName} ${fmt(other[k], digits)}${unit}; ${higher ? "higher" : "lower"} is better">`
      + `<i class="score-other" style="left:${pos(other[k])}"></i><i class="score-shown" style="left:${pos(shown[k])}"></i></span>`
      + `<small>${otherName} ${fmt(other[k], digits)}${unit}</small></dd></div>`;
  }

  let last = "";
  function render() {
    const scene = scenes.get(state.task);
    const k = key();
    const v = scene.variants[k] || scene.variants["astra/3"];
    const otherKey = k === "sam3d" ? "astra/3" : "sam3d";
    const other = scene.variants[otherKey];
    const otherName = otherKey === "sam3d" ? "SAM 3D alone" : "RehearseBot";
    const can3d = Boolean(WORLD[state.task]);
    if (!can3d) state.mode = "seam";
    real.src = v.real; sim.src = v.sandbox;
    real.alt = `The simulator's camera: ${scene.name}, ${scene.env}.`;
    sim.alt = `The sandbox of ${scene.name}, rendered from the same camera.`;
    scores.innerHTML = `<dl class="score-row">`
      + `<div class="score"><dt>Objects found</dt><dd><b>${v.found} of ${v.truth}</b><small>${otherName} ${other.found}</small></dd></div>`
      + BARS.map((b) => bar(b, v, other, otherName)).join("")
      + `<div class="score"><dt>Stays put</dt><dd><b class="${v.stable ? "is-yes" : "is-no"}">${v.stable ? "Yes" : "No"}</b><small>${otherName} ${other.stable ? "yes" : "no"}</small></dd></div>`
      + `</dl>`;
    for (const b of root.querySelectorAll("[data-sbx-mode] button")) {
      b.setAttribute("aria-pressed", String(b.dataset.mode === state.mode));
      b.disabled = b.dataset.mode === "3d" && !can3d;
    }
    for (const b of root.querySelectorAll("[data-sbx-builder] button")) b.setAttribute("aria-pressed", String(b.dataset.builder === state.builder));
    for (const b of root.querySelectorAll("[data-sbx-cams] button")) { b.setAttribute("aria-pressed", String(b.dataset.cams === state.cams)); b.disabled = state.builder === "sam3d"; }
    root.querySelector("[data-sbx-builder]").closest(".sbx-bar").classList.toggle("is-3d", state.mode === "3d");
    for (const b of list.querySelectorAll("button")) {
      b.setAttribute("aria-pressed", String(b.dataset.task === state.task));
      b.setAttribute("aria-disabled", String(!has(b.dataset.task)));
    }
    view.classList.toggle("is-3d", state.mode === "3d");
    scores.hidden = state.mode === "3d";
    box3d.hidden = state.mode !== "3d";
    const sig = `${state.task}|${k}|${state.mode}`;
    if (sig !== last) { if (state.mode === "3d") show3d(WORLD[state.task]); else sweep(); }
    last = sig;
  }

  // ---- 3D: three.js loads the first time a scene is turned ----
  let three = null;
  async function show3d(worldKey) {
    if (!three) {
      const [THREE, { createView, floorGrid }, manifest] = await Promise.all([
        import("three"), import("./stages/view.js"), fetch("assets/data/worlds/worlds.json").then((r) => r.json()),
      ]);
      const canvas = box3d.querySelector("canvas");
      const v3 = createView(canvas, { target: [0, 0, 0.05], distance: 1.9, azimuth: 0.6, elevation: 0.62, fog: [3, 9], reducedMotion });
      const group = new THREE.Group();
      v3.scene.add(group);
      const grid = floorGrid(0, 3, 0.1);
      v3.scene.add(grid);
      three = { THREE, v3, group, grid, metas: new Map(manifest.worlds.map((w) => [w.key, w])), cache: new Map(), loader: new THREE.TextureLoader() };
      if (!reducedMotion) v3.addTick((dt) => { if (!three.spin) return false; v3.goal.azimuth += dt * 0.12; return true; });
      canvas.addEventListener("pointerdown", () => { three.spin = false; });
    }
    const { THREE, v3, group, grid, metas, cache, loader } = three;
    const meta = metas.get(worldKey);
    let world = cache.get(worldKey);
    if (!world) {
      const [buffer, atlas] = await Promise.all([
        fetch(`assets/data/worlds/${meta.key}.bin`).then((r) => r.arrayBuffer()),
        meta.atlas ? new Promise((res) => loader.load(`assets/data/worlds/${meta.atlas}`, res, undefined, () => res(null))) : null,
      ]);
      if (atlas) { atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 8; }
      world = build(THREE, meta, buffer, atlas);
      cache.set(worldKey, world);
    }
    if (state.mode !== "3d" || WORLD[state.task] !== worldKey) return;
    group.clear();
    group.add(world.object);
    grid.position.set(world.centre[0], world.centre[1], world.floor);
    v3.look({ target: world.centre, distance: world.radius * 3.1 + 0.4, azimuth: meta.env === "RoboLab" ? 2.3 : 0.55, elevation: 0.62 });
    v3.jump();
    three.spin = true;
    v3.request();
  }

  function build(THREE, meta, buffer, atlas) {
    const positions = (block) => {
      const q = new Uint16Array(buffer, block.offset, block.count);
      const out = new Float32Array(block.count);
      for (let i = 0; i < block.count; i++) { const c = i % 3; out[i] = meta.min[c] + (q[i] / 65535) * (meta.max[c] - meta.min[c]); }
      return new THREE.BufferAttribute(out, 3);
    };
    const index = (part) => new THREE.BufferAttribute(part.wide ? new Uint32Array(buffer, part.index.offset, part.index.count) : new Uint16Array(buffer, part.index.offset, part.index.count), 1);
    const object = new THREE.Group();
    if (meta.textured && atlas) {
      const t = meta.textured, g = new THREE.BufferGeometry();
      g.setAttribute("position", positions(t.position));
      const q = new Uint16Array(buffer, t.uv.offset, t.uv.count);
      g.setAttribute("uv", new THREE.BufferAttribute(Float32Array.from(q, (x) => x / 65535), 2));
      g.setIndex(index(t));
      object.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: atlas, side: THREE.DoubleSide })));
    }
    if (meta.coloured) {
      const c = meta.coloured, g = new THREE.BufferGeometry();
      g.setAttribute("position", positions(c.position));
      const q = new Uint8Array(buffer, c.colour.offset, c.colour.count);
      g.setAttribute("color", new THREE.BufferAttribute(Float32Array.from(q, (x) => linear(x / 255)), 3));
      g.setIndex(index(c));
      object.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    }
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    // the edges of every part, faint, so the sandbox reads as a model
    object.traverse((o) => { if (o.isMesh) object.add(new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 32), new THREE.LineBasicMaterial({ color: 0x8fd0ff, transparent: true, opacity: 0.18 }))); });
    return { object, centre: [centre.x, centre.y, centre.z], radius: Math.max(size.x, size.y) / 2, floor: box.min.z - 0.002 };
  }

  render();
  return { state, render };
}

// A photo and one reconstruction under a seam, drawn through the same camera; dragging the scene itself, or its button, turns
// that reconstruction in 3D (recon-model.js), from the photo's camera on. The thirty scenes (sandbox.js) and the real robot's
// (real-scenes.js) each have one. `folder` is where the scenes' files lie, under assets/data and assets/media.
import { fileAt } from "./files.js";

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function createStage(root, { folder, reducedMotion = false, says }) {
  const $ = (name) => root.querySelector(`[data-sbx-${name}]`);
  const stage = $("stage"), photo = $("photo"), picture = $("picture"), range = $("seam"), canvas = $("canvas");
  const drawers = $("drawers"), toggle = $("turn"), label = $("turn-label"), hint = $("hint"), tags = { photo: $("photo-tag"), method: $("method-tag") };
  const media = (s, file) => fileAt(`assets/media/${folder}/${s.id}/${file}.webp`);
  const can3d = "DecompressionStream" in window;
  let scene = null, method = "ours", turned = false;
  const built = () => Boolean(scene?.built[method]);

  // ---- the seam ----
  let seam = 50, sweeping = 0;
  const setSeam = (v) => { seam = clamp(v, 0, 100); stage.style.setProperty("--seam", `${seam}%`); range.value = String(Math.round(seam)); };
  range.addEventListener("input", () => { cancelAnimationFrame(sweeping); setSeam(Number(range.value)); });
  function sweep() {
    cancelAnimationFrame(sweeping);
    if (reducedMotion || turned || !built()) return setSeam(50);
    const t0 = performance.now(), ease = (x) => 0.5 - Math.cos(Math.PI * x) / 2;
    const step = (now) => {
      const t = Math.min(1, (now - t0) / 1500);
      setSeam(t < 0.45 ? 50 - 46 * ease(t / 0.45) : 4 + 46 * ease((t - 0.45) / 0.55));
      if (t < 1) sweeping = requestAnimationFrame(step);
    };
    sweeping = requestAnimationFrame(step);
  }

  // ---- turning: the first drag loads three.js and the model ----
  let viewer = null, starting = null, showing = 0, swinging = 0, coming = null;
  const start = () => (starting ||= import("./recon-model.js").then((m) => (viewer = m.createViewer(canvas, { folder, reducedMotion, onHome: home }))));
  const prefetch = () => { if (can3d && built()) start().then(() => viewer.load(scene, method)).catch(() => {}); };
  async function solid() {
    const ask = ++showing, s = scene, m = method;
    const slow = setTimeout(() => say("Loading the model"), 300);
    try {
      await start();
      const model = await viewer.load(s, m);
      if (ask !== showing || !turned) return;
      viewer.show(s, model);
      stage.classList.add("is-3d");
      clearTimeout(slow);
      say("Drag to turn");
      return true;
    } catch (err) {
      console.error("The 3D model could not be loaded:", err);
      if (ask === showing) home();
    } finally {
      clearTimeout(slow);
    }
  }
  const say = (words) => { hint.textContent = words; hint.hidden = !words; };
  async function swing() {          // the button: the scene turns a little by itself, so one sees that it is solid
    if (!can3d || !built() || turned) return;
    cancelAnimationFrame(sweeping);
    turned = true;
    render();
    const shown = await coming;
    if (!shown || !turned) return;
    const [az, el] = scene.stand?.swing || [0.6, 0.12];
    if (reducedMotion) return viewer.turn(az, el);
    const t0 = performance.now(), ease = (x) => 0.5 - Math.cos(Math.PI * x) / 2;
    let was = 0;
    const step = (now) => {
      const t = Math.min(1, (now - t0) / 1800), to = ease(t);
      viewer.turn(az * (to - was), el * (to - was));
      was = to;
      if (t < 1 && turned) swinging = requestAnimationFrame(step);
    };
    swinging = requestAnimationFrame(step);
  }
  function turn(daz, del) {
    if (!can3d || !built()) return;
    cancelAnimationFrame(sweeping);
    cancelAnimationFrame(swinging);
    if (!turned) { turned = true; render(); }
    start().then(() => viewer.turn(daz, del));
  }
  function home() {           // at the photo's camera again: the pictures, and the seam between them
    turned = false;
    showing++;
    cancelAnimationFrame(swinging);
    say("");
    render();
  }
  const back = () => { cancelAnimationFrame(swinging); if (stage.classList.contains("is-3d")) viewer.home(); else home(); };
  toggle.addEventListener("click", () => (turned ? back() : swing()));

  // a scene with parts that slide (its model says so): in 3D they open and shut
  let open = false;
  function slide(to) { open = to; viewer?.open(Number(open)); if (drawers) drawers.textContent = open ? "Close the drawers" : "Open the drawers"; }
  drawers?.addEventListener("click", () => slide(!open));

  let grab = null;
  const nearSeam = (e) => {
    const r = stage.getBoundingClientRect();
    return !turned && built() && Math.abs(e.clientX - r.left - (seam / 100) * r.width) < (e.pointerType === "touch" ? 30 : 18);
  };
  stage.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") prefetch(); });
  stage.addEventListener("pointerdown", (e) => {
    if (e.button || e.target.closest("button")) return;
    grab = { seam: nearSeam(e), x: e.clientX, y: e.clientY, id: e.pointerId };
    cancelAnimationFrame(sweeping);
    cancelAnimationFrame(swinging);
    stage.setPointerCapture(e.pointerId);
    if (!grab.seam) prefetch();
  });
  stage.addEventListener("pointermove", (e) => {
    if (!grab) { stage.classList.toggle("is-seam", nearSeam(e)); return; }
    if (e.pointerId !== grab.id) return;
    const r = stage.getBoundingClientRect();
    if (grab.seam) return setSeam(((e.clientX - r.left) / r.width) * 100);
    const dx = e.clientX - grab.x, dy = e.clientY - grab.y;
    if (!turned && Math.hypot(dx, dy) < 4) return;
    grab.x = e.clientX; grab.y = e.clientY;
    stage.classList.add("is-grabbing");
    turn((-dx / r.width) * 3.6, (dy / r.width) * 2.6);
  });
  for (const type of ["pointerup", "pointercancel"]) stage.addEventListener(type, () => { grab = null; stage.classList.remove("is-grabbing"); });
  canvas.addEventListener("keydown", (e) => {
    const by = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key];
    if (by) { e.preventDefault(); turn(...by); }
    if (e.key === "Escape" && turned) back();
  });

  // what is shown of the photo, as large as fits the stage (3 to 2); the 3D view does the same (recon-model.js)
  function fit(s) {
    const [left, top, right, bottom] = s.frame, [w, h] = s.size, k = Math.min(3 / (right - left), 2 / (bottom - top)), part = (v, of) => `${((100 * v) / of).toFixed(3)}%`;
    for (const im of [photo, picture]) Object.assign(im.style, { width: part(w * k, 3), height: part(h * k, 2), left: part(1.5 - ((left + right) / 2) * k, 3), top: part(1 - ((top + bottom) / 2) * k, 2) });
  }

  // ---- one state, one picture ----
  let drawn = "";
  function render() {
    const s = scene, there = built(), words = says(s, method, there);
    if (!there) turned = false;
    stage.classList.toggle("is-turned", turned);
    if (drawers) { drawers.hidden = !turned || !s.built[method]?.moves; if (drawers.hidden && open) slide(false); }
    if (!turned) stage.classList.remove("is-3d");
    stage.classList.toggle("is-missing", !there);
    if (!there) setSeam(50);
    toggle.hidden = !there || !can3d;
    label.textContent = turned ? "Back to the photo" : "View in 3D";
    toggle.classList.toggle("is-back", turned);
    if (!turned) say("");
    tags.photo.hidden = turned;
    tags.method.textContent = words.tag;
    const now = `${s.id}/${method}`;
    if (now === drawn) { if (turned && !stage.classList.contains("is-3d")) coming = solid(); return; }
    drawn = now;
    photo.alt = words.photo;
    picture.alt = there ? words.picture : "";
    const next = new Image(), given = new Image();
    given.src = media(s, "photo");
    if (there) next.src = media(s, method);
    Promise.allSettled([given.decode(), there ? next.decode() : null]).then(() => {
      if (drawn !== now) return;
      fit(s);
      photo.src = given.src;
      if (there) picture.src = next.src; else picture.removeAttribute("src");
    });
    if (turned) coming = solid();
  }

  setSeam(50);
  let seen = false;
  new IntersectionObserver((entries, me) => { if (!seen && entries.some((x) => x.isIntersecting)) { seen = true; me.disconnect(); sweep(); } }, { threshold: 0.6 }).observe(stage);
  return {
    show(s, m) { scene = s; method = m; render(); },
    sweep, turn, home,
    get turned() { return turned; },
    get viewer() { return viewer; },
  };
}

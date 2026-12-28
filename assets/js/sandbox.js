// The physical sandbox: thirty start scenes, each rebuilt by RehearseBot and by four other methods (assets/data/recon30.json,
// scripts/recon30/). The photo and one reconstruction lie under a seam, drawn through the same camera; dragging the scene
// itself turns that reconstruction in 3D (recon-model.js), from the photo's camera on. The methods' names, what each is given
// and their scores come from the page's own table, drawn beside the scene (recon-scores.js).
import { initScores } from "./recon-scores.js";

const media = (scene, file) => `assets/media/recon30/${scene.id}/${file}.webp`;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export async function initSandbox(root, { reducedMotion = false } = {}) {
  const scenes = (await fetch("assets/data/recon30.json").then((r) => r.json())).scenes;
  const byId = new Map(scenes.map((s) => [s.id, s]));
  const state = { scene: scenes[0].id, method: "ours", turned: false };
  const $ = (name) => root.querySelector(`[data-sbx-${name}]`);
  const stage = $("stage"), photo = $("photo"), picture = $("picture"), range = $("seam"), canvas = $("canvas");
  const strip = $("strip"), film = $("film"), tabs = $("tabs"), toggle = $("turn"), label = $("turn-label"), hint = $("hint");
  const scores = initScores($("scores"), { reducedMotion }), names = new Map(scores.rows.map((m) => [m.id, m.name]));
  const tags = { photo: $("photo-tag"), method: $("method-tag") };
  const scene = () => byId.get(state.scene);
  const built = () => Boolean(scene().built[state.method]);
  const can3d = "DecompressionStream" in window;

  // ---- the scenes in a row, by benchmark ----
  const benches = [...new Set(scenes.map((s) => s.bench))];
  tabs.innerHTML = benches.map((b) => `<button type="button" data-bench="${b}">${b}</button>`).join("");
  film.innerHTML = benches.map((b) => `<div role="group" aria-label="${b}">${scenes.filter((s) => s.bench === b).map((s) => `<button type="button" role="radio" data-scene="${s.id}">`
    + `<span class="sbx-thumb"><img src="${media(s, "photo_s")}" alt="" width="240" height="180" loading="lazy" decoding="async"></span><b>${s.name}</b></button>`).join("")}</div>`).join("");
  const frames = new Map([...film.querySelectorAll("button")].map((b) => [b.dataset.scene, b]));
  const go = (id) => { if (id !== state.scene) { state.scene = id; render(); sweep(); follow(true); } };
  const by = (k) => go(scenes[(scenes.indexOf(scene()) + k + scenes.length) % scenes.length].id);
  function follow(smooth) {         // the chosen scene in the middle of the row; the page itself stays where it is
    const b = frames.get(state.scene), left = b.offsetLeft - (film.clientWidth - b.offsetWidth) / 2;
    film.scrollTo({ left, behavior: smooth && !reducedMotion ? "smooth" : "auto" });
  }
  const ends = () => {
    film.classList.toggle("has-left", film.scrollLeft > 4);
    film.classList.toggle("has-right", film.scrollLeft < film.scrollWidth - film.clientWidth - 4);
  };
  film.addEventListener("scroll", ends, { passive: true });
  new ResizeObserver(ends).observe(film);
  film.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) go(b.dataset.scene); });
  film.addEventListener("keydown", (e) => {
    const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!k) return;
    e.preventDefault();
    by(k);
    frames.get(state.scene).focus({ preventScroll: true });
  });
  tabs.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) go(scenes.find((s) => s.bench === b.dataset.bench).id); });
  $("prev").addEventListener("click", () => by(-1));
  $("next").addEventListener("click", () => by(1));

  // ---- every method's picture of the scene, side by side ----
  strip.innerHTML = scores.rows.map((m) => `<button type="button" data-method="${m.id}"${m.id === "ours" ? ' class="is-ours"' : ""}>`
    + `<span class="sbx-thumb"><img alt="" width="280" height="210" decoding="async"><em>Not built</em></span><span class="sbx-who"><b>${m.name}</b><small>${m.given}</small></span></button>`).join("");
  strip.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { state.method = b.dataset.method; scores.choose(state.method); render(); } });
  strip.addEventListener("pointerover", (e) => { if (e.pointerType === "mouse") scores.look(e.target.closest("button")?.dataset.method || null); });
  strip.addEventListener("pointerleave", () => scores.look(null));

  // ---- the seam ----
  let seam = 50, sweeping = 0;
  const setSeam = (v) => { seam = clamp(v, 0, 100); stage.style.setProperty("--seam", `${seam}%`); range.value = String(Math.round(seam)); };
  range.addEventListener("input", () => { cancelAnimationFrame(sweeping); setSeam(Number(range.value)); });
  function sweep() {
    cancelAnimationFrame(sweeping);
    if (reducedMotion || state.turned || !built()) return setSeam(50);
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
  const start = () => (starting ||= import("./recon-model.js").then((m) => (viewer = m.createViewer(canvas, { reducedMotion, onHome: home }))));
  const prefetch = () => { if (can3d && built()) start().then(() => viewer.load(scene(), state.method)).catch(() => {}); };
  async function show() {
    const ask = ++showing, s = scene(), m = state.method;
    const slow = setTimeout(() => say("Loading the model"), 300);
    try {
      await start();
      const model = await viewer.load(s, m);
      if (ask !== showing || !state.turned) return;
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
    if (!can3d || !built() || state.turned) return;
    cancelAnimationFrame(sweeping);
    state.turned = true;
    render();
    const shown = await coming;
    if (!shown || !state.turned) return;
    if (reducedMotion) return viewer.turn(0.6, 0.12);
    const t0 = performance.now(), ease = (x) => 0.5 - Math.cos(Math.PI * x) / 2;
    let was = 0;
    const step = (now) => {
      const t = Math.min(1, (now - t0) / 1800), to = ease(t);
      viewer.turn(0.6 * (to - was), 0.12 * (to - was));
      was = to;
      if (t < 1 && state.turned) swinging = requestAnimationFrame(step);
    };
    swinging = requestAnimationFrame(step);
  }
  function turn(daz, del) {
    if (!can3d || !built()) return;
    cancelAnimationFrame(sweeping);
    cancelAnimationFrame(swinging);
    if (!state.turned) { state.turned = true; render(); }
    start().then(() => viewer.turn(daz, del));
  }
  function home() {           // at the photo's camera again: the pictures, and the seam between them
    state.turned = false;
    showing++;
    cancelAnimationFrame(swinging);
    say("");
    render();
  }
  const back = () => { cancelAnimationFrame(swinging); if (stage.classList.contains("is-3d")) viewer.home(); else home(); };
  toggle.addEventListener("click", () => (state.turned ? back() : swing()));

  let grab = null;
  const nearSeam = (e) => {
    const r = stage.getBoundingClientRect();
    return !state.turned && built() && Math.abs(e.clientX - r.left - (seam / 100) * r.width) < (e.pointerType === "touch" ? 30 : 18);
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
    if (!state.turned && Math.hypot(dx, dy) < 4) return;
    grab.x = e.clientX; grab.y = e.clientY;
    stage.classList.add("is-grabbing");
    turn((-dx / r.width) * 3.6, (dy / r.width) * 2.6);
  });
  for (const type of ["pointerup", "pointercancel"]) stage.addEventListener(type, () => { grab = null; stage.classList.remove("is-grabbing"); });
  canvas.addEventListener("keydown", (e) => {
    const by = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key];
    if (by) { e.preventDefault(); turn(...by); }
    if (e.key === "Escape" && state.turned) back();
  });

  // what is shown of the photo, as large as fits the stage (3 to 2); the 3D view does the same (recon-model.js)
  function fit(s) {
    const [left, top, right, bottom] = s.frame, [w, h] = s.size, k = Math.min(3 / (right - left), 2 / (bottom - top)), part = (v, of) => `${((100 * v) / of).toFixed(3)}%`;
    for (const im of [photo, picture]) Object.assign(im.style, { width: part(w * k, 3), height: part(h * k, 2), left: part(1.5 - ((left + right) / 2) * k, 3), top: part(1 - ((top + bottom) / 2) * k, 2) });
  }

  // ---- one state, one picture ----
  let drawn = "";
  function render() {
    const s = scene(), name = names.get(state.method), there = built();
    if (!there) state.turned = false;
    stage.classList.toggle("is-turned", state.turned);
    if (!state.turned) stage.classList.remove("is-3d");
    stage.classList.toggle("is-missing", !there);
    if (!there) setSeam(50);
    toggle.hidden = !there || !can3d;
    label.textContent = state.turned ? "Back to the photo" : "View in 3D";
    toggle.classList.toggle("is-back", state.turned);
    if (!state.turned) say("");
    tags.photo.hidden = state.turned;
    tags.method.textContent = there ? name : `${name}: not built`;
    for (const [id, b] of frames) { b.setAttribute("aria-checked", String(id === s.id)); b.tabIndex = id === s.id ? 0 : -1; }
    for (const b of tabs.children) b.setAttribute("aria-pressed", String(b.dataset.bench === s.bench));
    for (const b of strip.querySelectorAll("button")) {
      const m = b.dataset.method, img = b.querySelector("img");
      b.setAttribute("aria-pressed", String(m === state.method));
      b.classList.toggle("is-missing", !s.built[m]);
      if (img.dataset.of !== s.id) {
        img.dataset.of = s.id;
        if (s.built[m]) img.src = media(s, `${m}_s`); else img.removeAttribute("src");
      }
    }
    const now = `${s.id}/${state.method}`;
    if (now === drawn) { if (state.turned && !stage.classList.contains("is-3d")) coming = show(); return; }
    drawn = now;
    photo.alt = `The photo of the scene: ${s.name}, ${s.bench}. The robot is removed and everything outside the workspace is white.`;
    picture.alt = there ? `The scene as ${name} rebuilt it, through the photo's camera.` : "";
    const next = new Image(), given = new Image();
    given.src = media(s, "photo");
    if (there) next.src = media(s, state.method);
    Promise.allSettled([given.decode(), there ? next.decode() : null]).then(() => {
      if (drawn !== now) return;
      fit(s);
      photo.src = given.src;
      if (there) picture.src = next.src; else picture.removeAttribute("src");
    });
    if (state.turned) coming = show();
  }

  setSeam(50);
  render();
  follow(false);
  ends();
  let seen = false;
  new IntersectionObserver((entries, me) => { if (!seen && entries.some((x) => x.isIntersecting)) { seen = true; me.disconnect(); sweep(); } }, { threshold: 0.6 }).observe(stage);
  return { state, render, go, turn, home, scores, get viewer() { return viewer; } };
}

// The gallery's lead: the cabinet run on the real robot. Its film has a clip per subtask (assets/data/episodes/lead.json,
// scripts/make_lead.py) and the list beside it follows, and leads to, the clip that plays; under them two close-ups, and the
// cabinet as the sandbox has it, whose drawers slide open once as it comes into view. Its replay is episodes.js's to open.
import { fileAt } from "./files.js";

const MEDIA = "assets/media/episodes/lead/";

export async function initLead(root, { reducedMotion = false } = {}) {
  const $ = (name) => root.querySelector(`[data-lead-${name}]`);
  const film = $("film"), list = $("steps"), play = $("play"), clips = [...root.querySelectorAll("[data-lead-clip]")];
  const cut = await (await fetch(fileAt("assets/data/episodes/lead.json"))).json();
  const near = (el, run, options) => new IntersectionObserver((seen) => run(seen.at(-1).isIntersecting), options).observe(el);
  const state = { step: -1, paused: reducedMotion, inView: false };

  $("speed").textContent = `${cut.speed}×`;
  film.poster = fileAt(`${MEDIA}film.webp`);
  list.innerHTML = cut.steps.map((s, i) => `<li><button type="button"><i>${i + 1}</i><span>${s.name}</span></button></li>`).join("");
  const rows = [...list.querySelectorAll("button")];
  const ends = cut.steps.map((_, i) => cut.steps[i + 1]?.at ?? cut.length);

  function follow() {
    const t = film.currentTime, now = film.src ? cut.steps.findLastIndex((s) => s.at <= t + 0.02) : -1;
    if (now !== state.step) {
      state.step = now;
      rows.forEach((b, i) => { b.classList.toggle("is-done", i < now); if (i === now) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current"); });
    }
    if (now >= 0) rows[now].style.setProperty("--t", Math.min(1, (t - cut.steps[now].at) / (ends[now] - cut.steps[now].at)).toFixed(3));
  }
  const tick = () => { follow(); if (!film.paused) requestAnimationFrame(tick); };
  const fetchFilm = () => { if (!film.src) { film.preload = "auto"; film.src = fileAt(`${MEDIA}film.mp4`); } };
  const run = () => { fetchFilm(); film.play().catch(() => {}); };
  film.addEventListener("play", () => { play.setAttribute("aria-pressed", "true"); play.lastElementChild.textContent = "Pause"; tick(); });
  film.addEventListener("pause", () => { play.setAttribute("aria-pressed", "false"); play.lastElementChild.textContent = "Play"; });
  film.addEventListener("seeked", follow);
  play.addEventListener("click", () => { state.paused = !film.paused; if (state.paused) film.pause(); else run(); });
  list.addEventListener("click", (e) => {
    const i = rows.indexOf(e.target.closest("button"));
    if (i < 0) return;
    fetchFilm();
    film.currentTime = cut.steps[i].at + 0.03;
    if (!reducedMotion) { state.paused = false; run(); }
  });
  near(film, (on) => { state.inView = on; if (!on) film.pause(); else if (!state.paused) run(); }, { threshold: 0.25 });

  for (const v of clips) {
    v.poster = fileAt(`${MEDIA}${v.dataset.leadClip}.webp`);
    v.nextElementSibling.textContent = `${cut.close}×`;
    if (reducedMotion) { v.controls = true; v.src = fileAt(`${MEDIA}${v.dataset.leadClip}.mp4`); continue; }
    near(v, (on) => { if (!on) return v.pause(); if (!v.src) v.src = fileAt(`${MEDIA}${v.dataset.leadClip}.mp4`); v.play().catch(() => {}); }, { threshold: 0.25 });
  }

  // ---- the cabinet, a picture until its model is there ----
  const canvas = $("model"), frame = canvas.parentElement, drawers = $("drawers");
  $("still").src = fileAt(`${MEDIA}cabinet.webp`);
  let viewer = null, open = false, starting = null;
  const slide = (to) => { open = to; viewer.open(Number(to)); drawers.textContent = to ? "Close the drawers" : "Open the drawers"; };
  async function solid() {
    const [{ createViewer }, scenes] = await Promise.all([import("./recon-model.js"), fetch(fileAt("assets/data/recon_real.json")).then((r) => r.json())]);
    const scene = scenes.scenes.find((s) => s.near), made = createViewer(canvas, { folder: "recon_real", reducedMotion });
    made.show(scene, await made.load(scene, "ours"));
    const [az, el] = scene.stand.swing;
    made.turn(az, el);
    Object.assign(made.now, made.goal);
    viewer = made;
    drawers.hidden = false;
    return viewer;
  }
  if ("DecompressionStream" in window) near(frame, (on) => {
    if (!on || starting) return;
    starting = solid().then(() => { slide(true); requestAnimationFrame(() => frame.classList.add("is-live")); }).catch((err) => console.error("The cabinet's model could not be loaded:", err));
  }, { threshold: 0.35 });
  drawers.addEventListener("click", () => slide(!open));
  let held = null;
  canvas.addEventListener("pointerdown", (e) => { if (!viewer || e.button) return; held = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", (e) => {
    if (!held) return;
    viewer.turn((-(e.clientX - held.x) / canvas.clientWidth) * 3.6, ((e.clientY - held.y) / canvas.clientWidth) * 2.6);
    held = { x: e.clientX, y: e.clientY };
  });
  for (const type of ["pointerup", "pointercancel"]) canvas.addEventListener(type, () => { held = null; });
  canvas.addEventListener("keydown", (e) => {
    const by = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key];
    if (by && viewer) { e.preventDefault(); viewer.turn(...by); }
  });
  follow();
  return { state, film, clips, get viewer() { return viewer; }, get open() { return open; } };
}

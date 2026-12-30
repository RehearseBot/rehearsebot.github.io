// The physical sandbox: thirty start scenes, each rebuilt by RehearseBot and by four other methods (assets/data/recon30.json,
// scripts/recon30/). The photo and one reconstruction lie under a seam and turn in 3D (recon-stage.js). The methods' names,
// what each is given and their scores come from the page's own table, drawn beside the scene (recon-scores.js).
import { fileAt } from "./files.js";
import { initScores } from "./recon-scores.js";
import { createStage } from "./recon-stage.js";

const media = (scene, file) => fileAt(`assets/media/recon30/${scene.id}/${file}.webp`);

export async function initSandbox(root, { reducedMotion = false } = {}) {
  const scenes = (await fetch(fileAt("assets/data/recon30.json")).then((r) => r.json())).scenes;
  const byId = new Map(scenes.map((s) => [s.id, s]));
  const state = { scene: scenes[0].id, method: "ours", get turned() { return stage.turned; } };
  const $ = (name) => root.querySelector(`[data-sbx-${name}]`);
  const strip = $("strip"), film = $("film"), tabs = $("tabs");
  const scores = initScores($("scores"), { reducedMotion }), names = new Map(scores.rows.map((m) => [m.id, m.name]));
  const scene = () => byId.get(state.scene);
  const stage = createStage(root, { folder: "recon30", reducedMotion, says: (s, m, there) => ({
    tag: there ? names.get(m) : `${names.get(m)}: not built`,
    photo: `The photo of the scene: ${s.name}, ${s.bench}. The robot is removed and everything outside the workspace is white.`,
    picture: `The scene as ${names.get(m)} rebuilt it, through the photo's camera.`,
  }) });

  // ---- the scenes in a row, by benchmark ----
  const benches = [...new Set(scenes.map((s) => s.bench))];
  tabs.innerHTML = benches.map((b) => `<button type="button" data-bench="${b}">${b}</button>`).join("");
  film.innerHTML = benches.map((b) => `<div role="group" aria-label="${b}">${scenes.filter((s) => s.bench === b).map((s) => `<button type="button" role="radio" data-scene="${s.id}">`
    + `<span class="sbx-thumb"><img src="${media(s, "photo_s")}" alt="" width="240" height="180" loading="lazy" decoding="async"></span><b>${s.name}</b></button>`).join("")}</div>`).join("");
  const frames = new Map([...film.querySelectorAll("button")].map((b) => [b.dataset.scene, b]));
  const go = (id) => { if (id !== state.scene) { state.scene = id; render(); stage.sweep(); follow(true); } };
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

  // ---- one state, one picture ----
  function render() {
    const s = scene();
    stage.show(s, state.method);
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
  }

  render();
  follow(false);
  ends();
  return { state, render, go, turn: stage.turn, home: stage.home, scores, get viewer() { return stage.viewer; } };
}

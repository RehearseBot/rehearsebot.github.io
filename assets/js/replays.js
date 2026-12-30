// One recorded motion, replayed: in the scene it was recorded in, in RehearseBot's reconstruction and in the four other methods'
// (assets/data/replays.json, scripts/recon30/replays.py). The seven films of a scene have the same frames, so they start together,
// and the first one's clock holds the others to it. The methods' names come from the page's own table of scores.
import { fileAt } from "./files.js";

const NAMES = { run: "Original run", scene: "Original scene, replayed" };
const HOLD = 1600;                  // ms on the last frame, where the outcomes are read, before the films start over

export async function initReplays(root, { reducedMotion = false } = {}) {
  const { films } = await fetch(fileAt("assets/data/replays.json")).then((r) => { if (!r.ok) throw new Error(`replays.json: ${r.status}`); return r.json(); });
  const $ = (name) => root.querySelector(`[data-rpl-${name}]`);
  const tabs = $("tabs"), grid = $("grid"), does = $("does"), note = $("note"), button = $("play"), bar = $("bar");
  const name = (id) => NAMES[id] || document.querySelector(`[data-sbx-scores] tr[data-method="${id}"] th`).textContent;
  const state = { film: films[0].id, playing: false, ended: false };
  let seen = false, wanted = !reducedMotion && !navigator.connection?.saveData, videos = [], again = 0, tick = 0;
  const film = () => films.find((f) => f.id === state.film);

  tabs.innerHTML = films.map((f) => `<button type="button" data-film="${f.id}">${f.bench}</button>`).join("");
  tabs.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b && b.dataset.film !== state.film) { state.film = b.dataset.film; show(); } });

  function show() {
    stop();
    const f = film(), file = (id, kind) => fileAt(`assets/media/replays/${f.id}_${id}.${kind}`);
    for (const v of videos) { v.removeAttribute("src"); v.load(); }        // lets go of the films no longer shown
    for (const b of tabs.children) b.setAttribute("aria-pressed", String(b.dataset.film === f.id));
    does.textContent = f.does;
    note.textContent = f.note;
    grid.style.setProperty("--shape", `${f.width} / ${f.height}`);
    grid.dataset.shape = f.width === f.height ? "square" : "wide";
    for (const old of grid.querySelectorAll("figure")) old.remove();
    grid.insertAdjacentHTML("afterbegin", f.cells.map((c) => `<figure class="rpl-cell is-${c.id}" style="grid-area: ${c.id}">`
      + `<video muted playsinline preload="none" width="${f.width}" height="${f.height}" poster="${file(c.id, "webp")}" data-src="${file(c.id, "mp4")}" aria-label="${name(c.id)}"></video>`
      + `<figcaption><b>${name(c.id)}</b>${c.done === null ? "" : `<span class="${c.done ? "is-done" : "is-not"}">${c.done ? "Done" : "Not done"}</span>`}</figcaption></figure>`).join(""));
    videos = [...grid.querySelectorAll("video")];
    videos[0].addEventListener("ended", ended);
    state.ended = false;
    render();
    if (seen && wanted) play();
  }

  const ready = (v) => v.readyState >= 3 ? null : new Promise((done, failed) => {
    v.addEventListener("canplay", done, { once: true });
    v.addEventListener("error", () => failed(new Error(`${v.dataset.src} could not be played`)), { once: true });
  });
  async function play() {
    const mine = videos;
    clearTimeout(again);
    state.playing = true;
    render();
    for (const v of mine) if (!v.getAttribute("src")) { v.preload = "auto"; v.src = v.dataset.src; v.load(); }
    try {
      await Promise.all(mine.map(ready));
      if (mine !== videos || !state.playing) return;         // another scene, or paused, while these were loading
      if (state.ended) { state.ended = false; for (const v of mine) v.currentTime = 0; }
      render();
      await Promise.all(mine.map((v) => v.play()));
      cancelAnimationFrame(tick);
      tick = requestAnimationFrame(step);
    } catch (err) {
      if (mine !== videos || err.name === "AbortError") return;
      console.error("The replays could not start:", err);
      stop();
    }
  }
  function stop() {
    clearTimeout(again);
    cancelAnimationFrame(tick);
    state.playing = false;
    for (const v of videos) v.pause();
    render();
  }
  function step() {
    const t = videos[0].currentTime;
    for (const v of videos.slice(1)) if (!v.ended && Math.abs(v.currentTime - t) > 0.12) v.currentTime = t;
    bar.style.scale = `${Math.min(1, t / film().seconds)} 1`;
    if (state.playing) tick = requestAnimationFrame(step);
  }
  function ended() {
    cancelAnimationFrame(tick);
    for (const v of videos.slice(1)) if (!v.ended) { v.pause(); v.currentTime = film().seconds; }
    bar.style.scale = "1 1";
    state.playing = false;
    state.ended = true;
    render();
    if (seen && wanted) again = setTimeout(play, HOLD);
  }
  function render() {
    root.classList.toggle("is-ended", state.ended);
    const on = state.playing || (state.ended && wanted);
    button.dataset.on = String(on);
    button.setAttribute("aria-label", on ? "Pause" : "Play");
  }
  button.addEventListener("click", () => {
    if (state.playing || (state.ended && wanted)) { wanted = false; stop(); } else { wanted = true; play(); }
  });
  new IntersectionObserver(([e]) => {
    seen = e.isIntersecting;
    if (!seen) stop(); else if (wanted && !state.playing) play();
  }, { threshold: 0.25 }).observe(grid);
  show();
  return { state, films, videos: () => videos, play, stop };
}

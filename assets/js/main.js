// Page wiring: the film at the top and the world behind the page, the loop, the replay with its panel, the recorded subtask, the sandbox, the charts.

const params = new URLSearchParams(location.search);
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// The page is dark only: it is built over the film's world (hero.js).

// ---------- Loaded as the reader comes near ----------
function whenNear(el, run, margin = "900px") {
  if (!el) return;
  new IntersectionObserver((entries, seen) => {
    if (!entries[0].isIntersecting) return;
    seen.disconnect();
    run();
  }, { rootMargin: margin }).observe(el);
}
const stages = {};
const start = (sel, file, method, margin) => {
  const el = document.querySelector(sel);
  whenNear(el, async () => {
    try {
      stages[method] = await (await import(file))[method](el, { reducedMotion });
    } catch (err) {
      console.error(`${method} could not start:`, err);
    }
  }, margin);
};
// The film starts at once wherever the reader lands: it also draws the world behind every section (the grid, darkened),
// and a reload puts the reader back mid-page, where waiting for the film to come into view left its first frame there.
(async () => {
  const el = document.querySelector("[data-hero]");
  if (!el) return;
  try {
    stages.initHero = await (await import("./hero.js")).initHero(el, { reducedMotion });
  } catch (err) {
    console.error("initHero could not start:", err);
  }
})();
start("[data-loopviz]", "./loopviz.js", "initLoopViz");
start("[data-sbx]", "./sandbox.js", "initSandbox");
// The recorded episodes (the theatre).
whenNear(document.querySelector("[data-theatre]"), async () => {
  const root = document.querySelector("[data-theatre]");
  try {
    stages.theatre = await (await import("./episodes.js")).initTheatre(root, { reducedMotion });
  } catch (err) {
    console.error("The episodes could not start:", err);
    root.querySelector("[data-th-inspector]").innerHTML = '<p class="th-loading">The episodes could not be loaded.</p>';
  }
});
if (params.has("debug")) window.__stages = stages;

// The film opens in a dialog; its video loads only then.
import("./film.js").then((m) => m.initFilm()).catch((err) => console.error("The film could not start:", err));

// The camera-and-sandbox seam on the "faithful" picture.
for (const seam of document.querySelectorAll("[data-seam]")) {
  const range = seam.querySelector("input");
  range.addEventListener("input", () => seam.style.setProperty("--seam", `${range.value}%`));
}

// Task success: one metric or both; a task's column lit under the pointer.
(function initResults() {
  const table = document.querySelector("[data-task-table]");
  if (!table) return;
  const unit = document.querySelector("[data-metric-unit]");
  const units = {
    both: unit.textContent,
    sr: "Success rate (%), five episodes per task. Best in bold. A task's name opens its recording.",
    score: "Native score of subtask progress (0–100), five episodes per task. Best in bold. A task's name opens its recording.",
  };
  for (const b of document.querySelectorAll("[data-metric] button")) {
    b.addEventListener("click", () => {
      const m = b.dataset.metric;
      if (m === "both") delete table.dataset.show; else table.dataset.show = m;
      for (const td of table.querySelectorAll("td[data-sr]")) td.style.setProperty("--bar", m === "score" ? td.dataset.score : td.dataset.sr);
      for (const x of document.querySelectorAll("[data-metric] button")) x.setAttribute("aria-pressed", String(x === b));
      unit.textContent = units[m];
    });
  }
  const head = [...table.querySelectorAll("thead tr:last-child th")];
  table.addEventListener("pointerover", (e) => {
    const cell = e.target.closest("td, th");
    table.querySelectorAll(".is-hover").forEach((x) => x.classList.remove("is-hover"));
    if (!cell || cell.closest(".env-head")) return;
    const col = [...cell.parentElement.children].indexOf(cell);
    if (col < 1) return;
    head[col]?.classList.add("is-hover");
    for (const row of table.tBodies[0].rows) row.children[col]?.classList.add("is-hover");
  });
  table.addEventListener("pointerleave", () => table.querySelectorAll(".is-hover").forEach((x) => x.classList.remove("is-hover")));
  for (const a of table.querySelectorAll("[data-watch]")) {
    a.addEventListener("click", (e) => {
      if (!stages.theatre) return; // until the theatre has started, the link just scrolls there
      e.preventDefault();
      stages.theatre.select(a.dataset.watch);
    });
  }
})();

// The bars grow once, when they come into view.
(function initBars() {
  const lists = document.querySelectorAll(".hbars, .pairbars, .ovbars");
  if (!lists.length || reducedMotion) return;
  document.documentElement.classList.add("js-bars");
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add("is-in"); seen.unobserve(e.target); }
  }, { threshold: 0.4 });
  lists.forEach((l) => seen.observe(l));
})();

// The ManiGuard pair plays while it is in view (its files are asked for the first time it is), never under reduced
// motion, where the clips keep their first frames.
(function initSafetyPair() {
  const pair = document.querySelector("[data-safety-pair]");
  if (!pair || reducedMotion) return;
  const vids = [...pair.querySelectorAll("video")];
  new IntersectionObserver((entries) => {
    const on = entries[0].isIntersecting;
    for (const v of vids) {
      if (on) { if (!v.src) v.src = v.dataset.src; v.play().catch(() => {}); } else v.pause();
    }
  }, { threshold: 0.25 }).observe(pair);
})();

// The citation's button copies the BibTeX entry; where the clipboard is refused it selects the entry instead.
(function initCite() {
  const button = document.querySelector("[data-copy]"), code = document.querySelector("[data-bibtex]");
  if (!button || !code) return;
  const label = button.querySelector("span"), idle = label.textContent;
  let timer = 0;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(code.textContent);
      label.textContent = "Copied";
    } catch {
      getSelection().selectAllChildren(code);
      label.textContent = "Selected";
    }
    clearTimeout(timer);
    timer = setTimeout(() => { label.textContent = idle; }, 2000);
  });
})();

// Sections rise into place once, as they come into view.
(function initReveal() {
  if (reducedMotion) return;
  const els = document.querySelectorAll(".paper-grid, .insight-title, .insight-def, .tile, .film-head, .sbx, .recon-results, .chart, .safety");
  document.documentElement.classList.add("js-reveal");
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add("is-in"); seen.unobserve(e.target); }
  }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
  els.forEach((el) => seen.observe(el));
})();

import("./fx.js").then((m) => m.initFx({ reducedMotion })).catch((err) => console.error("Motion could not start:", err));

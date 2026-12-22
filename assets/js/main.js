// Page wiring: the film at the top and the world behind the page, the loop, the sandbox's idea on the real robot's run, the replay with its panel, the scenes, the charts.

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
start("[data-idea]", "./idea.js", "initIdea");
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

// The main result's picture; a column opens its task's run in the replay.
whenNear(document.querySelector("[data-suite-root]"), async () => {
  try {
    stages.suite = await (await import("./results.js")).initSuite(document.querySelector("[data-suite-root]"), {
      onPick: (slug) => { if (stages.theatre) stages.theatre.select(slug); else location.hash = "#episodes"; },
    });
  } catch (err) {
    console.error("The results could not start:", err);
  }
});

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

// The still pictures of the recorded clips are asked for as the reader comes near, so that the opening's film has a slow
// connection to itself. (The film dialog sets its own.)
for (const v of document.querySelectorAll("section video[data-poster]")) whenNear(v, () => { v.poster = v.dataset.poster; });
const idea = document.querySelector("[data-idea]");
whenNear(idea, () => idea.classList.add("is-near"));

// The real robot's run plays, silent, while it is in view, and is asked for only then; the reader's own pause stays.
for (const v of document.querySelectorAll("[data-play-in-view]")) {
  let own = false;
  const load = () => { if (!v.src) v.src = v.dataset.src; };
  v.addEventListener("play", load);
  v.addEventListener("pause", () => { own = v.dataset.auto !== "1"; });
  if (reducedMotion) { whenNear(v, () => { v.preload = "metadata"; load(); }, "200px"); continue; }
  new IntersectionObserver((entries) => {
    const on = entries[0].isIntersecting;
    if (on && !own) { load(); v.dataset.auto = "0"; v.play().catch(() => {}); }
    else if (!on && !v.paused) { v.dataset.auto = "1"; v.pause(); }
  }, { threshold: 0.35 }).observe(v);
}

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
  const els = document.querySelectorAll(".paper-grid, .idea, .real-grid, .sbx, .recon-results, .suite, .chart-grid, .safety");
  document.documentElement.classList.add("js-reveal");
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add("is-in"); seen.unobserve(e.target); }
  }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
  els.forEach((el) => seen.observe(el));
})();

import("./fx.js").then((m) => m.initFx({ reducedMotion })).catch((err) => console.error("Motion could not start:", err));

// The page's motion, outside the opening and the stages. One seam (the opening's light line between real and
// sandbox) reveals each section's title once; bars grow once, when they come into view;
// cards light where the pointer is; a thin line under the navigation shows how far the reader is. Nothing loops.
// Under reduced motion only the reading line and the final states remain.

export function initFx({ reducedMotion = false } = {}) {
  const doc = document.documentElement;
  doc.classList.add("js-fx");

  // How far down the page the reader is.
  const bar = document.createElement("div");
  bar.className = "scroll-progress";
  bar.innerHTML = "<i></i>";
  document.body.append(bar);
  // the page's length is read when it changes, not on every scroll (a read after the film's writes forces a layout)
  let queued = false, max = 0, shown = "";
  const remax = () => { max = doc.scrollHeight - window.innerHeight; };
  new ResizeObserver(remax).observe(document.body);
  window.addEventListener("resize", remax);
  remax();
  const progress = () => {
    queued = false;
    const v = max > 0 ? Math.min(1, window.scrollY / max).toFixed(4) : "0";
    if (v !== shown) { shown = v; bar.style.setProperty("--progress", v); }
  };
  window.addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(progress); } }, { passive: true });
  progress();

  const once = (els, fn, threshold = 0.35) => {
    if (!els.length) return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { io.unobserve(e.target); fn(e.target); }
    }, { threshold, rootMargin: "0px 0px -8% 0px" });
    els.forEach((el) => io.observe(el));
  };

  // Titles: the seam reveal. Blocks: a short lift.
  const titles = [...document.querySelectorAll("main .section-title, main .abstract-title")];
  titles.forEach((t) => t.classList.add("fx-title"));
  // A clipped element never intersects (its clip hides it), so each title is watched through its parent.
  const byParent = new Map(titles.map((t) => [t.parentElement, t]));
  once([...byParent.keys()], (p) => byParent.get(p).classList.add("is-in"), 0.01);
  const lifts = [...document.querySelectorAll(".overview .pitch, .overview .adds li, .api, .acc-card, .abl-card, .limit-list > div, .overall, .main-results .table-scroll, .recon-viewer, .th-wall, .th-screens")];
  lifts.forEach((el, i) => { el.classList.add("fx-lift"); el.style.transitionDelay = `${(i % 3) * 70}ms`; });
  once(lifts, (el) => el.classList.add("is-in"), 0.12);
  once([...document.querySelectorAll("[data-overall]")], (el) => el.classList.add("is-in"), 0.4);

  // Cards lit under the pointer (only where there is a hovering pointer).
  if (window.matchMedia("(hover: hover)").matches) {
    for (const card of document.querySelectorAll(".chart, .overall, .suite")) {
      card.classList.add("fx-spot");
      card.addEventListener("pointermove", (e) => {
        const r = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${e.clientX - r.left}px`);
        card.style.setProperty("--my", `${e.clientY - r.top}px`);
      });
    }
  }

}

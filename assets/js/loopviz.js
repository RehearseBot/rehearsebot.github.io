// The loop at a glance, beside the abstract: six moments of one subtask, from the film at the top. It steps on its own
// while on screen; a moment's name jumps there.
import { fileAt } from "./files.js";

const STEPS = [
  { img: "loop_0", chip: "(always (upright ?b))", text: "The Planner writes the task as formal conditions: the goal, and what must never happen." },
  { img: "loop_1", chip: "", text: "The Reconstructor rebuilds the scene from the cameras as a physical sandbox." },
  { img: "loop_2", chip: "goal ✓   upright ✗", text: "The Rehearser tries its program in a fork of the sandbox. The tube reaches the rack, but the bottles fall: rejected." },
  { img: "loop_3", chip: "goal ✓   upright ✓", text: "Revised and rehearsed again, until the goal and every constraint hold." },
  { img: "loop_4", chip: "", text: "Only then does the real robot run the program." },
  { img: "loop_5", chip: "", text: "The sandbox is synchronized with what really happened. On to the next subtask." },
];
const DWELL = 3000;

export function initLoopViz(root, { reducedMotion }) {
  const img = root.querySelector("[data-lv-img]");
  const chip = root.querySelector("[data-lv-chip]");
  const cap = root.querySelector("[data-lv-caption]");
  const buttons = [...root.querySelectorAll("[data-lv-steps] button")];
  const src = (k) => fileAt(`assets/media/hero/${STEPS[k].img}.webp`);
  STEPS.forEach((_, k) => { const i = new Image(); i.src = src(k); });
  let at = 0, t0 = 0, raf = 0, visible = false;

  function show(k) {
    at = k;
    img.classList.add("is-out");
    setTimeout(() => { img.src = src(k); img.onload = () => img.classList.remove("is-out"); }, reducedMotion ? 0 : 180);
    chip.textContent = STEPS[k].chip;
    cap.textContent = STEPS[k].text;
    buttons.forEach((b, j) => {
      b.classList.toggle("is-on", j === k);
      b.style.setProperty("--p", j < k ? 1 : 0);
      if (j === k) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
    });
    t0 = performance.now();
  }
  function tick(now) {
    const p = Math.min(1, (now - t0) / DWELL);
    buttons[at].style.setProperty("--p", p.toFixed(3));
    if (p >= 1) show((at + 1) % STEPS.length);
    raf = visible ? requestAnimationFrame(tick) : 0;
  }
  buttons.forEach((b, k) => b.addEventListener("click", () => { show(k); if (reducedMotion) b.style.setProperty("--p", 1); }));
  show(0);
  if (reducedMotion) { buttons[0].style.setProperty("--p", 1); return; }
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && !raf) { t0 = performance.now() - (parseFloat(buttons[at].style.getPropertyValue("--p")) || 0) * DWELL; raf = requestAnimationFrame(tick); }
  }, { threshold: 0.35 }).observe(root);
}

// What a physical sandbox is, on one moment of the real robot's run (assets/data/real.json, written by
// scripts/export_real_run.py): one clip, the robot's fixed camera in its left half and the sandbox from the same camera in
// its right, drawn on two canvases so the panes can stack on a phone. Its three parts are the paper's three words, in the
// order they happened: programs fail and nothing real moves (isolated), a program meets the conditions (checkable), the
// robot runs it (faithful). It plays while it is in view; a word plays its part; under reduced motion it stands on the
// last frame of the part picked.
import { fileAt } from "./files.js";

const PARTS = ["isolated", "checkable", "faithful"];

export async function initIdea(root, { reducedMotion = false } = {}) {
  const data = await (await fetch(fileAt("assets/data/real.json"))).json();
  const [real, sim] = root.querySelectorAll("canvas");
  const steps = PARTS.map((p) => root.querySelector(`[data-part="${p}"]`));
  const realTag = root.querySelector("[data-idea-real]"), simTag = root.querySelector("[data-idea-sim]");
  const conds = [...root.querySelectorAll("[data-idea-cond] li")];
  const pause = root.querySelector("[data-idea-pause]");
  const video = Object.assign(document.createElement("video"), { muted: true, playsInline: true, loop: true, preload: "none" });
  let inView = false, stopped = reducedMotion, sig = "";

  const draw = () => {
    if (video.readyState < 2) return;
    const w = video.videoWidth / 2, h = video.videoHeight;
    [real, sim].forEach((c, i) => c.getContext("2d").drawImage(video, i * w, 0, w, h, 0, 0, c.width, c.height));
  };
  // What the two panes say at a time: the program, and what its rehearsal's check of the two conditions found.
  function at(t) {
    const part = PARTS.find((p) => t < data.parts[p][1]) || "faithful";
    if (part === "isolated") {
      const k = [...data.tries].reverse().find((x) => t >= x.at) || data.tries[0];
      return { part, real: "waiting", sim: `program ${k.n}`, held: t >= k.end ? [false, true] : null };
    }
    if (part === "checkable") return { part, real: "waiting", sim: "program 8", held: t >= data.passed ? [true, true] : null };
    return { part, real: "running program 8", sim: "the same program, rehearsed", held: [true, true] };
  }
  function show(t) {
    const s = at(t), [a, b] = data.parts[s.part];
    steps.forEach((el, i) => {
      const on = PARTS[i] === s.part;
      el.style.setProperty("--p", on ? Math.min(1, (t - a) / (b - a)).toFixed(3) : i < PARTS.indexOf(s.part) ? 1 : 0);
    });
    const now = JSON.stringify(s);
    if (now === sig) return;
    sig = now;
    steps.forEach((el, i) => el.setAttribute("aria-pressed", String(PARTS[i] === s.part)));
    root.dataset.now = s.part;
    root.dataset.verdict = s.held ? (s.held.every(Boolean) ? "pass" : "fail") : "";
    realTag.textContent = s.real;
    simTag.textContent = s.sim;
    conds.forEach((li, i) => { li.dataset.held = s.held ? String(s.held[i]) : ""; });
  }
  const tick = () => { draw(); show(video.currentTime); };
  const frame = () => { tick(); if (!video.paused) next(); };
  const next = () => (video.requestVideoFrameCallback ? video.requestVideoFrameCallback(frame) : requestAnimationFrame(frame));
  video.addEventListener("seeked", tick);
  video.addEventListener("loadeddata", tick);

  const load = () => { if (!video.src) { video.preload = "auto"; video.src = fileAt("assets/media/real/pair.mp4"); } };
  const label = () => {
    pause.setAttribute("aria-pressed", String(!stopped));
    pause.querySelector(".visually-hidden").textContent = stopped ? "Play" : "Pause";
  };
  function run() {
    label();
    if (inView && !stopped) { load(); video.play().then(next).catch(() => {}); } else video.pause();
  }
  steps.forEach((el, i) => el.addEventListener("click", () => {
    load();
    const [a, b] = data.parts[PARTS[i]];
    video.currentTime = reducedMotion ? b - 0.1 : a + 0.02;
    show(video.currentTime);
    if (!reducedMotion) { stopped = false; run(); }
  }));
  pause.addEventListener("click", () => { stopped = !stopped; run(); });
  new IntersectionObserver((e) => { inView = e[0].isIntersecting; run(); }, { threshold: 0.3 }).observe(root);
  show(0);
  return { video, data, at };
}

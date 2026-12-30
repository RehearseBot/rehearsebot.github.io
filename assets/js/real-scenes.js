// The scenes the real robot worked in, as its sandbox had them at the start (assets/data/recon_real.json, scripts/recon30/real.py):
// the fixed camera's photo and the reconstruction under a seam, which turns in 3D with the robot at its measured joints
// (recon-stage.js). Beside it one picture per scene.
import { fileAt } from "./files.js";
import { createStage } from "./recon-stage.js";

export async function initRealScenes(root, { reducedMotion = false } = {}) {
  const scenes = (await fetch(fileAt("assets/data/recon_real.json")).then((r) => r.json())).scenes;
  const list = root.querySelector("[data-rsc-scenes]");
  const stage = createStage(root, { folder: "recon_real", reducedMotion, says: (s) => ({
    tag: "RehearseBot",
    photo: `The table in front of the real robot, from its fixed camera.`,
    picture: "The same table as RehearseBot rebuilt it, through the photo's camera, with the robot's model at the measured joints.",
  }) });
  const state = { scene: scenes[0].id, get turned() { return stage.turned; } };
  list.innerHTML = scenes.map((s) => `<button type="button" role="radio" data-scene="${s.id}"><span class="rsc-thumb"><img src="${fileAt(`assets/media/recon_real/${s.id}/photo.webp`)}" alt="" width="640" height="480" loading="lazy" decoding="async"></span>`
    + `<span class="rsc-words"><b>${s.name}</b><small>${s.holds}</small></span></button>`).join("");
  const buttons = [...list.children];
  function render() {
    stage.show(scenes.find((s) => s.id === state.scene), "ours");
    for (const b of buttons) { const on = b.dataset.scene === state.scene; b.setAttribute("aria-checked", String(on)); b.tabIndex = on ? 0 : -1; }
  }
  const go = (id) => { if (id !== state.scene) { state.scene = id; render(); stage.sweep(); } };
  list.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) go(b.dataset.scene); });
  list.addEventListener("keydown", (e) => {
    const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!k) return;
    e.preventDefault();
    const next = buttons[(buttons.findIndex((b) => b.dataset.scene === state.scene) + k + buttons.length) % buttons.length];
    go(next.dataset.scene);
    next.focus({ preventScroll: true });
  });
  render();
  return { state, go, turn: stage.turn, home: stage.home, get viewer() { return stage.viewer; } };
}

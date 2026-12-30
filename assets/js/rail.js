// The replay's steps (the owner, 2026-12-27: the replay's layout "不是很optimal, 也不是很straightforward"): the loop laid out
// as one line over the two screens, each step with the agent that does it, the one at work lit. It replaces the small
// architecture diagram that stood beside the screens since 2026-12-10. episodes.js decides the step (its director).
import { fileAt } from "./files.js";

const M = "assets/media/mascots/";
// A sync is the Reconstructor's: it corrects the sandbox it built, so it lights the same step.
const STEPS = [
  ["plan", "Plan", "Planner", "planner"], ["reconstruct", "Reconstruct", "Reconstructor", "reconstructor"], ["rehearse", "Rehearse", "Rehearser", "rehearser"],
  ["execute", "Execute", "Robot", "rehearsebot"], ["verify", "Verify", "Planner", "planner"],
];

export function initRail(host) {
  host.innerHTML = STEPS.map(([id, name, who, pic]) =>
    `<li class="rl-step" data-step="${id}"><img src="${fileAt(`${M}${pic}.webp`)}" alt="" width="44" height="44"><p><b>${name}</b><small>${who}</small></p></li>`).join("")
    + `<li class="rl-back" aria-hidden="true"></li>`;
  const steps = [...host.querySelectorAll(".rl-step")];
  return {
    show(phase) {
      const at = phase === "sync" ? "reconstruct" : phase;
      for (const el of steps) {
        const on = el.dataset.step === at;
        el.classList.toggle("is-on", on);
        if (on) el.setAttribute("aria-current", "step"); else el.removeAttribute("aria-current");
      }
    },
  };
}

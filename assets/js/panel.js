// The replay's side panel (the owner, 2026-12-10, after AMP's method overview: "架构图做回放的侧栏"): the loop's
// diagram, drawn small, lights the part at work in the run being replayed; under it, the phase's name and one sentence
// about this run at this moment. episodes.js decides the phase and writes the sentence (its director); the panel draws.
// The parts and their lighting follow the retired "How it works" figure (arch.js, until 2026-12-10).

const M = "assets/media/mascots/";
const SVG = `
<svg viewBox="0 0 320 344" role="img" aria-label="The loop: the Planner writes the task specification; the Reconstructor builds the physical sandbox; the Rehearser rehearses each program in forks of the sandbox and releases one to the real robot; the sandbox follows the run, and the Planner verifies progress on the real frames.">
  <defs>
    <pattern id="pn-grid" width="14" height="14" patternUnits="userSpaceOnUse"><path d="M14 0H0V14" fill="none" stroke="rgba(143,208,255,0.18)" stroke-width="1"/></pattern>
  </defs>
  <g class="pn-edges">
    <path id="pe-spec" class="pn-e ink" d="M80 38 L104 40"/>
    <path id="pe-what" class="pn-e ink" d="M128 66 C 118 100 82 112 62 144"/>
    <path id="pe-build" class="pn-e sim" d="M80 176 L100 176"/>
    <path id="pe-cond" class="pn-e ink" d="M286 66 L279 108"/>
    <path id="pe-reh" class="pn-e sim" d="M246 140 L218 140"/>
    <path id="pe-verdict" class="pn-e pass" d="M218 206 C 242 206 262 198 270 186"/>
    <path id="pe-release" class="pn-e real" d="M276 186 C 290 214 276 242 264 262"/>
    <path id="pe-sync" class="pn-e sim" d="M180 298 C 156 298 158 262 158 232"/>
    <path id="pe-verify" class="pn-e review" d="M180 322 L18 322 C 10 322 6 316 6 308 L6 50 C 6 42 12 38 24 38"/>
  </g>
  <g class="pn-n" id="p-planner">
    <image href="${M}planner.webp" x="26" y="10" width="52" height="52"/>
    <text class="pn-t" x="52" y="76" text-anchor="middle">Planner</text>
  </g>
  <g class="pn-n" id="p-spec">
    <rect x="104" y="14" width="202" height="52" rx="10" class="pn-card"/>
    <text class="pn-t" x="116" y="36">Task specification ℬ</text>
    <text class="pn-m" x="116" y="54">goal · subtasks · never</text>
  </g>
  <g class="pn-n" id="p-recon">
    <image href="${M}reconstructor.webp" x="26" y="148" width="52" height="52"/>
    <text class="pn-t" x="52" y="214" text-anchor="middle">Reconstructor</text>
  </g>
  <g class="pn-n" id="p-sbx">
    <rect x="100" y="116" width="118" height="116" rx="12" fill="#0f2d4f"/>
    <rect x="100" y="116" width="118" height="116" rx="12" fill="url(#pn-grid)" class="pn-sbx"/>
    <text class="pn-t" x="110" y="136">Physical sandbox</text>
    <rect x="110" y="148" width="46" height="36" rx="6" class="pn-fork fail"/><text class="pn-x fail" x="133" y="171" text-anchor="middle">✗</text>
    <rect x="162" y="148" width="46" height="36" rx="6" class="pn-fork pass"/><text class="pn-x pass" x="185" y="171" text-anchor="middle">✓</text>
    <text class="pn-s" x="110" y="204">forks of the sandbox</text>
    <text class="pn-s" x="110" y="219">rehearse, then act</text>
  </g>
  <g class="pn-n" id="p-reh">
    <image href="${M}rehearser.webp" x="246" y="112" width="52" height="52"/>
    <text class="pn-t" x="272" y="178" text-anchor="middle">Rehearser</text>
  </g>
  <g class="pn-n" id="p-robot">
    <rect x="180" y="262" width="126" height="72" rx="12" class="pn-robot"/>
    <text class="pn-t" x="243" y="294" text-anchor="middle">Real robot</text>
    <text class="pn-s" x="243" y="312" text-anchor="middle">runs the program</text>
  </g>
</svg>`;

// Each phase lights these parts (tone: the phase name's colour).
export const PHASES = {
  plan: { name: "Plan", tone: "ink", nodes: ["p-planner", "p-spec"], edges: ["pe-spec"] },
  reconstruct: { name: "Reconstruct", tone: "sim", nodes: ["p-spec", "p-recon", "p-sbx"], edges: ["pe-what", "pe-build"] },
  rehearse: { name: "Rehearse", tone: "pass", nodes: ["p-spec", "p-reh", "p-sbx"], edges: ["pe-cond", "pe-reh", "pe-verdict"] },
  execute: { name: "Execute", tone: "real", nodes: ["p-reh", "p-robot", "p-sbx"], edges: ["pe-release", "pe-sync"] },
  sync: { name: "Sync", tone: "sim", nodes: ["p-robot", "p-sbx", "p-recon"], edges: ["pe-sync"] },
  verify: { name: "Verify", tone: "review", nodes: ["p-robot", "p-planner"], edges: ["pe-verify"] },
};

export function initPanel(host) {
  host.innerHTML = `<div class="pn-fig">${SVG}</div><p class="pn-phase"><b></b><span></span></p><p class="pn-text"></p>`;
  const svg = host.querySelector("svg");
  const name = host.querySelector(".pn-phase b"), note = host.querySelector(".pn-phase span"), text = host.querySelector(".pn-text");
  let shown = "";
  return {
    // phase: a key of PHASES; html: the sentence; tag: a short note beside the name (a run, a step)
    show(phase, html, tag = "") {
      const key = `${phase}|${html}|${tag}`;
      if (key === shown) return;
      shown = key;
      const p = PHASES[phase];
      host.dataset.phase = phase;
      for (const el of svg.querySelectorAll(".pn-n")) el.classList.toggle("is-on", p.nodes.includes(el.id));
      for (const el of svg.querySelectorAll(".pn-e")) el.classList.toggle("is-on", p.edges.includes(el.id));
      name.textContent = p.name;
      name.className = `t-${p.tone}`;
      note.textContent = tag;
      text.innerHTML = html;
    },
  };
}

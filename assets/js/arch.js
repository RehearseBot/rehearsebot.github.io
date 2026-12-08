// How it works: the three agents, the task specification, the physical sandbox and the robot, drawn as one diagram.
// Six steps light their parts in turn while the figure is on screen; a step's name jumps there, and pointing at a part
// jumps to the step it leads.

const M = "assets/media/";
const SVG = `
<svg viewBox="0 -28 1200 650" role="img" aria-label="RehearseBot's architecture: the Planner writes the task specification; the Reconstructor builds the physical sandbox; the Rehearser rehearses programs in forks of the sandbox and releases one to the real robot; the sandbox is synchronized with the run and the Planner verifies progress.">
  <defs>
    <marker id="am-mute" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 1 L9 5 L0 9z" class="mk mute"/></marker>
    <marker id="am-ink" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 1 L9 5 L0 9z" class="mk ink"/></marker>
    <marker id="am-sim" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 1 L9 5 L0 9z" class="mk sim"/></marker>
    <marker id="am-real" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 1 L9 5 L0 9z" class="mk real"/></marker>
    <marker id="am-pass" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 1 L9 5 L0 9z" class="mk pass"/></marker>
    <pattern id="a-grid" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M22 0H0V22" fill="none" stroke="rgba(108,180,240,0.16)" stroke-width="1"/></pattern>
    <clipPath id="a-c1"><rect x="322" y="340" width="192" height="144" rx="10"/></clipPath>
    <clipPath id="a-c2"><rect x="530" y="340" width="192" height="144" rx="10"/></clipPath>
    <clipPath id="a-c3"><rect x="950" y="360" width="226" height="170" rx="14"/></clipPath>
  </defs>

  <g class="ae-all">
    <path id="e-inst" class="ae ink" d="M129 142 L129 162"/>
    <path id="e-spec" class="ae ink" d="M186 205 C 250 205 270 108 324 108"/>
    <path id="e-what" class="ae ink" d="M344 184 C 300 262 240 384 184 412"/>
    <path id="e-build" class="ae sim" d="M188 452 C 236 452 252 436 294 436"/>
    <path id="e-cond" class="ae ink" d="M716 100 C 800 100 848 130 848 188"/>
    <path id="e-reh" class="ae sim" d="M804 262 C 770 262 772 352 748 368"/>
    <path id="e-verdict" class="ae pass" d="M748 470 C 800 470 840 400 846 336"/>
    <path id="e-release" class="ae real" d="M894 238 C 970 238 1063 272 1063 352"/>
    <path id="e-sync" class="ae sim" d="M944 478 C 860 478 820 528 748 528"/>
    <path id="e-verify" class="ae ink" d="M1160 356 C 1160 40 1160 -6 1100 -6 L 40 -6 C 14 -6 8 6 8 40 L 8 190 C 8 206 30 210 84 210"/>
    <text class="al" x="292" y="262" text-anchor="end">what to model</text>
    <text class="al" x="210" y="484">builds</text>
    <text class="al" x="770" y="90">conditions</text>
    <text class="al" x="788" y="352">rehearse p</text>
    <text class="al" x="812" y="456">verdict</text>
    <text class="al" x="975" y="230">release p</text>
    <text class="al" x="846" y="552" text-anchor="middle">sync: fast + slow</text>
    <text class="al" x="620" y="-12" text-anchor="middle">verify progress on real frames</text>
  </g>

  <g class="an" id="n-inst">
    <rect x="24" y="30" width="210" height="112" rx="14" class="card"/>
    <text class="aq" x="44" y="56">“Load the three sample</text>
    <text class="aq" x="44" y="75">tubes into the rack.</text>
    <text class="aq" x="44" y="94">Never tip a sample tube</text>
    <text class="aq" x="44" y="113">or a reagent bottle.”</text>
    <text class="as" x="44" y="132">+ three RGB-D cameras</text>
  </g>
  <g class="an" id="n-planner">
    <image href="${M}mascots/planner.webp" x="88" y="164" width="84" height="84"/>
    <text class="at" x="130" y="272" text-anchor="middle">Planner</text>
    <text class="as" x="130" y="292" text-anchor="middle">writes ℬ, verifies</text>
  </g>
  <g class="an" id="n-spec">
    <rect x="326" y="30" width="390" height="152" rx="16" class="card is-strong"/>
    <text class="at" x="348" y="62">Task specification ℬ</text>
    <text class="chip-t" x="694" y="62" text-anchor="end">BDDL</text>
    <text class="am" x="348" y="96">(:objects tube_1 … bottle_5 rack)</text>
    <text class="am" x="348" y="120">(:goal (inside tube_1 rack) …)</text>
    <text class="am" x="348" y="144">φ₁  (inside tube_1 rack)</text>
    <text class="am am-rule" x="348" y="168">(:constraints (always (upright ?b)))</text>
  </g>
  <g class="an" id="n-recon">
    <image href="${M}mascots/reconstructor.webp" x="88" y="394" width="84" height="84"/>
    <text class="at" x="130" y="502" text-anchor="middle">Reconstructor</text>
    <text class="as" x="130" y="522" text-anchor="middle">builds, synchronizes</text>
  </g>
  <g class="an" id="n-sbx">
    <rect x="298" y="288" width="448" height="292" rx="18" fill="#0f2d4f"/>
    <rect x="298" y="288" width="448" height="292" rx="18" fill="url(#a-grid)"/>
    <text x="322" y="322" class="sbx-t">Physical sandbox Mₜ</text>
    <image href="${M}hero/arch_fork1.webp" x="322" y="340" width="192" height="144" preserveAspectRatio="xMidYMid slice" clip-path="url(#a-c1)"/>
    <image href="${M}hero/arch_fork2.webp" x="530" y="340" width="192" height="144" preserveAspectRatio="xMidYMid slice" clip-path="url(#a-c2)"/>
    <rect x="322" y="340" width="192" height="144" rx="10" class="fork is-fail"/>
    <rect x="530" y="340" width="192" height="144" rx="10" class="fork is-pass"/>
    <text x="322" y="508" class="fk fail">fork 2  ✗  bottles fall</text>
    <text x="530" y="508" class="fk pass">fork 3  ✓  holds</text>
    <text x="322" y="556" class="sbx-s">rehearse before acting</text>
  </g>
  <g class="an" id="n-reh">
    <image href="${M}mascots/rehearser.webp" x="806" y="190" width="84" height="84"/>
    <text class="at" x="848" y="298" text-anchor="middle">Rehearser</text>
    <text class="as" x="848" y="318" text-anchor="middle">writes, rehearses, releases</text>
  </g>
  <g class="an" id="n-robot">
    <image href="${M}hero/arch_robot.webp" x="950" y="360" width="226" height="170" preserveAspectRatio="xMidYMid slice" clip-path="url(#a-c3)"/>
    <rect x="950" y="360" width="226" height="170" rx="14" class="robot-frame"/>
    <text class="at" x="1063" y="558" text-anchor="middle">Real robot</text>
    <text class="as" x="1063" y="578" text-anchor="middle">runs the released program</text>
  </g>
</svg>`;

const STEPS = [
  { name: "Plan", tone: "var(--ink)", ink: "#061222", nodes: ["n-inst", "n-planner", "n-spec"], edges: ["e-inst", "e-spec"], text: "The Planner turns the instruction into formal conditions: a goal, one condition per subtask, and the safety constraints that must hold throughout." },
  { name: "Reconstruct", tone: "var(--twin)", nodes: ["n-spec", "n-recon", "n-sbx"], edges: ["e-what", "e-build"], text: "The Reconstructor builds the sandbox from the cameras, modeling what those conditions need." },
  { name: "Rehearse", tone: "var(--holds)", nodes: ["n-spec", "n-reh", "n-sbx"], edges: ["e-cond", "e-reh", "e-verdict"], text: "The Rehearser runs each program in a fork and checks the goal and every constraint at every tick. A fork that breaks one is sent back, even when it reaches the goal." },
  { name: "Execute", tone: "var(--act-strong)", nodes: ["n-reh", "n-robot"], edges: ["e-release"], text: "Only a program that passed rehearsal is released to the robot." },
  { name: "Sync", tone: "var(--twin)", nodes: ["n-robot", "n-sbx", "n-recon"], edges: ["e-sync"], text: "The sandbox replays the run and re-measures the scene: poses fast, physics slow." },
  { name: "Verify", tone: "var(--ink)", ink: "#061222", nodes: ["n-robot", "n-planner"], edges: ["e-verify"], text: "The Planner checks progress on real frames, aided by the sandbox, and moves on." },
];
const LEAD = { "n-inst": 0, "n-planner": 0, "n-spec": 0, "n-recon": 1, "n-sbx": 2, "n-reh": 2, "n-robot": 3 };
const DWELL = 3600;

export function initArch(root, { reducedMotion }) {
  const host = root.querySelector("[data-arch-svg]");
  host.innerHTML = SVG;
  const svg = host.querySelector("svg");
  const cap = root.querySelector("[data-arch-cap]");
  const list = root.querySelector("[data-arch-steps]");
  const buttons = STEPS.map((s, k) => {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = s.name;
    b.style.setProperty("--tone", s.tone);
    if (s.ink) b.style.setProperty("--on-ink", s.ink);
    b.addEventListener("click", () => { show(k); hold = performance.now() + 9000; });
    li.append(b);
    list.append(li);
    return b;
  });
  let at = 0, t0 = 0, hold = 0, raf = 0, visible = false;
  function show(k) {
    at = k;
    const s = STEPS[k];
    svg.classList.add("is-stepping");
    svg.querySelectorAll(".an").forEach((n) => n.classList.toggle("is-on", s.nodes.includes(n.id)));
    svg.querySelectorAll(".ae").forEach((e) => e.classList.toggle("is-on", s.edges.includes(e.id)));
    buttons.forEach((b, j) => b.classList.toggle("is-on", j === k));
    cap.textContent = s.text;
    t0 = performance.now();
    follow(s.nodes);
  }
  // On a narrow screen the diagram scrolls sideways; keep the lit nodes in view.
  function follow(ids) {
    if (host.scrollWidth <= host.clientWidth + 4) return;
    const hr = host.getBoundingClientRect();
    let lo = Infinity, hi = -Infinity;
    for (const id of ids) {
      const r = svg.getElementById(id)?.getBoundingClientRect();
      if (r) { lo = Math.min(lo, r.left); hi = Math.max(hi, r.right); }
    }
    if (lo === Infinity) return;
    const x0 = lo - hr.left + host.scrollLeft, x1 = hi - hr.left + host.scrollLeft;
    const left = x1 - x0 > host.clientWidth ? x0 - 12 : (x0 + x1 - host.clientWidth) / 2;   // too wide: show its start
    host.scrollTo({ left, behavior: reducedMotion ? "auto" : "smooth" });
  }
  svg.querySelectorAll(".an").forEach((n) => n.addEventListener("pointerenter", () => { if (LEAD[n.id] !== undefined) { show(LEAD[n.id]); hold = performance.now() + 6000; } }));
  show(0);
  if (reducedMotion) return;
  function tick(now) {
    if (now > hold && now - t0 > DWELL) show((at + 1) % STEPS.length);
    raf = visible ? requestAnimationFrame(tick) : 0;
  }
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && !raf) { t0 = performance.now(); raf = requestAnimationFrame(tick); }
  }, { threshold: 0.4 }).observe(root);
}

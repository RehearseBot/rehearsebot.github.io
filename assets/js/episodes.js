// The theatre: RehearseBot's recorded episodes (the paper's Table I, our row), from assets/data/episodes/ (written by
// scripts/export_episodes.py). The recording has one frame per control step, so a frame is a step. Under it, a
// timeline in steps: the active subtask, each program that ran on the robot (filled if its rehearsal passed, hatched
// if it was released after a failed one; green underline if it ran to its end on the robot, red if it stopped or
// raised), the Planner's reviews and slow sync's physics refits. The sandbox picture beside the video is the
// rehearsal of the program running; the inspector below shows that program, its rehearsals and its run.
// Since 2026-12-10 the loop's diagram stands beside the screens (panel.js) and a director paces the replay program by
// program, so the panel can be read: Plan and Reconstruct before the first program, a Rehearse pause as each program
// begins, then Execute while its steps play, and a Sync or Verify pause at a physics refit or a Planner's review.

import { initLens } from "./lens.js";
import { initPanel } from "./panel.js";

const MEDIA = "assets/media/episodes/";
const DATA = "assets/data/episodes/";
const AR = { RoboDojo: [4, 3], RoboLab: [864, 480], "LIBERO-10": [1, 1], RoboTwin: [4, 3], ManiGuard: [1, 1], "Real robot": [4, 3] };
const SIM_AR = { RoboDojo: [4, 3], RoboLab: [16, 9], "LIBERO-10": [1, 1], RoboTwin: [4, 3], ManiGuard: [1, 1], "Real robot": [4, 3] };
const CAM = {
  RoboDojo: ["the head camera", "the same head camera"],
  RoboLab: ["the benchmark's camera, facing the robot", "the left shoulder camera"],
  "LIBERO-10": ["the benchmark's front camera", "the same front camera"],
  RoboTwin: ["the head camera", "the same head camera"],
  ManiGuard: ["the benchmark's camera, facing the robot", "the same camera"],
  "Real robot": ["the camera facing the robot", "the same camera"],
};
const VERDICT = {
  progress: "Progress", problem: "Problem", not_real: "Not real: a sandbox change the cameras do not show", continue: "Continue",
};
const REAL = {
  ok: ["Ran to its end", "is-ok"], halted: ["Stopped on the robot", "is-bad"], error: ["Raised an error on the robot", "is-bad"],
  ended: ["The task was done during this run, and the episode ended", "is-ok"],
};

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// A small Python highlighter: comments, strings, keywords, numbers, robot calls.
const KW = new Set(["if", "else", "elif", "for", "while", "in", "not", "and", "or", "raise", "return", "def", "import",
  "from", "try", "except", "finally", "with", "as", "True", "False", "None", "break", "continue", "pass", "lambda", "is"]);
function highlight(code) {
  const re = /(#[^\n]*)|('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*")|\b(robot\.[A-Za-z_]+)\b|\b([A-Za-z_][A-Za-z0-9_]*)\b|(\b\d+(?:\.\d+)?\b)/g;
  let out = "", last = 0, m;
  while ((m = re.exec(code))) {
    out += esc(code.slice(last, m.index));
    if (m[1]) out += `<span class="c">${esc(m[1])}</span>`;
    else if (m[2]) out += `<span class="s">${esc(m[2])}</span>`;
    else if (m[3]) out += `<span class="f">${esc(m[3])}</span>`;
    else if (m[4]) out += KW.has(m[4]) ? `<span class="k">${m[4]}</span>` : esc(m[4]);
    else out += `<span class="n">${m[5]}</span>`;
    last = re.lastIndex;
  }
  return out + esc(code.slice(last));
}

export async function initTheatre(root, { reducedMotion = false } = {}) {
  const index = await (await fetch(`${DATA}index.json`)).json();
  const tasks = index.tasks;
  const $ = (sel) => root.querySelector(sel);
  const taskBar = $("[data-th-tasks]");
  const instruction = $("[data-th-instruction]");
  const video = $("[data-th-video]");
  const sim = $("[data-th-sim]");
  const verdict = $("[data-th-verdict]");
  const playBtn = $("[data-th-play]");
  const clock = $("[data-th-clock]");
  const timeline = $("[data-th-timeline]");
  const inspector = $("[data-th-inspector]");
  const realCam = $("[data-th-real-cam]");
  const simCam = $("[data-th-sim-cam]");
  const cache = new Map();
  const state = { task: null, ep: null, data: null, run: -1, rate: 4, userPaused: false, inView: false };

  // One recorded episode shows each task: its first success, or, where none succeeded, its best native score.
  const demo = (t) => t.episodes[0];
  // The real robot's run stands on the wall among the others (the owner, 2026-12-22: "真机也是galleries里面的一部分，都是一样的").
  // No score is on its record, only that the agents ended it with every subtask marked done.
  const ending = (d) => (d.limit === null ? `Ended by ${esc(d.ended)}, after ${d.steps} steps`
    : `${d.success ? `Succeeded${d.safe ? " with no safety rule broken" : ""}` : `Did not finish, native score ${Math.round(d.score * 100)}: ended by ${esc(d.ended)}`}, after ${d.steps} of ${d.limit} steps`);
  // The wall (the owner, 2026-12-10, after AMP's galleries: live tiles, one run per task; thirty since 21 December,
  // ManiGuard's twelve since the 23rd: "galleries没放maniguard吗？"): one
  // video holds every tile's loop (scripts/make_wall.py), each tile draws its cell of it, and its poster until it plays.
  // The tiles are the replay's task picker; a benchmark's name dims the others. Only a run that did not succeed says so.
  const wall = await (await fetch(`${DATA}wall.json`)).json();
  const [tw, th] = wall.tile;
  const count = (env) => tasks.filter((t) => t.env === env).length;
  const pick = document.createElement("div");
  pick.className = "seg wall-pick";
  pick.setAttribute("role", "group");
  pick.setAttribute("aria-label", "Benchmark");
  pick.innerHTML = [["", "All", tasks.length], ...[...new Set(tasks.map((t) => t.env))].map((e) => [e, e, count(e)])]
    .map(([v, name, k]) => `<button type="button" data-env="${esc(v)}" aria-pressed="${!v}">${esc(name)} <small>${k}</small></button>`).join("");
  const grid = document.createElement("div");
  grid.className = "wall-tiles";
  grid.setAttribute("role", "tablist");
  grid.setAttribute("aria-label", "Tasks");
  const cells = [];
  for (const slug of wall.order) {
    const t = tasks.find((x) => x.slug === slug), shown = demo(t);
    const b = document.createElement("button");
    b.type = "button";
    b.className = "th-task";
    b.setAttribute("role", "tab");
    b.dataset.task = slug;
    b.dataset.env = t.env;
    const end = shown.limit === null ? "every subtask done" : shown.success ? "succeeded" : `did not finish, native score ${Math.round(shown.score * 100)}`;
    b.setAttribute("aria-label", `${t.name}, ${t.env}: ${end}`);
    b.innerHTML = `<span class="tile-pic"><canvas width="${tw}" height="${th}" aria-hidden="true"></canvas></span><span class="tile-name">${esc(t.name)}</span>`
      + `<span class="tile-say"><b>${esc(t.name)}</b><small>${esc(t.env)}</small><q>${esc(wall.say[cells.length])}</q></span>`
      + (t.env === "Real robot" ? `<i class="tile-end is-real">Real robot</i>` : shown.success ? "" : `<i class="tile-end">Score ${Math.round(shown.score * 100)}</i>`);
    b.addEventListener("click", () => openTile(b, { scroll: true }));
    grid.append(b);
    cells.push(b.querySelector("canvas").getContext("2d"));
  }
  grid.insertAdjacentHTML("beforeend", `<p class="wall-end">Each tile is one whole run, in eight seconds.</p>`);   // the grid's last cell
  taskBar.append(pick, grid);
  pick.addEventListener("click", (e) => {
    const on = e.target.closest("button");
    if (!on) return;
    for (const b of pick.children) b.setAttribute("aria-pressed", String(b === on));
    for (const b of tileEls()) b.classList.toggle("is-dim", Boolean(on.dataset.env) && b.dataset.env !== on.dataset.env);
  });
  const paint = (src) => cells.forEach((c, i) => c.drawImage(src, (i % wall.cols) * tw, Math.floor(i / wall.cols) * th, tw, th, 0, 0, tw, th));
  const poster = new Image();
  poster.src = `${MEDIA}wall.webp`;
  poster.decode().then(() => { if (!loop.currentTime || loop.readyState < 2) paint(poster); }).catch(() => {});
  const loop = Object.assign(document.createElement("video"), { muted: true, loop: true, playsInline: true, preload: "none" });
  const tileEls = () => [...taskBar.querySelectorAll(".th-task")];
  // A pick plays its run from Plan, whatever the reader paused before; a click (not an arrow key, which stays on the
  // wall) brings the replay into view when it is off screen.
  function openTile(b, { scroll = false } = {}) {
    state.userPaused = false;
    selectTask(b.dataset.task, { play: true });
    if (!scroll) return;
    const box = root.querySelector(".th-screens").getBoundingClientRect();
    if (box.top > innerHeight * 0.55 || box.bottom < 80) showReplay();
  }
  initLens(grid, { clip: (slug) => `${MEDIA}near/${slug}.mp4`, now: () => (loop.readyState >= 2 ? loop.currentTime : wall.start), still: reducedMotion });
  const showReplay = () => root.querySelector(".th-bar").scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
  // The wall plays only while it is in view (its video is asked for the first time it is), never under reduced motion,
  // where the tiles keep the poster.
  if (!reducedMotion) {
    const next = () => (loop.requestVideoFrameCallback ? loop.requestVideoFrameCallback(frame) : setTimeout(frame, 80));
    const frame = () => { if (loop.readyState >= 2) paint(loop); if (!loop.paused) next(); };
    new IntersectionObserver((entries) => {
      if (!entries[0].isIntersecting) { loop.pause(); return; }
      if (!loop.src) { loop.src = `${MEDIA}wall.mp4`; loop.currentTime = wall.start; }
      loop.play().then(next).catch(() => {});
    }, { threshold: 0.1 }).observe(grid);
  }
  // Arrow keys move along the wall, by a tile or by a row of it (its columns depend on the screen).
  taskBar.addEventListener("keydown", (e) => {
    const row = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: row, ArrowUp: -row }[e.key];
    const all = tileEls(), i = all.indexOf(document.activeElement);
    if (!step || i < 0) return;
    const next = all[(i + step + all.length) % all.length];
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: "nearest" });
    openTile(next);
    e.preventDefault();
  });

  function selectTask(slug, { play = false } = {}) {
    const t = tasks.find((x) => x.slug === slug) || tasks[0];
    state.task = t;
    for (const b of tileEls()) {
      const on = b.dataset.task === t.slug;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
    }
    return selectEpisode(demo(t).id, { play });
  }

  async function load(id) {
    if (!cache.has(id)) cache.set(id, fetch(`${DATA}${id}.json`).then((r) => r.json()));
    return cache.get(id);
  }

  async function selectEpisode(id, { play = false } = {}) {
    state.ep = id;
    const d = await load(id);
    if (state.ep !== id) return;
    state.data = d;
    state.run = -2;
    instruction.innerHTML = `${esc(d.instruction ? `“${d.instruction}”` : state.task.name)}<small>${d.env}, ${esc(state.task.robot)}. ${ending(d)}.</small>`;
    const [aw, ah] = AR[d.env], [bw, bh] = SIM_AR[d.env];
    const screens = root.querySelector(".th-screens");
    screens.style.setProperty("--ar-a", (aw / ah).toFixed(3));
    screens.style.setProperty("--ar-b", (bw / bh).toFixed(3));
    video.parentElement.style.setProperty("--ar", `${aw} / ${ah}`);
    sim.parentElement.style.setProperty("--ar", `${bw} / ${bh}`);
    realCam.textContent = CAM[d.env][0];
    simCam.textContent = `its rehearsal of the program now running, ${CAM[d.env][1]}`;
    video.poster = `${MEDIA}${id}_first.webp`;
    video.src = `${MEDIA}${d.video}`;
    video.playbackRate = state.rate;
    cancelHolds();
    dir.last = -1;
    buildTimeline(d);
    update(0);
    if (play && state.inView && !reducedMotion) {
      state.userPaused = false;
      startPlayback();
    } else setPlaying(false);
  }

  // ----- Timeline -----
  let head, itemsLane, runEls = [], markEls = [];
  const pct = (step) => `${(100 * step) / Math.max(1, state.data.steps)}%`;
  function lane(name, cls) {
    const l = document.createElement("div");
    l.className = `tl-lane ${cls}`;
    l.innerHTML = `<span class="tl-name">${name}</span><div class="tl-track"></div>`;
    timeline.append(l);
    return l.querySelector(".tl-track");
  }
  function buildTimeline(d) {
    timeline.innerHTML = "";
    runEls = [];
    markEls = [];
    // Subtasks: spans of consecutive runs on the same item.
    itemsLane = lane("Subtask", "is-items");
    const itemText = new Map(d.items.map((it) => [it.id, it]));
    let spanStart = null;
    d.runs.forEach((r, i) => {
      const next = d.runs[i + 1];
      if (spanStart === null) spanStart = r;
      if (!next || next.item !== r.item) {
        const el = document.createElement("div");
        el.className = "tl-item";
        el.dataset.item = r.item || "";
        el.dataset.a = spanStart.steps[0];
        el.dataset.b = r.steps[1];
        el.style.left = pct(spanStart.steps[0]);
        el.style.width = `calc(${pct(r.steps[1] - spanStart.steps[0])})`;
        el.textContent = r.item || "";
        const it = itemText.get(r.item);
        if (it) el.title = `${r.item}: ${it.text}`;
        itemsLane.append(el);
        spanStart = null;
      }
    });
    // Programs on the robot.
    const runs = lane("Robot runs", "is-runs");
    d.runs.forEach((r, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `tl-run${r.rehearsal === "failed" ? " is-failed" : ""}${["ok", "ended"].includes(r.real) ? "" : " is-stopped"}`;
      b.style.left = pct(r.steps[0]);
      b.style.width = pct(Math.max(1, r.steps[1] - r.steps[0]));
      b.setAttribute("aria-label", `Program ${r.program}, round ${r.round} of ${r.item}: rehearsal ${r.rehearsal}; on the robot ${REAL[r.real]?.[0] || r.real}; steps ${r.steps[0]} to ${r.steps[1]}`);
      b.addEventListener("click", (e) => { e.stopPropagation(); seekRun(i); });
      runs.append(b);
      runEls.push(b);
    });
    // Reviews and refits.
    const marks = lane("Reviews, refits", "is-marks");
    d.reviews.forEach((rv, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `tl-mark v-${rv.verdict}`;
      b.style.left = pct(rv.step);
      b.setAttribute("aria-label", `The Planner's review at step ${rv.step}: ${VERDICT[rv.verdict] || rv.verdict}`);
      b.addEventListener("click", (e) => { e.stopPropagation(); seek(rv.step); });
      marks.append(b);
      markEls.push([rv.step, b]);
    });
    for (const rf of d.refits) {
      if (rf.step == null) continue;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "tl-mark is-refit";
      b.style.left = pct(rf.step);
      b.setAttribute("aria-label", `Slow sync committed a physics refit at step ${rf.step}: ${rf.changes.join(", ")}`);
      b.title = `physics.py refit: ${rf.changes.join(", ")}`;
      b.addEventListener("click", (e) => { e.stopPropagation(); seek(rf.step); });
      marks.append(b);
    }
    for (const track of timeline.querySelectorAll(".tl-track")) {
      track.addEventListener("click", (e) => {
        const box = track.getBoundingClientRect();
        seek(Math.round(((e.clientX - box.left) / box.width) * d.steps));
      });
    }
    head = document.createElement("div");
    head.className = "tl-head";
    timeline.append(head);
  }

  // ----- Playback -----
  const stepNow = () => Math.min(state.data?.steps ?? 0, Math.round(video.currentTime * (state.data?.fps ?? 25)));
  function seek(step) {
    if (!state.data) return;
    const wasHolding = cancelHolds();             // a seek ends any pause and lands where it was asked; playing on,
    dir.last = Math.max(0, step) - 1;            // the replay then holds on the moment it landed on (a program, a mark)
    video.currentTime = Math.max(0, step) / state.data.fps + 0.001;
    update(step);
    if (wasHolding && !state.userPaused && state.inView) tryPlay();
  }

  // ----- The panel and its director -----
  // The panel's sentence for a phase, from this run's record. Reconstruct has no record of its own in the episode, so
  // its sentence is the loop's (the retired figure's); every other one reads the run.
  const panel = initPanel(root.querySelector("[data-th-panel]"));
  const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  function say(phase, x) {
    const d = state.data;
    if (phase === "plan") {
      const it = d.items[0];
      return ["The Planner wrote the task as " + plural(d.items.length, "subtask", "subtasks") + " in BDDL, each with a success condition"
        + (it ? `; the first, <code>${esc(cut(it.cond, 72))}</code>.` : "."), "before the first program"];
    }
    if (phase === "reconstruct") return ["The Reconstructor builds the sandbox from the cameras, modeling what those conditions need, and aligns it with the first frame.", "before the first program"];
    if (phase === "sync") return [`Slow sync refits the sandbox's physics to what the robot did: ${esc(x.changes.join(", "))}.`, `step ${x.step}`];
    if (phase === "verify") {
      const many = x.count > 1 ? `${x.count} reviews on this step; the last: ` : "";
      return [`The Planner's review, on the real frames: ${many}<b>${esc(VERDICT[x.verdict] || x.verdict)}</b>${x.done.length ? `, ${esc(x.done.join(", "))} done` : ""}. ${esc(cut(x.reason, 150))}`, `step ${x.step}`];
    }
    const r = x, pos = `program ${r.program}, subtask ${r.item}`;
    if (phase === "rehearse") {
      const back = r.drafts.length ? `${plural(r.drafts.length, "version", "versions")} sent back, then ` : "";
      return [`The Rehearser rehearses program ${r.program} for subtask ${esc(r.item)} in forks of the sandbox: ${back}`
        + (r.rehearsal === "passed" ? "its rehearsal passed, so it is released." : "its rehearsal failed; it is released anyway."), pos];
    }
    return [`The robot runs program ${r.program}, steps ${r.steps[0]} to ${r.steps[1]}; the sandbox follows in lockstep.`, pos];
  }
  function show(phase, x) { const [html, tag] = say(phase, x); panel.show(phase, html, tag); }
  // The phase at a step, without pauses (a seek, a paused replay, reduced motion): a refit or a review on that very
  // step, else Rehearse on a program's first step, Execute inside it, Plan before the first.
  function phaseAt(step) {
    const d = state.data;
    const rvs = d.reviews.filter((v) => v.step === step), rf = d.refits.find((f) => f.step === step);
    if (rvs.length) return ["verify", { ...rvs[rvs.length - 1], count: rvs.length }];
    if (rf) return ["sync", rf];
    const i = runAt(step);
    if (i < 0) return ["plan"];
    return step === d.runs[i].steps[0] ? ["rehearse", d.runs[i]] : ["execute", d.runs[i]];
  }
  // The director: while the replay plays, the video holds on these moments so the panel can be read. A pause shrinks
  // at 10× and grows at 2×; the reader's own pause freezes it; a speed change rescales what is left; a seek ends it.
  const HOLD = { plan: 2200, reconstruct: 2200, rehearse: 2000, sync: 1800, verify: 1800 };
  const holdScale = (rate = state.rate) => ({ 2: 1.5, 4: 1, 10: 0.5 }[rate] ?? 1);
  const dir = { queue: [], timer: 0, left: 0, since: 0, on: false, last: -1 };
  function hold(items) {
    if (reducedMotion || !items.length) return false;
    dir.queue.push(...items);
    if (!dir.on) { dir.on = true; video.pause(); setPlaying(!state.userPaused); nextHold(); }
    return true;
  }
  function nextHold() {
    clearTimeout(dir.timer);
    dir.timer = 0;
    const it = dir.queue.shift();
    if (!it) {
      dir.on = false;
      show(...phaseAt(stepNow()));
      if (!state.userPaused && state.inView) tryPlay(); else setPlaying(false);
      return;
    }
    if (it[0] === "rehearse") {                  // a program's pause stands on its first step
      const at = it[1].steps[0];
      if (stepNow() !== at) { video.currentTime = at / state.data.fps + 0.001; update(at); }
      dir.last = Math.max(dir.last, at);
    }
    show(it[0], it[1]);
    dir.left = HOLD[it[0]] * holdScale();
    if (!state.userPaused && state.inView) armHold();
  }
  function armHold() { dir.since = performance.now(); dir.timer = setTimeout(nextHold, Math.max(0, dir.left)); }
  function freezeHold() { if (!dir.timer) return; clearTimeout(dir.timer); dir.timer = 0; dir.left -= performance.now() - dir.since; }
  function thawHold() { if (dir.on && !dir.timer) armHold(); }
  function cancelHolds() { clearTimeout(dir.timer); dir.timer = 0; dir.queue = []; const was = dir.on; dir.on = false; return was; }
  // Moments the playhead crossed in (a, b]: a program's start (Rehearse), a refit (Sync), a review (Verify), in the
  // loop's order on one step (Sync, Verify, then the next program's Rehearse). The video goes back to the last of them.
  function crossed(a, b) {
    if (reducedMotion) return false;
    const d = state.data, ev = [];
    for (const f of d.refits) if (f.step != null && f.step > a && f.step <= b) ev.push([f.step, 0, "sync", f]);
    // reviews on one step make one pause (organic-3 has 55 on its last), showing the last of them
    const byStep = new Map();
    for (const v of d.reviews) if (v.step > a && v.step <= b) byStep.set(v.step, { ...v, count: (byStep.get(v.step)?.count || 0) + 1 });
    for (const v of byStep.values()) ev.push([v.step, 1, "verify", v]);
    for (const r of d.runs) if (r.steps[0] > a && r.steps[0] <= b) ev.push([r.steps[0], 2, "rehearse", r]);
    if (!ev.length) return false;
    ev.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    const at = ev[ev.length - 1][0];
    video.currentTime = at / d.fps + 0.001;
    dir.last = at;
    update(at);
    return hold(ev.map((e) => [e[2], e[3]]));
  }
  // Play from where the replay stands: at the very start, the Planner and the Reconstructor go first.
  function startPlayback() {
    if (!reducedMotion && state.data && stepNow() === 0 && dir.last < 0) {
      const r0 = state.data.runs[0];
      hold([["plan"], ["reconstruct"], ...(r0 ? [["rehearse", r0]] : [])]);
      return;
    }
    tryPlay();
  }
  function seekRun(i) {
    const r = state.data.runs[i];
    if (!r) return;
    seek(r.steps[0]);
  }
  function runAt(step) {
    const runs = state.data.runs;
    let lo = 0, hi = runs.length - 1, ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (runs[mid].steps[0] <= step) { ans = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return ans;
  }
  function minuteAt(step) {
    const runs = state.data.runs;
    const i = runAt(step);
    if (i < 0) return runs[0]?.min ?? 0;
    const a = runs[i], b = runs[i + 1];
    if (!b) return a.min;
    const t = Math.min(1, (step - a.steps[0]) / Math.max(1, b.steps[0] - a.steps[0]));
    return a.min + t * (b.min - a.min);
  }
  function update(step = stepNow()) {
    const d = state.data;
    if (!d) return;
    timeline.style.setProperty("--p", (step / Math.max(1, d.steps)).toFixed(5));
    clock.innerHTML = `Step <b>${step}</b> of ${d.steps} · about minute <b>${Math.round(minuteAt(step))}</b> of the episode`;
    const i = runAt(step);
    if (i !== state.run) {
      state.run = i;
      runEls.forEach((el, k) => el.classList.toggle("is-now", k === i));
      const r = d.runs[i];
      for (const el of itemsLane.children) el.classList.toggle("is-now", !!r && r.steps[0] >= Number(el.dataset.a) && r.steps[0] <= Number(el.dataset.b));
      showSandbox(r);
      inspect(r, step);
      if (!video.paused) video.playbackRate = effRate(step);
    }
    if (!dir.on) show(...phaseAt(step));
    let last = null;
    for (const [s, el] of markEls) { el.classList.remove("is-now"); if (s <= step) last = el; }
    last?.classList.add("is-now");
  }

  function showSandbox(r) {
    if (!r || !r.img) {
      sim.removeAttribute("src");
      sim.alt = "";
      verdict.textContent = "";
      verdict.className = "th-verdict";
      sim.parentElement.dataset.empty = "";
      setEmpty(r ? "No picture from this rehearsal." : "The Planner and the Reconstructor are at work; the first program has not run yet.");
      return;
    }
    setEmpty("");
    sim.classList.add("is-swapping");
    const next = new Image();
    next.src = `${MEDIA}${r.img}`;
    next.decode().catch(() => {}).finally(() => {
      if (state.data.runs[state.run] !== r) return;
      sim.src = next.src;
      sim.alt = `The sandbox at the end of the rehearsal of program ${r.program}.`;
      sim.classList.remove("is-swapping");
      if (!reducedMotion) {
        const frame = sim.parentElement;
        frame.classList.remove("is-sweep");
        void frame.offsetWidth;
        frame.classList.add("is-sweep");
      }
    });
    verdict.textContent = r.rehearsal === "passed" ? "Rehearsal passed" : "Rehearsal failed, released anyway";
    verdict.className = `th-verdict ${r.rehearsal === "passed" ? "is-pass" : "is-fail"}`;
  }
  function setEmpty(text) {
    let el = sim.parentElement.querySelector(".th-empty");
    if (!text) { el?.remove(); return; }
    if (!el) { el = document.createElement("p"); el.className = "th-empty"; sim.parentElement.append(el); }
    el.textContent = text;
  }

  function inspect(r, step) {
    const d = state.data;
    const it = r && d.items.find((x) => x.id === r.item);
    const review = [...d.reviews].reverse().find((rv) => rv.step <= step);
    if (!r) {
      inspector.innerHTML = `<div class="ins-card"><h3>Before the first program</h3><p class="ins-item">The Planner writes the task as BDDL: ${d.items.length} subtasks, each with a success condition. The Reconstructor's sandbox is loaded and aligned with the first frame. Press play, or pick a block on the timeline.</p></div>`;
      return;
    }
    const drafts = r.drafts.map((x) => `<li class="${x.passed ? "is-pass" : ""}" title="${esc(x.why)}">${x.passed ? "✓" : "✕"}</li>`).join("")
      + `<li class="is-release ${r.rehearsal === "passed" ? "is-pass" : ""}" title="The version released">${r.rehearsal === "passed" ? "✓" : "✕"}</li>`;
    const nDrafts = r.drafts.length + 1;
    // The rehearsal's record of each atom the program expected: whether it held once the scene rested.
    const atoms = Object.entries(r.expect).map(([a, v]) => `<li class="${v ? "" : "is-false"}"><code>${esc(a)}</code> <span>${v ? "held" : "did not hold"}</span></li>`).join("");
    const failed = r.failed.length ? `<p class="ins-why">${r.failed.map(esc).join("<br>")}</p>` : "";
    const real = REAL[r.real] || [r.real, ""];
    const pos = d.runs.indexOf(r) + 1;
    inspector.innerHTML = `
      <div class="ins-card">
        <h3>Program ${r.program} <small>run ${pos} of ${d.runs.length} on the robot · round ${r.round} of subtask ${esc(r.item)}</small></h3>
        ${it ? `<p class="ins-item">${esc(it.text)} <code>${esc(it.cond)}</code></p>` : ""}
        <pre class="ins-code"><code>${highlight(r.code)}</code></pre>
      </div>
      <div class="ins-side">
        <div class="ins-card">
          <p class="ins-label">In the sandbox: ${nDrafts === 1 ? "one version rehearsed" : `${nDrafts} versions rehearsed in this round, the last one released`}</p>
          <ul class="ins-drafts" aria-label="Rehearsals, in order">${drafts}</ul>
          <p class="ins-verdict ${r.rehearsal === "passed" ? "is-ok" : "is-warn"}" style="margin-top:10px">${r.rehearsal === "passed" ? "Its rehearsal passed" : "Its rehearsal failed; the Rehearser released it anyway"}</p>
          ${failed}
          ${atoms ? `<p class="ins-label" style="margin-top:12px">The atoms it expected, once the sandbox rested</p><ul class="ins-atoms">${atoms}</ul>` : ""}
        </div>
        <div class="ins-card">
          <p class="ins-label">On the robot, steps ${r.steps[0]}–${r.steps[1]}</p>
          <p class="ins-verdict ${real[1]}">${real[0]}</p>
          ${r.why && !/^it ran to its end$/i.test(r.why) ? `<p class="ins-why">${esc(r.why)}</p>` : ""}
        </div>
        ${review ? `<div class="ins-card ins-review">
          <p class="ins-label">The Planner's latest review, step ${review.step}</p>
          <p class="ins-verdict v-${review.verdict}">${esc(VERDICT[review.verdict] || review.verdict)}${review.done.length ? ` · marked ${review.done.map(esc).join(", ")} done` : ""}</p>
          <p class="ins-why">${esc(review.reason)}</p>
        </div>` : ""}
      </div>`;
  }

  function setPlaying(on) {
    video.parentElement.classList.toggle("is-live", on);
    playBtn.setAttribute("aria-pressed", String(on));
    playBtn.querySelector(".visually-hidden").textContent = on ? "Pause" : "Play";
  }
  // A program plays for at least about MIN_EXEC seconds, so its Execute can be read: a short one runs slower than the
  // chosen speed, never slower than the recording itself.
  const MIN_EXEC = 1.2;
  function effRate(step = stepNow()) {
    const d = state.data, i = d ? runAt(step) : -1;
    if (i < 0) return state.rate;
    const r = d.runs[i], dur = (r.steps[1] - r.steps[0] + 1) / d.fps;
    return Math.max(1, Math.min(state.rate, dur / MIN_EXEC));
  }
  function tryPlay() {
    video.playbackRate = effRate();
    video.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
  }
  // The play button: during one of the director's pauses the replay counts as playing; pressing it freezes the pause.
  playBtn.addEventListener("click", () => {
    if (dir.on) {
      state.userPaused = !state.userPaused;
      if (state.userPaused) freezeHold(); else thawHold();
      setPlaying(!state.userPaused);
      return;
    }
    if (video.paused) { state.userPaused = false; startPlayback(); }
    else { state.userPaused = true; video.pause(); }
  });
  video.addEventListener("pause", () => setPlaying(dir.on && !state.userPaused));
  video.addEventListener("play", () => setPlaying(true));
  video.addEventListener("ended", () => setPlaying(false));
  video.addEventListener("seeked", () => update());
  video.addEventListener("loadedmetadata", () => { video.playbackRate = effRate(); });
  // Follow the video frame by frame while it plays, stopping at the moments the director holds on.
  const tick = () => {
    if (video.paused || !state.data) return;
    const s = stepNow();
    if (!crossed(dir.last, s)) { dir.last = s; update(s); }
  };
  const follow = () => {
    tick();
    if ("requestVideoFrameCallback" in video) video.requestVideoFrameCallback(follow);
    else requestAnimationFrame(follow);
  };
  if ("requestVideoFrameCallback" in video) video.requestVideoFrameCallback(follow);
  else requestAnimationFrame(follow);
  video.addEventListener("timeupdate", () => { if (!("requestVideoFrameCallback" in video)) return; tick(); });

  for (const b of root.querySelectorAll("[data-th-speed] button")) {
    b.addEventListener("click", () => {
      const was = state.rate;
      state.rate = Number(b.dataset.rate);
      video.playbackRate = effRate();
      if (dir.timer) { freezeHold(); dir.left *= holdScale() / holdScale(was); thawHold(); }   // rescale what is left
      else if (dir.on) dir.left *= holdScale() / holdScale(was);
      for (const x of root.querySelectorAll("[data-th-speed] button")) x.setAttribute("aria-pressed", String(x === b));
    });
  }
  $("[data-th-prev]").addEventListener("click", () => seekRun(Math.max(0, state.run - 1)));
  $("[data-th-next]").addEventListener("click", () => seekRun(Math.min(state.data.runs.length - 1, state.run + 1)));

  // Play while the theatre is in view (not under reduced motion, and not after the reader paused it); a pause of the
  // director's waits while it is out of view.
  new IntersectionObserver((entries) => {
    state.inView = entries[0].isIntersecting;
    if (!state.inView) { freezeHold(); if (!video.paused) video.pause(); return; }
    if (reducedMotion || state.userPaused) return;
    if (dir.on) thawHold(); else if (video.paused) startPlayback();
  }, { threshold: 0.2 }).observe(root.querySelector(".th-stage"));   // the screens and the panel: reading the panel keeps it going

  const start = tasks.find((t) => t.env === "Real robot") || tasks[0];
  await selectTask(start.slug);
  return {
    select(slug) {
      showReplay();
      state.userPaused = false;
      return selectTask(slug, { play: true });
    },
    state,
  };
}

// The theatre: RehearseBot's recorded episodes (the paper's Table I, our row), from assets/data/episodes/ (written by
// scripts/export_episodes.py). The recording has one frame per control step, so a frame is a step.
// The player (since 2026-12-27) reads from top to bottom: the loop's steps on one line (rail.js), the sandbox and then the
// robot, each with one line on what happened there, and one timeline: a chapter per subtask, ticked once the Planner has
// marked it done, and in it each program that ran on the robot (solid if its rehearsal passed, hatched if it ran after a
// failed one; a red end if it stopped early). The program's code and records are behind a fold.
// A director paces the replay so it can be read: Plan and Reconstruct before the first program, a Rehearse pause as each
// program begins, then Execute while its steps play, and a Sync or Verify pause at a physics refit or a Planner's review.

import { fileAt } from "./files.js";
import { initLens } from "./lens.js";
import { initRail } from "./rail.js";

const MEDIA = "assets/media/episodes/";
const DATA = "assets/data/episodes/";
const AR = { RoboDojo: [4, 3], RoboLab: [864, 480], "LIBERO-10": [1, 1], RoboTwin: [4, 3], ManiGuard: [1, 1], "Real robot": [4, 3] };
const SIM_AR = { RoboDojo: [4, 3], RoboLab: [16, 9], "LIBERO-10": [1, 1], RoboTwin: [4, 3], ManiGuard: [1, 1], "Real robot": [4, 3] };
// The sandbox is seen from the recording's camera; RoboLab's rehearsals were rendered from another.
const SIM_CAM = { RoboLab: "Seen from the left shoulder camera." };
const VERDICT = {
  progress: "Progress", problem: "Problem", not_real: "Not real: a sandbox change the cameras do not show", continue: "Continue",
};
const RAN = (r) => ["ok", "ended"].includes(r.real);
// How a program's run on the robot ended, in plain words, from its record ("why").
const STOPS = { Dropped: "it dropped the object", Blocked: "the arm was blocked", NotExecuted: "a motion could not run" };
function outcome(r) {
  if (r.real === "ok") return "Ran to its end";
  if (r.real === "ended") return "Task done";
  const raised = r.why.match(/raised (\w+)$/)?.[1], own = r.why.match(/ValueError: (.+)$/)?.[1], lost = r.why.match(/NotFound: '([^']+)'/)?.[1];
  if (STOPS[raised]) return `Stopped: ${STOPS[raised]}`;
  if (own) return `Stopped by its own check: ${own[0].toLowerCase()}${own.slice(1)}`;
  return lost ? `Stopped: the ${lost} was not found` : "Stopped on an error in the program";
}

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
  const index = await (await fetch(fileAt(`${DATA}index.json`))).json();
  const tasks = index.tasks;
  const $ = (sel) => root.querySelector(sel);
  const taskBar = $("[data-th-tasks]");
  const instruction = $("[data-th-instruction]");
  const video = $("[data-th-video]");
  const sim = $("[data-th-sim]");
  const card = $("[data-th-card]");
  const player = $("[data-th-player]");
  const simSay = $("[data-th-sim-say]");
  const realSay = $("[data-th-real-say]");
  const realName = $("[data-th-real-name]");
  const nowLine = $("[data-th-now]");
  const legend = $("[data-th-legend]");
  const playBtn = $("[data-th-play]");
  const clock = $("[data-th-clock]");
  const timeline = $("[data-th-timeline]");
  const inspector = $("[data-th-inspector]");
  const cache = new Map();
  const state = { task: null, ep: null, data: null, run: -1, rate: 4, userPaused: false, inView: false };

  // One recorded episode shows each task: its first success, or, where none succeeded, its best native score.
  const demo = (t) => t.episodes[0];
  // The real robot's runs stand on the wall with the others (the owner, 2026-12-22: "真机也是galleries里面的一部分，都是一样的").
  // No score is on their records: the operator recorded a success, and every subtask was marked done.
  const ending = (d) => (d.limit === null ? `${d.items.length === 2 ? "Both" : `All ${d.items.length}`} subtasks done in ${d.minutes} minutes${d.prebuilt ? ", in a sandbox built beforehand" : ""}`
    : d.success ? `Succeeded in ${d.minutes} minutes${d.safe ? ", no safety rule broken. The green sphere is the goal region" : ""}`
      : `Did not finish: native score ${Math.round(d.score * 100)} after ${d.minutes} minutes`);
  // The wall (the owner, 2026-12-10, after AMP's galleries: live tiles, one run per task; thirty since 21 December,
  // ManiGuard's twelve since the 23rd: "galleries没放maniguard吗？"): one
  // video holds every tile's loop (scripts/make_wall.py), each tile draws its cell of it, and its poster until it plays.
  // The tiles are the replay's task picker; a benchmark's name dims the others. Only a run that did not succeed says so.
  // The real robot's runs lead the wall in the same grid, three tiles wide and high (the owner, 2026-12-29: "我想让真机更突出一点"),
  // each with a clip of its own and a thin line in as many parts as the run has subtasks, filled as it plays.
  const wall = await (await fetch(fileAt(`${DATA}wall.json`))).json();
  const [tw, th] = wall.tile;
  // The cabinet run has no tile: it leads the gallery with a film of its own (lead.js), whose button opens its replay here.
  const openers = [...root.querySelectorAll("[data-th-open]")], lead = openers[0]?.dataset.thOpen;
  const onWall = tasks.filter((t) => t.slug !== lead);
  const count = (env) => onWall.filter((t) => t.env === env).length;
  const pick = document.createElement("div");
  pick.className = "seg wall-pick";
  pick.setAttribute("role", "group");
  pick.setAttribute("aria-label", "Benchmark");
  pick.innerHTML = [["", "All", onWall.length], ...[...new Set(onWall.map((t) => t.env))].map((e) => [e, e, count(e)])]
    .map(([v, name, k]) => `<button type="button" data-env="${esc(v)}" aria-pressed="${!v}">${esc(name)} <small>${k}</small></button>`).join("");
  const grid = document.createElement("div");
  grid.className = "wall-tiles";
  grid.setAttribute("role", "tablist");
  grid.setAttribute("aria-label", "Tasks");
  const cells = [], larges = [];
  for (const slug of [...wall.real, ...wall.order]) {
    const t = tasks.find((x) => x.slug === slug), shown = demo(t);
    const b = document.createElement("button");
    b.type = "button";
    const real = wall.real.includes(slug), done = wall.done[slug];
    b.className = real ? "th-task is-large" : "th-task";
    b.setAttribute("role", "tab");
    b.dataset.task = slug;
    b.dataset.env = t.env;
    const end = shown.limit === null ? "every subtask done" : shown.success ? "succeeded" : `did not finish, native score ${Math.round(shown.score * 100)}`;
    b.setAttribute("aria-label", `${t.name}, ${t.env}: ${end}`);
    b.innerHTML = `<span class="tile-pic">${real ? `<video muted loop playsinline preload="none" poster="${fileAt(`${MEDIA}near/${slug}.webp`)}" aria-hidden="true"></video>`
      : `<canvas width="${tw}" height="${th}" aria-hidden="true"></canvas>`}</span><span class="tile-name">${esc(t.name)}</span>`
      + (real ? `<span class="tile-run" style="--t: ${wall.start / wall.loop}" aria-hidden="true">${done.map((z, i) => `<i style="--a: ${done[i - 1] ?? 0}; --z: ${z}"></i>`).join("")}</span>` : "")
      + `<span class="tile-say"><b>${esc(t.name)}</b>${real ? "" : `<small>${esc(t.env)}</small>`}<q>${esc(wall.say[slug])}</q></span>`
      + (real ? `<i class="tile-end is-real">Real robot</i>` : shown.success ? "" : `<i class="tile-end">Score ${Math.round(shown.score * 100)}</i>`);
    b.addEventListener("click", () => openTile(b, { scroll: true }));
    grid.append(b);
    if (real) larges.push(b); else cells.push(b.querySelector("canvas").getContext("2d"));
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
  poster.src = fileAt(`${MEDIA}wall.webp`);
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
  initLens(grid, { clip: (slug) => fileAt(`${MEDIA}near/${slug}.mp4`), now: () => (loop.readyState >= 2 ? loop.currentTime : wall.start), still: reducedMotion });
  const showReplay = () => root.querySelector(".th-bar").scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
  // The wall plays only while it is in view (its video is asked for the first time it is), never under reduced motion,
  // where the tiles keep the poster.
  if (!reducedMotion) {
    const next = () => (loop.requestVideoFrameCallback ? loop.requestVideoFrameCallback(frame) : setTimeout(frame, 80));
    const frame = () => { if (loop.readyState >= 2) paint(loop); if (!loop.paused) next(); };
    for (const b of larges) {
      const v = b.querySelector("video"), run = b.querySelector(".tile-run");
      const tick = () => { if (v.readyState >= 2) run.style.setProperty("--t", (v.currentTime / wall.loop).toFixed(4)); if (!v.paused) requestAnimationFrame(tick); };
      v.addEventListener("playing", tick);
    }
    new IntersectionObserver((entries) => {
      for (const v of larges.map((b) => b.querySelector("video"))) {
        if (!entries[0].isIntersecting) { v.pause(); continue; }
        if (!v.src) { v.src = fileAt(`${MEDIA}near/${v.closest(".th-task").dataset.task}.mp4`); v.currentTime = wall.start; }
        v.play().catch(() => {});
      }
      if (!entries[0].isIntersecting) { loop.pause(); return; }
      if (!loop.src) { loop.src = fileAt(`${MEDIA}wall.mp4`); loop.currentTime = wall.start; }
      loop.play().then(next).catch(() => {});
    }, { threshold: 0.1 }).observe(grid);
  }
  // Arrow keys move along the wall: to the tile before or after, or to the nearest one in the row above or below.
  taskBar.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key], down = { ArrowDown: true, ArrowUp: false }[e.key];
    const all = tileEls(), i = all.indexOf(document.activeElement), from = all[i];
    if (i < 0 || (!step && down == null)) return;
    const off = (b) => (down ? b.offsetTop - from.offsetTop - from.offsetHeight : from.offsetTop - b.offsetTop - b.offsetHeight);
    const aside = (b) => Math.abs(b.offsetLeft + b.offsetWidth / 2 - from.offsetLeft - from.offsetWidth / 2);
    const beyond = step ? [] : all.filter((b) => off(b) >= 0).sort((a, b) => Math.round(off(a) - off(b)) || aside(a) - aside(b));
    const next = step ? all[(i + step + all.length) % all.length] : beyond[0] || all.at(down ? 0 : -1);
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
    if (t.slug === lead) tileEls()[0].tabIndex = 0;      // no tile is picked: the wall is entered at its first
    return selectEpisode(demo(t).id, { play });
  }

  async function load(id) {
    if (!cache.has(id)) cache.set(id, fetch(fileAt(`${DATA}${id}.json`)).then((r) => r.json()));
    return cache.get(id);
  }

  async function selectEpisode(id, { play = false } = {}) {
    state.ep = id;
    const d = await load(id);
    if (state.ep !== id) return;
    state.data = d;
    state.run = -2;
    instruction.innerHTML = `${esc(d.instruction ? `“${d.instruction}”` : state.task.name)}<small>${d.env}, ${esc(state.task.robot)}. ${ending(d)}.</small>`;
    root.classList.toggle("is-wordy", (d.instruction || "").length > 160);
    const [aw, ah] = AR[d.env], [bw, bh] = SIM_AR[d.env];
    root.style.setProperty("--ar-a", (aw / ah).toFixed(3));
    root.style.setProperty("--ar-b", (bw / bh).toFixed(3));
    video.parentElement.style.setProperty("--ar", `${aw} / ${ah}`);
    sim.parentElement.style.setProperty("--ar", `${bw} / ${bh}`);
    realName.textContent = d.env === "Real robot" ? "Real robot" : `Robot in ${d.env}`;
    planCard(d);
    video.poster = fileAt(`${MEDIA}${id}_first.webp`);
    video.src = fileAt(`${MEDIA}${d.video}`);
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
  let head, runEls = [], chapEls = [];
  const pct = (step) => `${(100 * step) / Math.max(1, state.data.steps)}%`;
  const itemNo = (id) => state.data.items.findIndex((x) => x.id === id) + 1;
  const button = (cls, label, onClick) => {
    const b = Object.assign(document.createElement("button"), { type: "button", className: cls });
    b.setAttribute("aria-label", label);
    b.addEventListener("click", (e) => { e.stopPropagation(); onClick(); });
    return b;
  };
  function buildTimeline(d) {
    timeline.innerHTML = "";
    runEls = [];
    chapEls = [];
    // Chapters: spans of consecutive programs for the same subtask (a run can come back to one).
    let from = 0;
    d.runs.forEach((r, i) => {
      const next = d.runs[i + 1];
      if (next && next.item === r.item) return;
      const a = d.runs[from].steps[0], first = from, b = next ? next.steps[0] : d.steps, n = itemNo(r.item), text = d.items[n - 1]?.text || "";
      const el = button("tl-chap", `Subtask ${n}: ${text}`, () => seekRun(first));
      el.style.left = pct(a - 1);
      el.style.width = pct(b - a + (next ? 0 : 1));
      el.title = text;
      el.innerHTML = `<i>${n}</i><span>${esc(text)}</span>`;
      timeline.append(el);
      chapEls.push({ el, a, b, item: r.item, n });
      from = i + 1;
    });
    // Programs on the robot.
    d.runs.forEach((r, i) => {
      const b = button(`tl-run${r.rehearsal === "failed" ? " is-failed" : ""}${RAN(r) ? "" : " is-stopped"}`,
        `Program ${i + 1} of ${d.runs.length}, for subtask ${itemNo(r.item)}: its rehearsal ${r.rehearsal}. ${outcome(r)}.`, () => seekRun(i));
      const end = d.runs[i + 1] ? d.runs[i + 1].steps[0] : d.steps + 1;
      b.style.left = pct(r.steps[0] - 1);
      b.style.width = `max(3px, calc(${pct(end - r.steps[0])} - 2px))`;
      timeline.append(b);
      runEls.push(b);
    });
    timeline.onclick = (e) => {
      // A click near a moment (a program's start, a refit, a review) lands on it.
      const box = timeline.getBoundingClientRect(), at = ((e.clientX - box.left) / box.width) * d.steps, near = (6 / box.width) * d.steps;
      const moments = [...d.reviews, ...d.refits].map((v) => v.step).concat(d.runs.map((r) => r.steps[0])).filter((s) => s != null && Math.abs(s - at) <= near);
      seek(moments.sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0] ?? Math.min(d.steps, Math.round(at)));
    };
    head = document.createElement("div");
    head.className = "tl-head";
    timeline.append(head);
    // Only what this run's timeline shows.
    legend.innerHTML = [["", "passed its rehearsal", d.runs.some((r) => r.rehearsal === "passed")], ["is-failed", "ran after a failed rehearsal", d.runs.some((r) => r.rehearsal === "failed")],
      ["is-stopped", "stopped early on the robot", d.runs.some((r) => !RAN(r))]].filter((x) => x[2]).map(([c, t]) => `<span><i class="tl-key ${c}"></i>${t}</span>`).join("");
  }

  // ----- Playback -----
  const stepNow = () => Math.min(state.data?.steps ?? 0, Math.round(video.currentTime * (state.data?.fps ?? 25)));
  function seek(step) {
    if (!state.data) return;
    const wasHolding = cancelHolds();             // a seek ends any pause and lands where it was asked; playing on,
    dir.last = Math.max(0, step) - 1;            // the replay then holds on the moment it landed on (a program, a mark)
    video.currentTime = Math.max(0, step) / state.data.fps + 0.001;
    update(step);
    if (atEnd()) setPlaying(false); else if (wasHolding && !state.userPaused && state.inView) tryPlay();
  }

  // ----- The steps, the two captions and their director -----
  // Under each screen, one line on what happened there: what the sandbox said of the program, and what came of it on the
  // robot. While a program is rehearsed, the robot's line still tells how the last one ended: that is why there is a new one.
  const rail = initRail($("[data-th-rail]"));
  const cut = (t, n) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
  const tag = (kind, text) => `<strong class="is-${kind}">${text}</strong>`;
  function rehearsed(r) {
    const n = r.drafts.length + 1, cam = SIM_CAM[state.data.env] ? ` ${SIM_CAM[state.data.env]}` : "";
    return (r.rehearsal === "passed" ? `${tag("pass", "✓ Rehearsal passed")}${n > 1 ? ` on try ${n}.` : "."}`
      : `${tag("warn", "✕ Rehearsal failed")}${n > 1 ? ` on try ${n}` : ""}; the program ran anyway.`) + cam;
  }
  const lower = (t) => t[0].toLowerCase() + t.slice(1);
  const ran = (r, last) => tag(RAN(r) ? "pass" : "bad", `${RAN(r) ? "✓" : "✕"} ${esc(last ? `The last program ${lower(outcome(r))}` : outcome(r))}`);
  function reviewed(v) {
    const done = v.done.map(itemNo).filter(Boolean), what = done.length ? `subtask${done.length > 1 ? "s" : ""} ${done.join(", ")} done` : "";
    const head = v.verdict === "problem" ? tag("bad", `✕ Problem${what ? `, ${what}` : ""}.`) : what ? tag("pass", `✓ ${what[0].toUpperCase()}${what.slice(1)}.`) : tag("ink", "Not done yet.");
    return `${v.count > 1 ? `${v.count} reviews; the last: ` : ""}${head} ${esc(cut(v.reason.split(/(?<=[.!?])\s/)[0], 100))}`;
  }
  function captions(phase, x) {
    if (phase === "plan") return [state.data.prebuilt ? "Built before this run." : "Not built yet.", "Waiting for a program."];
    if (phase === "reconstruct") return ["Built from the robot’s cameras.", "Waiting for a program."];
    const at = phase === "sync" || phase === "verify" ? runAt(x.step) : state.data.runs.indexOf(x), r = state.data.runs[at], before = state.data.runs[at - 1];
    if (phase === "rehearse") return [rehearsed(r), before ? `${ran(before, true)}.` : "Waiting for the rehearsal."];
    if (phase === "sync") return [`${tag("sim", "Physics corrected")} to match the robot: ${esc(x.changes.join(", ").replaceAll("_", " "))}.`, `${ran(r)}.`];
    if (phase === "verify") return [rehearsed(r), reviewed(x)];
    return [rehearsed(r), atEnd() ? `${ran(r)}.` : "Running the program."];
  }
  function show(phase, x) {
    const was = player.dataset.phase, building = phase === "plan" || phase === "reconstruct";
    player.dataset.phase = phase;
    player.dataset.verdict = building || !state.data.runs[state.run] ? "" : state.data.runs[state.run].rehearsal;
    rail.show(phase);
    const plan = state.data.pictures === false;
    card.hidden = !building && !plan;
    card.dataset.card = building ? phase : plan ? "plan" : "";
    if (was === "reconstruct" && phase === "rehearse" && !plan) sweep();
    const [a, b] = captions(phase, x);
    if (simSay.innerHTML !== a) simSay.innerHTML = a;
    if (realSay.innerHTML !== b) realSay.innerHTML = b;
    if (building) clock.textContent = `${state.data.minutes} minutes in all`;
    keepInView();
  }
  // The plan's list moves so that the subtask now is in the middle of what is seen of it.
  function keepInView() {
    const list = card.querySelector("ol"), r = state.data.runs[state.run], li = list?.children[r ? itemNo(r.item) - 1 : 0];
    if (!li || !list.clientHeight) return;        // not shown now
    const seen = list.clientHeight - 44, top = list.scrollHeight - 44 <= seen ? 0 : Math.max(0, Math.min(li.offsetTop - list.offsetTop - (seen - li.offsetHeight) / 2, list.scrollHeight - list.clientHeight));
    if (list.goal === top) return;
    list.goal = top;
    list.classList.toggle("is-up", top > 0);
    list.scrollTo({ top, behavior: reducedMotion ? "auto" : "smooth" });
  }
  // Before the first program the sandbox's screen shows the plan, then who builds the sandbox. A run without pictures of
  // its sandbox (`pictures: false`, scripts/export_episodes.py) keeps the plan there, each subtask ticked when it is done.
  function planCard(d) {
    card.innerHTML = `<div class="tc-plan"><p>The plan: ${d.items.length} subtasks, each checked</p><ol>${d.items.map((it, i) => `<li><i>${i + 1}</i><span>${esc(it.text)}</span></li>`).join("")}</ol></div>`
      + `<div class="tc-build"><img src="${fileAt("assets/media/mascots/reconstructor.webp")}" alt="" width="120" height="120"><p>${d.prebuilt ? "The sandbox was built before this run" : "The Reconstructor builds the sandbox"}</p></div>`;
    card.classList.toggle("is-many", d.items.length > 4);
    card.classList.toggle("is-some", d.items.length > 4 && d.items.length < 7);
    nowLine.innerHTML = d.items.map((it, i) => `<span><b>Subtask ${i + 1} of ${d.items.length}</b> ${esc(it.text)}</span>`).join("");
  }
  // The phase at a step, without pauses (a seek, a paused replay, reduced motion): a refit or a review on that very
  // step, else Rehearse on a program's first step, Execute inside it, Plan before the first.
  function phaseAt(step) {
    const d = state.data, i = runAt(step);
    if (i < 0) return ["plan"];                  // a review can come before any program has run: nothing to show for it yet
    const rvs = d.reviews.filter((v) => v.step === step), rf = d.refits.find((f) => f.step === step);
    if (rvs.length) return ["verify", { ...rvs[rvs.length - 1], count: rvs.length }];
    if (rf) return ["sync", rf];
    return step === d.runs[i].steps[0] ? ["rehearse", d.runs[i]] : ["execute", d.runs[i]];
  }
  // The director: while the replay plays, the video holds on these moments so it can be read. A pause shrinks
  // at 10× and grows at 2×; the reader's own pause freezes it; a speed change rescales what is left; a seek ends it.
  const HOLD = { plan: 2800, reconstruct: 1800, rehearse: 2000, sync: 1800, verify: 1800 };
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
      if (!state.userPaused && state.inView && !atEnd()) tryPlay(); else setPlaying(false);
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
    a = Math.max(a, d.runs[0].steps[0] - 1);     // not what came before the first program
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
  // From its end a run starts again; nothing but the play button does that (play() at a video's end goes back to its start).
  const atEnd = () => Boolean(state.data) && (video.ended || stepNow() >= state.data.steps);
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
    const [end, min] = b ? [b.steps[0], b.min] : [state.data.steps, state.data.minutes];
    return a.min + Math.min(1, (step - a.steps[0]) / Math.max(1, end - a.steps[0])) * (min - a.min);
  }
  function update(step = stepNow()) {
    const d = state.data;
    if (!d) return;
    timeline.style.setProperty("--p", (step / Math.max(1, d.steps)).toFixed(5));
    clock.innerHTML = `minute <b>${Math.round(minuteAt(step))}</b> of ${d.minutes}`;
    const i = runAt(step);
    if (i !== state.run) {
      state.run = i;
      runEls.forEach((el, k) => el.classList.toggle("is-now", k === i));
      const r = d.runs[i];
      const n = itemNo((r || d.runs[0]).item);
      [...nowLine.children].forEach((el, k) => el.classList.toggle("is-now", k === n - 1));
      showSandbox(r);
      inspect(r, step);
      if (!video.paused) video.playbackRate = effRate(step);
    }
    if (!dir.on) show(...phaseAt(step));
    // A chapter is ticked once the Planner has marked its subtask done; the current one is lit.
    const done = new Set(d.reviews.filter((v) => v.step <= step).flatMap((v) => v.done));
    card.querySelectorAll("li").forEach((li, k) => {
      const id = d.items[k].id, ok = done.has(id);
      li.classList.toggle("is-now", !ok && i >= 0 && d.runs[i].item === id);
      if (li.classList.toggle("is-done", ok) !== li.ok) { li.ok = ok; li.firstChild.textContent = ok ? "✓" : k + 1; }
    });
    for (const c of chapEls) {
      const now = step >= c.a && (step < c.b || c.b === d.steps), ok = done.has(c.item) && step >= c.b - 1;
      c.el.classList.toggle("is-now", now);
      if (c.el.classList.toggle("is-done", ok) !== c.ok) { c.ok = ok; c.el.firstChild.textContent = ok ? "✓" : c.n; }
    }
  }

  function showSandbox(r) {
    if (!r || !r.img) { sim.removeAttribute("src"); sim.alt = ""; return; }     // before the first program its card is shown
    sim.classList.add("is-swapping");
    const next = new Image();
    next.src = fileAt(`${MEDIA}${r.img}`);
    next.decode().catch(() => {}).finally(() => {
      if (state.data.runs[state.run] !== r) return;
      sim.src = next.src;
      sim.alt = `The sandbox at the end of this program's rehearsal, which ${r.rehearsal}.`;
      sim.classList.remove("is-swapping");
      if (card.hidden) sweep();
    });
  }
  function sweep() {
    if (reducedMotion) return;
    const frame = sim.parentElement;
    frame.classList.remove("is-sweep");
    void frame.offsetWidth;
    frame.classList.add("is-sweep");
  }

  // Behind the fold: the program's code, its rehearsals, its run on the robot and the Planner's latest review.
  function inspect(r, step) {
    const d = state.data;
    if (!r) { inspector.innerHTML = `<p class="th-loading">No program has run yet.</p>`; return; }
    const it = d.items.find((x) => x.id === r.item), review = d.reviews.findLast((rv) => rv.step <= step);
    const tries = [...r.drafts, { passed: r.rehearsal === "passed", why: "The program that ran" }]
      .map((x, i, all) => `<li class="${x.passed ? "is-pass" : ""}${i === all.length - 1 ? " is-release" : ""}" title="${esc(x.why)}">${x.passed ? "✓" : "✕"}</li>`).join("");
    // The rehearsal's record of each condition the program expected: whether it held once the scene rested.
    const atoms = Object.entries(r.expect).map(([a, v]) => `<li class="${v ? "" : "is-false"}"><code>${esc(a)}</code> <span>${v ? "held" : "did not hold"}</span></li>`).join("");
    inspector.innerHTML = `
      <section class="ins-col">
        <h3>Program ${d.runs.indexOf(r) + 1} of ${d.runs.length}</h3>
        <pre class="ins-code"><code>${highlight(r.code)}</code></pre>
      </section>
      <section class="ins-col">
        <h3>In the sandbox</h3>
        <ul class="ins-drafts" aria-label="Rehearsals, in order">${tries}</ul>
        <p class="ins-why">${rehearsed(r)}</p>
        ${r.failed.length ? `<p class="ins-why">${r.failed.map(esc).join("<br>")}</p>` : ""}
        ${it ? `<p class="ins-label">The subtask’s condition</p><p class="ins-why"><code>${esc(it.cond)}</code></p>` : ""}
        ${atoms ? `<p class="ins-label">What the program expected</p><ul class="ins-atoms">${atoms}</ul>` : ""}
      </section>
      <section class="ins-col">
        <h3>On the robot</h3>
        <p class="ins-why">${ran(r)}, steps ${r.steps[0]} to ${r.steps[1]} of ${d.steps}.</p>
        ${r.why && !/^it ran to its end$/i.test(r.why) ? `<p class="ins-why">${esc(r.why)}</p>` : ""}
        ${review ? `<p class="ins-label">The Planner’s latest review</p><p class="ins-why"><b>${esc(VERDICT[review.verdict] || review.verdict)}${review.done.length ? `, subtask ${review.done.map(itemNo).join(", ")} done` : ""}.</b> ${esc(review.reason)}</p>` : ""}
      </section>`;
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
    if (video.paused) { state.userPaused = false; if (atEnd()) { seek(0); dir.last = -1; } startPlayback(); }
    else { state.userPaused = true; video.pause(); }
  });
  video.addEventListener("pause", () => setPlaying(dir.on && !state.userPaused));
  video.addEventListener("play", () => setPlaying(true));
  video.addEventListener("ended", () => { setPlaying(false); update(); });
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
    if (dir.on) thawHold(); else if (video.paused && !atEnd()) startPlayback();
  }, { threshold: 0.2 }).observe(player);

  const start = tasks.find((t) => t.slug === lead) || tasks[0];
  await selectTask(start.slug);
  const select = (slug) => {
    showReplay();
    state.userPaused = false;
    return selectTask(slug, { play: true });
  };
  for (const b of openers) b.addEventListener("click", () => select(b.dataset.thOpen));
  return { select, state };
}

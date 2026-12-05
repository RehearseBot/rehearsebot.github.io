// The theatre: RehearseBot's recorded episodes (the paper's Table I, our row), from assets/data/episodes/ (written by
// scripts/export_episodes.py). The recording has one frame per control step, so a frame is a step. Under it, a
// timeline in steps: the active subtask, each program that ran on the robot (filled if its rehearsal passed, hatched
// if it was released after a failed one; green underline if it ran to its end on the robot, red if it stopped or
// raised), the Planner's reviews and slow sync's physics refits. The sandbox picture beside the video is the
// rehearsal of the program running; the inspector below shows that program, its rehearsals and its run.

const MEDIA = "assets/media/episodes/";
const DATA = "assets/data/episodes/";
const AR = { RoboDojo: [4, 3], RoboLab: [864, 480] };
const SIM_AR = { RoboDojo: [4, 3], RoboLab: [16, 9] };
const CAM = {
  RoboDojo: ["the head camera", "the same head camera"],
  RoboLab: ["the benchmark's camera, facing the robot", "the left shoulder camera"],
};
const VERDICT = {
  progress: "Progress", problem: "Problem", not_real: "Not real: a sandbox change the cameras do not show", continue: "Continue",
};
const REAL = {
  ok: ["Ran to its end", "is-ok"], halted: ["Stopped on the robot", "is-bad"], error: ["Raised an error on the robot", "is-bad"],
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

  // One recorded episode shows each task (every episode of a task starts from the same setup): its first success, or,
  // where none succeeded, its best native score (the earliest on a tie). The published build keeps only these.
  const demo = (t) => t.episodes.find((e) => e.success) || [...t.episodes].sort((a, b) => b.score - a.score || a.episode - b.episode)[0];
  // Tasks: a card each, with the last frame of its episode.
  for (const t of tasks) {
    const shown = demo(t);
    const b = document.createElement("button");
    b.type = "button";
    b.className = "th-task";
    b.setAttribute("role", "tab");
    b.dataset.task = t.slug;
    b.innerHTML = `<img src="${MEDIA}${shown.id}_last.webp" alt="" loading="lazy" width="480" height="300"><span>${esc(t.name)}<small>${t.env}</small></span>`;
    b.addEventListener("click", () => selectTask(t.slug, { play: true }));
    taskBar.append(b);
  }
  taskBar.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const all = [...taskBar.children];
    const i = all.indexOf(document.activeElement);
    if (i < 0) return;
    const next = all[(i + (e.key === "ArrowRight" ? 1 : all.length - 1)) % all.length];
    next.focus();
    next.click();
    e.preventDefault();
  });

  function selectTask(slug, { play = false } = {}) {
    const t = tasks.find((x) => x.slug === slug) || tasks[0];
    state.task = t;
    for (const b of taskBar.children) {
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
    instruction.innerHTML = `${esc(d.instruction ? `“${d.instruction}”` : state.task.name)}<small>${d.env}, ${esc(state.task.robot)}. ${d.success ? "Succeeded" : "Did not finish"}: native score ${Math.round(d.score * 100)}, ${d.steps} of ${d.limit} steps, ended by ${esc(d.ended)}.</small>`;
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
    buildTimeline(d);
    update(0);
    if (play && state.inView && !reducedMotion) {
      state.userPaused = false;
      tryPlay();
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
      b.className = `tl-run${r.rehearsal === "failed" ? " is-failed" : ""}${r.real !== "ok" ? " is-stopped" : ""}`;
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
    video.currentTime = Math.max(0, step) / state.data.fps + 0.001;
    update(step);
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
    }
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
  function tryPlay() {
    video.playbackRate = state.rate;
    video.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
  }
  playBtn.addEventListener("click", () => {
    if (video.paused) { state.userPaused = false; tryPlay(); }
    else { state.userPaused = true; video.pause(); }
  });
  video.addEventListener("pause", () => setPlaying(false));
  video.addEventListener("play", () => setPlaying(true));
  video.addEventListener("ended", () => setPlaying(false));
  video.addEventListener("seeked", () => update());
  video.addEventListener("loadedmetadata", () => { video.playbackRate = state.rate; });
  // Follow the video frame by frame while it plays.
  const follow = () => {
    if (!video.paused) update();
    if ("requestVideoFrameCallback" in video) video.requestVideoFrameCallback(follow);
    else requestAnimationFrame(follow);
  };
  if ("requestVideoFrameCallback" in video) video.requestVideoFrameCallback(follow);
  else requestAnimationFrame(follow);
  video.addEventListener("timeupdate", () => { if (!("requestVideoFrameCallback" in video)) return; update(); });

  for (const b of root.querySelectorAll("[data-th-speed] button")) {
    b.addEventListener("click", () => {
      state.rate = Number(b.dataset.rate);
      video.playbackRate = state.rate;
      for (const x of root.querySelectorAll("[data-th-speed] button")) x.setAttribute("aria-pressed", String(x === b));
    });
  }
  $("[data-th-prev]").addEventListener("click", () => seekRun(Math.max(0, state.run - 1)));
  $("[data-th-next]").addEventListener("click", () => seekRun(Math.min(state.data.runs.length - 1, state.run + 1)));

  // Play while the theatre is in view (not under reduced motion, and not after the reader paused it).
  new IntersectionObserver((entries) => {
    state.inView = entries[0].isIntersecting;
    if (!state.inView) { if (!video.paused) video.pause(); return; }
    if (!reducedMotion && !state.userPaused && video.paused) tryPlay();
  }, { threshold: 0.3 }).observe(video);

  const start = tasks.find((t) => t.slug === "stacking") || tasks[0];
  await selectTask(start.slug);
  return {
    select(slug) {
      root.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
      state.userPaused = false;
      return selectTask(slug, { play: true });
    },
    state,
  };
}

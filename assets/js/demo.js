// The demo (demo/index.html): a visitor sets a grasp in RehearseBot's reconstruction of a LIBERO scene, rehearses it there as
// often as they like and releases it once into LIBERO's own scene. The physics of both is worked out in the browser
// (try/worker.js), the program is the one shown (try/program.js), and the window is one stage (try/stage.js).
import { fileAt } from "./files.js";
import { FIRST, LIMITS, THINGS, writeProgram } from "./try/program.js";

const RATE = 2, QUICK = 9;       // how fast a run is played, and how fast the ones that "Find a grasp" tries
const root = document.querySelector("[data-demo]"), $ = (name) => root.querySelector(`[data-d-${name}]`);
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const lower = (key) => (key === "basket" || key === "table" ? key : THINGS[key].name.toLowerCase());
const sign = (v, unit) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)}${unit}`;
const escape = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const near = (v, [from, to, step]) => Math.min(to, Math.max(from, Math.round(v / step) * step));

// Why a run failed, and what to change: words for the worker's verdict.
function reason({ kind, by }, { thing }) {
  if (kind === "stopped") return `The hand came down on the ${lower(by)}${by === thing ? "" : " instead"}.`;
  if (kind === "empty") return "The fingers closed on nothing.";
  if (kind === "slipped") return `The ${lower(thing)} slipped from the fingers.`;
  if (kind === "outside") return `The ${lower(thing)} ended outside the basket.`;
  return `The arm moved the ${lower(by)}.`;
}
function advice({ kind, by }, { thing, height, side }) {
  if (kind === "stopped" && by !== thing) return "Turn it.";
  if (kind === "empty" && height > 1) return "Go lower.";
  return side ? "Bring it back over the middle." : "Turn it.";
}
const short = ({ thing, height, side, turn }) => {      // a rehearsal in a word: what was set
  const set = [turn && sign(turn, "°"), side && `${sign(side, "")} cm`, height && `${height > 0 ? "↑" : "↓"}${Math.abs(height)} cm`].filter(Boolean);
  return `${THINGS[thing].name}${set.length ? ` ${set.join(" ")}` : ""}`;
};

const settings = { ...FIRST };
// phase: loading, failed, ready, rehearsing, finding, releasing, rehearsed, released. now: the rehearsal on the stage.
const state = { phase: "loading", settings, tries: [], now: null };
let about = null, stage = null, asked = 0, playing = 0, trouble = "", touched = false;
const busy = () => ["loading", "failed", "rehearsing", "finding", "releasing"].includes(state.phase);

// ---- the worker ----
let worker = null, number = 0;
const waiting = new Map();
function open() {
  worker?.terminate();
  waiting.clear();
  worker = new Worker(new URL(fileAt("assets/js/try/worker.js"), new URL("../../", import.meta.url)), { type: "module" });
  worker.onmessage = ({ data }) => { const w = waiting.get(data.id); waiting.delete(data.id); if (data.error) w?.no(new Error(data.error)); else w?.ok(data.answer); };
  worker.onerror = (e) => { for (const w of waiting.values()) w.no(new Error(e.message || "the worker stopped")); waiting.clear(); };
}
const ask = (what, more = {}) => new Promise((ok, no) => { const id = ++number; waiting.set(id, { ok, no }); worker.postMessage({ id, ask: what, ...more }); });

// ---- the settings, the program and the hand: three views of one thing ----
const sliders = Object.fromEntries(["height", "side", "turn"].map((k) => [k, root.querySelector(`[data-set="${k}"]`)])), code = $("code"), choice = $("thing");
choice.innerHTML = Object.entries(THINGS).map(([k, t]) => `<option value="${k}">${t.name}</option>`).join("");
for (const [k, input] of Object.entries(sliders)) {
  [input.min, input.max, input.step] = LIMITS[k];
  input.addEventListener("input", () => change({ [k]: Number(input.value) }));
}
choice.addEventListener("change", () => change({ thing: choice.value }));
const words = (line, changed = []) => line.code.map((part) => (typeof part === "string" ? escape(part) : `<b${changed.includes(part.of) ? ' class="is-new"' : ""}>${escape(part.text)}</b>`)).join("");
function write(changed = []) {
  code.innerHTML = writeProgram(settings).map((line, i) => `<button type="button" class="l" data-line="${i}" tabindex="-1">${words(line, changed)}</button>`).join("");
  choice.value = settings.thing;
  for (const [k, input] of Object.entries(sliders)) {
    const [from, to] = LIMITS[k], said = sign(settings[k], k === "turn" ? "°" : " cm");
    input.value = settings[k];
    input.style.setProperty("--at", (settings[k] - from) / (to - from));
    input.setAttribute("aria-valuetext", said);
    input.closest("label").querySelector("output").textContent = said;
  }
}
function aim() {                 // where the program would close the hand
  const at = about.sandbox.start[settings.thing].at;
  stage.hand([at[0], at[1] + settings.side / 100, at[2] + settings.height / 100], (settings.turn * Math.PI) / 180);
}
function clear() {               // the stage as it was before any run
  cancelAnimationFrame(playing);
  for (const w of Object.values(stage.worlds)) { w.pose(); w.way(null); w.ends([]); w.blame(null); }
}
// Another setting is another program: what was rehearsed no longer speaks for it. Another thing starts straight again.
function change(more) {
  if (!about || state.phase === "loading") return;
  if (more.thing && more.thing !== settings.thing) more = { height: 0, side: 0, turn: 0, ...more };
  const changed = Object.keys(more).filter((k) => more[k] !== settings[k]);
  if (!changed.length) return;
  Object.assign(settings, more);
  touched = true;
  asked++;
  trouble = "";
  Object.assign(state, { phase: "ready", now: null });
  clear();
  stage.split(0);
  write(changed);
  aim();
  render();
}

// ---- playing a run ----
let shown = -1;
function put(runs, t, last) {    // side -> run, all at frame t
  for (const [side, r] of Object.entries(runs)) {
    const at = Math.min(t, r.count - 1), k = Math.min(Math.floor(at), r.count - 2);
    stage.worlds[side].pose(r.frames, k, k + 1, at - k);
    stage.worlds[side].along(at);
  }
  const first = Object.values(runs)[0], line = t >= last ? -1 : first.lines.findLastIndex((f) => f <= t);
  if (line !== shown) {
    shown = line;
    [...code.children].forEach((el, i) => el.classList.toggle("is-now", i === line));
    if (line >= 0) $("line").textContent = code.children[line].textContent;
  }
}
function play(runs, { rate = RATE, until = Infinity, mine = asked } = {}) {
  cancelAnimationFrame(playing);
  for (const [side, r] of Object.entries(runs)) stage.worlds[side].way(r);
  const last = Math.min(until, Math.max(...Object.values(runs).map((r) => r.count - 1))), fps = Object.values(runs)[0].fps;
  if (still) { put(runs, last, last); return Promise.resolve(mine === asked); }
  return new Promise((done) => {
    let t0 = 0;
    const step = (now) => {
      if (mine !== asked) return done(false);
      t0 ||= now;
      const t = Math.min(last, ((now - t0) / 1000) * fps * rate);
      put(runs, t, last);
      if (t < last) playing = requestAnimationFrame(step); else done(true);
    };
    playing = requestAnimationFrame(step);
  });
}
const pause = (ms) => new Promise((r) => setTimeout(r, still ? 0 : ms));

// How a run came out, left standing on the stage: where the thing ended, if the basket hides it, and what was in the way.
function outcome(entry) {
  const { sandbox: s, libero: r } = entry, thing = entry.settings.thing;
  const end = (side) => { const run = entry[side], n = 7 * about[side].bodies.length, body = about[side].named[thing], at = run.frames.length - n + 7 * about[side].bodies.indexOf(body); return { side, body, numbers: run.frames.slice(at, at + 7) }; };
  stage.worlds.sandbox.ends(s.verdict.checks.inside ? [end("sandbox")] : []);
  if (r) stage.worlds.libero.ends(s.verdict.checks.inside || r.verdict.checks.inside ? [end("sandbox"), end("libero")] : []);
  for (const side of ["sandbox", "libero"]) { const why = entry[side]?.verdict.why; stage.worlds[side].blame(why?.by && why.by !== thing ? why.by : null); }
}

// ---- rehearse, find, release ----
async function guarded(work) {
  const mine = ++asked;
  trouble = "";
  touched = true;
  try { await work(mine, () => mine === asked); } catch (err) {
    console.error("The program could not be run:", err);
    if (mine !== asked) return;
    trouble = "The program could not be run.";
    state.phase = "ready";
    clear();
    stage.split(0);
    aim();
    render();
  }
}
const keep = (sandbox, set) => { const entry = { n: state.tries.length + 1, settings: set, sandbox, libero: null }; state.tries.push(entry); state.now = entry; return entry; };
const rehearse = () => guarded(async (mine, current) => {
  state.phase = "rehearsing";
  state.now = null;
  stage.hand(null);
  clear();
  stage.split(0);
  render();
  const set = { ...settings }, made = await ask("run", { side: "sandbox", settings: set });
  if (!current() || !(await play({ sandbox: made }, { mine }))) return;
  outcome(keep(made, set));
  state.phase = "rehearsed";
  render();
});
// The settings near the present ones, the smallest change of the hand's turn first, then a little lower.
function nearby() {
  const [from, to] = LIMITS.turn, turns = [settings.turn];
  for (let by = 15; by <= 180; by += 15) for (const s of [1, -1]) { const t = settings.turn + s * by; if (t >= from && t <= to) turns.push(t); }
  return [0, -1].flatMap((low) => turns.map((turn) => ({ thing: settings.thing, height: low ? -1 : 0, side: 0, turn })));
}
const find = () => guarded(async (mine, current) => {
  const tried = new Set(state.tries.map((e) => JSON.stringify(e.settings))), list = nearby().filter((s) => !tried.has(JSON.stringify(s)));
  state.phase = "finding";
  state.found = 0;
  stage.hand(null);
  stage.split(0);
  let next = ask("run", { side: "sandbox", settings: list[0] });
  for (let i = 0; i < list.length; i++) {
    clear();
    Object.assign(settings, list[i]);
    write(["turn", "height", "side"]);
    state.now = null;
    render();
    const made = await next, works = made.verdict.passed;
    if (!current()) return;
    if (!works && list[i + 1]) next = ask("run", { side: "sandbox", settings: list[i + 1] });      // worked out while this one is played
    if (!(await play({ sandbox: made }, { mine, rate: works ? 4 : QUICK, until: works || made.verdict.checks.grasped ? Infinity : made.lines[6] }))) return;
    outcome(keep(made, { ...list[i] }));
    state.found++;
    if (works) break;
    render();
    await pause(380);
    if (!current()) return;
  }
  state.phase = "rehearsed";
  render();
});
const release = () => guarded(async (mine, current) => {
  const entry = state.now;
  state.phase = "releasing";
  for (const w of Object.values(stage.worlds)) { w.ends([]); w.blame(null); w.way(null); w.pose(); }
  render();
  stage.split(stage.half());
  const [made] = await Promise.all([entry.libero || ask("run", { side: "libero", settings: { ...entry.settings } }), pause(900)]);
  if (!current() || !(await play({ sandbox: entry.sandbox, libero: made }, { mine }))) return;
  entry.libero = made;
  outcome(entry);
  state.phase = "released";
  render();
});
$("rehearse").addEventListener("click", () => { if (!busy()) rehearse(); });
$("find").addEventListener("click", () => { if (!busy()) find(); });
$("release").addEventListener("click", () => { if (!busy() && state.now) release(); });

// An earlier rehearsal, back on the stage with its settings; if it was released, both sides.
$("tries").addEventListener("click", (e) => {
  const b = e.target.closest("button"), entry = b && state.tries[Number(b.dataset.n) - 1];
  if (!entry || state.phase === "loading") return;
  guarded(async (mine, current) => {
    Object.assign(settings, entry.settings);
    state.now = entry;
    stage.hand(null);
    clear();
    write();
    state.phase = entry.libero ? "releasing" : "rehearsing";
    render();
    stage.split(entry.libero ? stage.half() : 0);
    await pause(entry.libero ? 600 : 0);
    if (!current() || !(await play(entry.libero ? { sandbox: entry.sandbox, libero: entry.libero } : { sandbox: entry.sandbox }, { mine }))) return;
    outcome(entry);
    state.phase = entry.libero ? "released" : "rehearsed";
    render();
  });
});
// A line of the program, once it has run: the moment it ran.
code.addEventListener("click", (e) => {
  const b = e.target.closest("[data-line]");
  if (!b || busy() || !state.now) return;
  const run = state.now.sandbox;
  stage.worlds.sandbox.ends([]);
  put({ sandbox: run }, run.lines[Number(b.dataset.line)] + 1, run.count);
});

// ---- in the scene ----
function wire() {
  stage.onpick = (thing) => { if (!busy()) change({ thing }); };
  stage.onmove = (y, z) => { const at = about.sandbox.start[settings.thing].at; change({ side: near((y - at[1]) * 100, LIMITS.side), height: near((z - at[2]) * 100, LIMITS.height) }); };
  stage.onturn = (yaw) => change({ turn: near(((((yaw * 180) / Math.PI + 270) % 180) + 180) % 180 - 90, LIMITS.turn) });      // the hand's two fingers are alike: half a turn is none
  stage.onhover = (what) => {
    const name = $("name"), thing = what?.kind === "thing" ? what.key : null;
    name.classList.toggle("is-on", Boolean(thing));
    if (!thing) return;
    const m = stage.worlds.sandbox.byKey[thing].position, p = stage.screen([m.x, m.y, m.z + 0.1]);
    name.textContent = THINGS[thing].name;
    name.style.translate = `calc(${p.x}px - 50%) calc(${p.y}px - 100%)`;
  };
  stage.onframe = (split) => root.style.setProperty("--split", split.toFixed(4));
}
const seam = $("seam");
seam.addEventListener("pointerdown", (e) => { seam.setPointerCapture(e.pointerId); e.preventDefault(); });
seam.addEventListener("pointermove", (e) => { if (seam.hasPointerCapture(e.pointerId)) stage.split(1 - Math.min(0.8, Math.max(0.2, stage.upright() ? e.clientY / innerHeight : e.clientX / innerWidth)), true); });
seam.addEventListener("keydown", (e) => { const by = { ArrowLeft: 0.05, ArrowUp: 0.05, ArrowRight: -0.05, ArrowDown: -0.05 }[e.key]; if (by) { e.preventDefault(); stage.split(Math.min(0.8, Math.max(0.2, stage.goal.split + by))); } });

// ---- one state, one page ----
function says() {
  const { phase, now } = state, s = now?.sandbox.verdict, r = now?.libero?.verdict;
  if (trouble) return [trouble, "fail"];
  if (phase === "ready") return [touched ? "Rehearse it in the sandbox." : matchMedia("(pointer: coarse)").matches ? "Move the blue hand, or rehearse it as it is." : "Drag the blue hand, or rehearse it as it is."];
  if (phase === "rehearsing") return ["Rehearsing in the sandbox"];
  if (phase === "finding") return [`Trying grasps in the sandbox${state.found ? `: ${state.found} failed` : ""}`];
  if (phase === "releasing") return ["Released: the same program on both sides"];
  if (phase === "rehearsed") return s.passed ? [state.found ? `Found one after ${state.found} ${state.found === 1 ? "try" : "tries"}. Release it.` : "It works in the sandbox. Release it.", "pass"] : [`${reason(s.why, now.settings)} ${advice(s.why, now.settings)}`, "fail"];
  if (phase !== "released") return [""];
  const far = 100 * Math.hypot(...s.end.map((v, i) => v - r.end[i])), end = `The ${lower(now.settings.thing)} ended ${far.toFixed(1)} cm from where the sandbox had it.`;
  if (!s.passed && !r.passed) return [`It fails here too. ${reason(r.why, now.settings)}`, "fail"];
  if (s.passed && r.passed) return [`Same outcome. ${end}`, "pass"];
  return [`A different outcome. ${r.passed ? "It worked on the real side." : reason(r.why, now.settings)}`, "other"];
}
function render() {
  const { phase, now } = state, running = ["rehearsing", "finding", "releasing"].includes(phase), done = phase === "rehearsed" || phase === "released";
  if (phase !== "finding" && phase !== "rehearsed") state.found = 0;
  root.dataset.phase = phase;
  root.classList.toggle("is-running", running);
  root.classList.toggle("is-split", phase === "releasing" || phase === "released");
  root.classList.toggle("is-ready-to-release", phase === "rehearsed" && now.sandbox.verdict.passed);
  $("rehearse").disabled = busy();
  $("release").disabled = busy() || phase !== "rehearsed";
  $("release").textContent = phase === "rehearsed" && !now.sandbox.verdict.passed ? "Release anyway" : "Release";
  $("find").hidden = !(phase === "ready" || (phase === "rehearsed" && !now.sandbox.verdict.passed));
  const [text, tone = ""] = says();
  $("say").textContent = text;
  $("say").dataset.tone = tone;
  for (const side of ["sandbox", "libero"]) {
    const box = root.querySelector(`[data-d-world="${side}"]`), v = done || (phase === "finding" && now) ? now?.[side]?.verdict : null;
    for (const li of box.querySelectorAll("li")) { if (v) li.dataset.is = v.checks[li.dataset.check] ? "yes" : "no"; else delete li.dataset.is; }
    if (side === "libero") box.setAttribute("aria-hidden", String(!root.classList.contains("is-split")));
  }
  seam.tabIndex = root.classList.contains("is-split") ? 0 : -1;
  code.parentElement.classList.toggle("can-jump", phase === "rehearsed");
  for (const l of code.children) l.tabIndex = phase === "rehearsed" ? 0 : -1;
  const tries = $("tries");
  while (tries.children.length < state.tries.length) {
    const e = state.tries[tries.children.length], li = document.createElement("li");
    li.innerHTML = `<button type="button" data-n="${e.n}" class="${e.sandbox.verdict.passed ? "is-pass" : "is-fail"}"><i></i>${short(e.settings)}</button>`;
    li.firstChild.setAttribute("aria-label", `Rehearsal ${e.n}, ${short(e.settings)}: ${e.sandbox.verdict.passed ? "it works" : "it fails"}. Show it again.`);
    tries.append(li);
    tries.scrollTo({ top: tries.scrollHeight, left: tries.scrollWidth });
  }
  state.tries.forEach((e, i) => {
    const b = tries.children[i].firstChild;
    b.setAttribute("aria-current", String(e === now));
    if (e.libero && !b.querySelector("em")) b.insertAdjacentHTML("beforeend", "<em>released</em>");
  });
  stage?.free(!busy());
  root.style.setProperty("--foot", `${$("foot").offsetHeight}px`);
  if (stage) stage.inset(stage.upright() ? 84 : 24, $("foot").offsetHeight - 6, code.parentElement.offsetWidth);
}

// ---- what floats over it ----
const toggle = (button, box) => button.addEventListener("click", () => { const on = button.getAttribute("aria-expanded") !== "true"; button.setAttribute("aria-expanded", String(on)); if (box) box.hidden = !on; });
toggle($("more"));
toggle($("about"), $("about-text"));
root.addEventListener("pointerdown", (e) => { if (!e.target.closest("[data-d-about], [data-d-about-text]")) { $("about").setAttribute("aria-expanded", "false"); $("about-text").hidden = true; } });
addEventListener("keydown", (e) => { if (e.key === "Escape") { $("about").setAttribute("aria-expanded", "false"); $("about-text").hidden = true; } });
addEventListener("resize", () => render());

async function begin() {
  state.phase = "loading";
  $("load-say").textContent = "Setting up the sandbox";
  $("again").hidden = true;
  root.dataset.phase = "loading";
  try {
    open();
    const making = import("./try/stage.js");
    making.catch(() => {});
    about = await ask("start");
    const { createStage } = await making;
    stage = await createStage($("stage"), about, { reducedMotion: still });
    wire();
    state.phase = "ready";
    write();
    aim();
    render();
    stage.enter();
  } catch (err) {
    console.error("The demo could not start:", err);
    about = null;
    state.phase = root.dataset.phase = "failed";
    $("load-say").textContent = "The demo could not be loaded.";
    $("again").hidden = false;
  }
}
$("again").addEventListener("click", begin);
begin();
window.__demo = { state, waiting, change, rehearse, find, release, get stage() { return stage; } };

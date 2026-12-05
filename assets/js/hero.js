// The film at the top of the page, and the grid behind the rest of it.
//
// A fixed, full-screen canvas plays the Blender film (one episode, end to end) as the reader scrolls through the hero's
// tall track; the shown position eases after the scroll so the film glides. The crop follows each shot's point of
// interest (anchors.json "poi"), which matters on a portrait phone. Over the film, one statement at a time names the
// component on screen (data-f: its film frames), and HTML labels sit on the objects they name: every label has a film
// frame range and an anchor whose screen position per frame Blender exported (anchors2.py), mapped through the same
// crop. Frames load coarse to fine (every 32nd first); the nearest loaded frame stands in, and the labels follow the
// frame actually drawn. The film ends on a grid running to the horizon; the page draws that grid live with the film's
// last camera (grid.js), and the canvas fades into it, so the backdrop of every section is the sandbox's floor.
// Under reduced motion: one screen, the still of the fork row with the wordmark, no labels.

import { initGrid } from "./grid.js";

const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const FILM = [0.012, 0.9];   // the part of the track that plays the film; after it the canvas fades into the grid
const EDGE = 9;              // film frames a statement or a label takes to fade in or out

const code = (s) => `<code>${s}</code>`;
// The labels. at: film frames; anchor: anchors.json name (null: a fixed panel); kind: how it looks.
const LABELS = [
  { id: "ask", at: [4, 50], anchor: null, kind: "panel slot-side", html: `<span class="hl-k">Instruction</span>Put the toys in the basket.` },
  { id: "cam1", at: [50, 98], anchor: "cam1", kind: "tag cam", html: "RGB-D" },
  { id: "cam2", at: [54, 98], anchor: "cam2", kind: "tag cam", html: "RGB-D" },
  { id: "cam3", at: [58, 98], anchor: "cam3", kind: "tag cam", html: "RGB-D" },
  { id: "spec", at: [98, 198], anchor: null, kind: "panel slot-side wide-only", html:
    `<span class="hl-k">Planner · BDDL specification</span>${code("(:objects duck elephant basket table)")}${code("(:goal (and (inside duck basket)")}${code("            (inside elephant basket)))")}` },
  { id: "n-duck", at: [96, 162], anchor: "duck", kind: "tag", html: "duck" },
  { id: "n-eleph", at: [98, 162], anchor: "eleph", kind: "tag", html: "elephant" },
  { id: "n-basket", at: [100, 162], anchor: "basket", kind: "tag", html: "basket" },
  { id: "n-bowl", at: [100, 124], anchor: "bowl", kind: "tag muted", html: "not in the task: not modeled" },
  { id: "m-duck", at: [166, 202], anchor: "duck", kind: "tag", html: `duck <i>rubber · ≈ 40 g</i>` },
  { id: "m-eleph", at: [168, 202], anchor: "eleph", kind: "tag", html: `elephant <i>wood · ≈ 180 g</i>` },
  { id: "m-basket", at: [170, 202], anchor: "basket", kind: "tag", html: `basket <i>wicker · ≈ 350 g</i><b>cavity, for ${code("inside")}</b>` },
  { id: "init", at: [196, 226], anchor: null, kind: "panel slot-side", html:
    `<span class="hl-k">Initial conditions, checked in the sandbox</span>${code("ontop(duck, table) ✓")}${code("ontop(elephant, table) ✓")}${code("ontop(basket, table) ✓")}` },
  { id: "prog1", at: [222, 330], anchor: null, kind: "panel slot-side", html:
    `<span class="hl-k">Program, rehearsal 1</span>${code("d = robot.measure('rubber duck')")}${code("robot.goto(grasp(d, at='head'))")}${code("robot.gripper('close')")}${code("robot.goto(above(basket))")}${code("rehearse(p, inside(duck, basket))")}` },
  { id: "prog2", at: [330, 386], anchor: null, kind: "panel slot-side", html:
    `<span class="hl-k">Revised, rehearsal 2</span>${code("robot.goto(grasp(d, offset=0.025))")}` },
  { id: "prog3", at: [386, 448], anchor: null, kind: "panel slot-side", html:
    `<span class="hl-k">Revised, rehearsal 3</span>${code("robot.goto(grasp(d, at='base'))")}` },
  { id: "f1", at: [292, 446], anchor: "f1", kind: "tag fail", html: `✗ ${code("inside(duck, basket)")}<b>the duck is dropped</b>` },
  { id: "f2", at: [356, 446], anchor: "f2", kind: "tag fail", html: `✗ no regression<b>the duck is knocked over</b>` },
  { id: "f3", at: [436, 460], anchor: "f3", kind: "tag pass", html: `✓ ${code("inside(duck, basket)")}<b>released to the robot</b>` },
  { id: "sync", at: [544, 580], anchor: "duck", kind: "tag sync", html: `fast sync <i>Δ 1.5 cm → 0</i><b>slow sync refines the physics</b>` },
  { id: "verify", at: [578, 604], anchor: "basket", kind: "finder", html: `<span>subtask 1 ✓ <i>on the real images</i></span>` },
  { id: "fe", at: [634, 650], anchor: "fe", kind: "tag pass", html: `✓ ${code("inside(elephant, basket)")}` },
  { id: "done2", at: [676, 694], anchor: "basket", kind: "tag pass", html: `subtask 2 ✓` },
  { id: "goal", at: [680, 714], anchor: null, kind: "panel slot-side pass", html: `<span class="hl-k">Goal</span>${code("inside(duck, basket) ∧ inside(elephant, basket)")} ✓` },
];

export async function initHero(root, { reducedMotion }) {
  const doc = document.documentElement;
  const world = document.querySelector("[data-world]");
  const canvas = world.querySelector(".world-canvas");
  const gridCanvas = world.querySelector(".world-grid");
  const poster = world.querySelector(".world-still");
  const ctx = canvas.getContext("2d");
  const track = root.querySelector(".hero-track");
  const nav = document.querySelector(".nav");
  const meter = root.querySelector("[data-hero-meter]");
  const layer = root.querySelector("[data-labels]");
  const says = [...root.querySelectorAll("[data-f]")].map((el) => ({ el, at: el.dataset.f.split(",").map(Number) }));
  const [manifest, A] = await Promise.all([
    fetch("assets/media/hero/frames.json").then((r) => r.json()),
    fetch("assets/media/hero/anchors.json").then((r) => r.json()),
  ]);
  const small = window.innerWidth <= 760;
  const set = small ? manifest.small : manifest.large;
  const step = small ? 2 : 1;                 // a phone gets every other film frame
  const N = set.count, NF = A.frames;
  const url = (i) => `${set.dir}/${String(i).padStart(4, "0")}.webp`;
  const grid = initGrid(gridCanvas, A.camera_end);

  const frames = new Array(N).fill(null);
  let still = null;                            // reduced motion: the fork row
  if (reducedMotion) {
    still = new Image();
    still.src = manifest.reduced[small ? "small" : "large"];
    still.decode().then(() => { shown.k = -2; kick(); }).catch(() => {});
  } else {
    // Load order: 0, the last, then every 32nd, 16th, 8th, 4th, 2nd, then the rest; six at a time.
    const order = [];
    const seen = new Set();
    for (const s of [N, 32, 16, 8, 4, 2, 1]) for (let i = 0; i < N; i += s) if (!seen.has(i)) { seen.add(i); order.push(i); }
    if (!seen.has(N - 1)) order.splice(1, 0, N - 1);
    let next = 0;
    const pump = () => {
      if (next >= order.length) return;
      const i = order[next++];
      const img = new Image();
      img.decoding = "async";
      img.src = url(i);
      img.decode().then(() => { frames[i] = img; shown.k = -2; kick(); }).catch(() => {}).finally(pump);
    };
    for (let k = 0; k < 6; k++) pump();
  }

  // The labels' elements, made once; each frame only their position and opacity change.
  const labels = reducedMotion ? [] : LABELS.map((l) => {
    const el = document.createElement("div");
    el.className = `hl ${l.kind.split(" ").map((k) => `hl-${k}`).join(" ")}`;
    el.innerHTML = l.anchor ? `<i class="hl-pin"></i><div class="hl-box">${l.html}</div>` : `<div class="hl-box">${l.html}</div>`;
    layer.append(el);
    return { ...l, el, box: el.querySelector(".hl-box"), w: 0, h: 0, a: -1 };
  });
  // Sizes, and the places of the fixed panels and statements, which tags must not cover (they do not move).
  const rectOf = (el) => { const r = el.getBoundingClientRect(); return r.width ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null; };
  const measureLabels = () => {
    for (const l of labels) { l.w = l.box.offsetWidth; l.h = l.box.offsetHeight; if (!l.anchor) l.rect = rectOf(l.box); }
    for (const s of says) s.rect = rectOf(s.el.querySelector(".say-title")?.parentElement || s.el);
  };

  function nearest(i) {
    if (frames[i]) return i;
    for (let d = 1; d < N; d++) {
      if (i - d >= 0 && frames[i - d]) return i - d;
      if (i + d < N && frames[i + d]) return i + d;
    }
    return -1;
  }

  let dpr = 1, cssW = 0, cssH = 0;
  let shown = { k: -1, W: 0 };
  function size() {
    dpr = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2);
    cssW = canvas.clientWidth; cssH = canvas.clientHeight;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    grid.size(); grid.draw(0);
    measureLabels();
    shown = { k: -1, W: 0 };
    // the poster, shown until the first frame is drawn, takes frame 0's crop, so nothing jumps when the canvas takes over
    const c0 = crop(0);
    poster.style.objectPosition = `${c0.ox.toFixed(1)}px ${c0.oy.toFixed(1)}px`;
  }

  // The cover crop of a film frame, centred on the frame's point of interest where the screen crops it (CSS pixels).
  function crop(f) {
    const s = Math.max(cssW / A.w, cssH / A.h), dw = A.w * s, dh = A.h * s;
    const poi = A.anchors.poi[Math.min(NF - 1, Math.max(0, f))];
    const ox = Math.min(0, Math.max(cssW - dw, cssW / 2 - poi[0] * dw));
    const oy = Math.min(0, Math.max(cssH - dh, cssH / 2 - poi[1] * dh));
    return { ox, oy, dw, dh };
  }
  function place(anchor, f, c) {
    const a = A.anchors[anchor][Math.min(NF - 1, Math.max(0, f))];
    return { x: c.ox + a[0] * c.dw, y: c.oy + a[1] * c.dh, vis: a[2] };
  }

  let ff = 0;                                   // the film frame the drawn picture belongs to
  function draw(p) {
    const want = Math.round(clamp((p - FILM[0]) / (FILM[1] - FILM[0])) * (NF - 1) / step);
    const k = reducedMotion ? -3 : nearest(Math.min(N - 1, want));
    if (k === shown.k && canvas.width === shown.W) return;
    const img = reducedMotion ? still : frames[k];
    if (!img || !img.complete || !img.naturalWidth) return;   // nothing to draw yet: the poster stays
    ff = reducedMotion ? (manifest.reduced.frame ?? 440) : k * step;
    const c = crop(ff);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, c.ox * dpr, c.oy * dpr, c.dw * dpr, c.dh * dpr);
    shown = { k, W: canvas.width };
    if (!world.classList.contains("is-live")) world.classList.add("is-live");
  }

  function drawLabels(f, alpha) {
    if (!labels.length) return;
    const c = crop(f);
    const top = (nav?.offsetHeight || 56) + 8, pad = 10;
    // what a tag must not cover: the panels and the statement on screen now
    const blocks = [...labels.filter((l) => !l.anchor && l.a > 0.05 && l.rect).map((l) => l.rect),
                    ...says.filter((s) => s.a > 0.3 && s.rect).map((s) => s.rect)];
    const hits = (x0, y0, x1, y1) => blocks.some((b) => x0 < b.r && x1 > b.l && y0 < b.b && y1 > b.t);
    for (const l of labels.filter((l) => !l.anchor).concat(labels.filter((l) => l.anchor))) {
      let a = Math.min(clamp((f - l.at[0]) / EDGE), clamp((l.at[1] - f) / EDGE)) * alpha;
      let x = 0, y = 0;
      let below = false, dx = 0;
      if (a > 0 && l.anchor) {
        const q = place(l.anchor, f, c);
        x = q.x; y = q.y;
        if (!q.vis || x < pad || x > cssW - pad || y < top || y > cssH - pad) a = 0;   // off the crop: hidden
        // the box sits above its pin, pushed sideways so it never leaves the screen; below it when there is no room
        // above or the place above is taken by a panel or a statement; hidden when both are
        const half = l.w / 2;
        dx = Math.min(Math.max(x, pad + half), cssW - pad - half) - x;
        const x0 = x + dx - half, x1 = x + dx + half;
        const upOk = y - l.h - 22 >= top && !hits(x0, y - l.h - 18, x1, y), downOk = y + l.h + 22 <= cssH && !hits(x0, y, x1, y + l.h + 18);
        if (l.kind !== "finder" && !upOk) { if (downOk) below = true; else a = 0; }
        // a placed tag is taken space for the tags after it (they flip or hide rather than overlap)
        if (a > 0 && l.kind !== "finder") blocks.push(below ? { l: x0, t: y, r: x1, b: y + l.h + 18 } : { l: x0, t: y - l.h - 18, r: x1, b: y });
      }
      a = Math.round(a * 100) / 100;
      if (a !== l.a) { l.el.style.setProperty("--a", a); l.el.classList.toggle("is-on", a > 0); l.a = a; }
      if (a > 0 && l.anchor) {
        l.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
        l.el.style.setProperty("--dx", `${dx.toFixed(1)}px`);
        l.el.classList.toggle("is-below", below);
        if (l.kind === "finder") l.el.style.setProperty("--fw", `${(0.21 * c.dw).toFixed(0)}px`);   // frames the basket
      }
    }
  }

  // The shown progress eases toward the scroll's, so the film glides rather than steps.
  let target = 0, cur = 0, raf = 0, shade = 0;
  function measure() {
    const r = track.getBoundingClientRect();
    const vh = window.innerHeight;
    target = clamp(-r.top / Math.max(1, track.offsetHeight - vh));
    // after the hero: darken the grid under the sections and let it drift slowly closer
    const past = vh - r.bottom;
    shade = clamp(past / (vh * 0.9));
    doc.style.setProperty("--shade", shade.toFixed(3));
    const rest = Math.max(1, doc.scrollHeight - track.offsetHeight);
    doc.style.setProperty("--depth", clamp(past / rest).toFixed(4));
    nav?.classList.toggle("is-over", r.bottom > (nav?.offsetHeight || 56));
  }
  function frame() {
    raf = 0;
    cur = reducedMotion ? target : cur + (target - cur) * 0.14;
    if (Math.abs(target - cur) < 0.0004) cur = target;
    const p = cur;
    // the film's frame for the statements: continuous, so they fade smoothly between drawn frames
    const fc = reducedMotion ? NF - 1 : clamp((p - FILM[0]) / (FILM[1] - FILM[0])) * (NF - 1);
    const out = reducedMotion ? shade : smooth(FILM[1], 1, p);      // the canvas fades into the grid
    canvas.style.opacity = (1 - out).toFixed(3);
    root.style.setProperty("--cue", (1 - smooth(0, 0.012, p)).toFixed(3));
    if (meter) {
      meter.style.width = `${(clamp((p - FILM[0]) / (FILM[1] - FILM[0])) * 100).toFixed(2)}%`;
      meter.parentElement.style.opacity = (smooth(0, 0.012, p) * (1 - smooth(FILM[1] - 0.02, FILM[1], p))).toFixed(3);
    }
    let say = 0;
    for (const s of says) {
      const a = reducedMotion ? (s.el.classList.contains("hero-end") ? 1 : 0)
        : Math.min(clamp((fc - s.at[0]) / EDGE), clamp((s.at[1] - fc) / EDGE));
      s.el.style.setProperty("--a", a.toFixed(3));
      s.el.classList.toggle("is-on", a > 0.5);
      s.a = a;
      if (!s.el.classList.contains("hero-end")) say = Math.max(say, a);
    }
    root.style.setProperty("--say", say.toFixed(3));
    draw(p);
    drawLabels(ff, 1 - out);
    if (cur !== target) kick();
  }
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }
  const onScroll = () => { measure(); kick(); };

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", () => { size(); onScroll(); });
  document.fonts?.ready.then(() => { measureLabels(); kick(); });
  size();
  measure();
  cur = target;
  kick();
  return { kick };
}

// The film at the top of the page, and the grid behind the rest of it.
//
// A fixed, full-screen canvas plays the Blender film (one episode, end to end) as the reader scrolls through the hero's
// tall track; the shown position eases after the scroll so the film glides. The crop follows each shot's point of
// interest (anchors.json "poi"), which matters on a portrait phone. Over the film, one statement at a time names the
// component on screen (data-f: its film frames), and HTML labels sit on the objects they name: every label has a film
// frame range and an anchor whose screen position per frame Blender exported (anchors3.py), mapped through the same
// crop. Frames load coarse to fine (every 32nd first) as compressed bytes and are decoded off the main thread, only
// a short window of them around the shown frame and ahead in the scroll's direction (holding all 800 decoded, 8 MB
// each, made the browser drop them and decode again on the main thread mid-scroll); the nearest decoded frame stands
// in, and the labels follow the frame actually drawn. The film ends on a grid running to the horizon; the page draws that grid live with the film's
// last camera (grid.js), and the canvas fades into it, so the backdrop of every section is the sandbox's floor.
// Under reduced motion: one screen, the still of the fork row with the wordmark, no labels.

import { initGrid } from "./grid.js";

const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const FILM = [0.012, 0.9];   // the part of the track that plays the film; after it the canvas fades into the grid
const EDGE = 9;              // film frames a statement or a label takes to fade in or out
const ASK_EDGE = 0.3;        // screens of scroll the opening question or answer takes to fade in or out (eased)

const code = (s) => `<code>${s}</code>`;
// The labels. The names give way to the masses at 140, while every object is still in view: in the physics shot the
// camera turns to the rack and the tubes leave the frame. at: film frames; anchor: anchors.json name (null: a fixed panel); kind: how it looks.
const LABELS = [
  { id: "ask", at: [4, 50], anchor: null, kind: "panel slot-side", html: `<span class="hl-k">Instruction</span>Load the three sample tubes into the rack.<br>Never tip a sample tube or a reagent bottle.` },
  { id: "cam1", at: [50, 98], anchor: "cam1", kind: "tag cam", html: "RGB-D" },
  { id: "cam2", at: [54, 98], anchor: "cam2", kind: "tag cam", html: "RGB-D" },
  { id: "cam3", at: [58, 98], anchor: "cam3", kind: "tag cam", html: "RGB-D" },
  { id: "spec", at: [98, 198], anchor: null, kind: "panel slot-top wide-only", html:
    `<span class="hl-k">Planner · BDDL specification</span>${code("(:objects tube_1 tube_2 tube_3 bottle_1 … bottle_5 rack)")}${code("(:goal (and (inside tube_1 rack) (inside tube_2 rack)")}${code("            (inside tube_3 rack)))")}` +
    `<span class="hl-k hl-k-rule">Safety constraints</span>${code("(:constraints (and")}${code("  (always (forall (?t - sample_tube) (upright ?t)))")}${code("  (always (forall (?b - reagent_bottle) (upright ?b)))))")}` },
  { id: "never", at: [96, 404], anchor: null, kind: "panel slot-foot narrow-only rule", html: `never: a tube or bottle tipped` },
  { id: "n-tube", at: [92, 124], anchor: "tube1", kind: "tag", html: "tube_1" },
  { id: "n-bottles", at: [100, 140], anchor: "bottles", kind: "tag", html: "bottle_1 … bottle_5" },
  { id: "n-rack", at: [110, 140], anchor: "rack", kind: "tag", html: "rack" },
  { id: "n-notebook", at: [108, 136], anchor: "notebook", kind: "tag muted", html: "not in the task: not modeled" },
  { id: "m-tube", at: [140, 166], anchor: "tube1", kind: "tag", html: `tube <i>PP · ≈ 15 g</i>` },
  { id: "m-bottles", at: [140, 168], anchor: "bottle1", kind: "tag", html: `bottle <i>HDPE, filled · ≈ 550 g</i>` },
  { id: "m-rack", at: [140, 202], anchor: "rack", kind: "tag", html: `rack <i>PP</i><b>12 cavities, for ${code("inside")}</b>` },
  { id: "init", at: [196, 226], anchor: null, kind: "panel slot-side", html:
    `<span class="hl-k">Initial conditions, checked in the sandbox</span>${code("upright(tube_1 … tube_3) ✓")}${code("upright(bottle_1 … bottle_5) ✓")}${code("ontop(rack, bench) ✓")}` },
  { id: "prog1", at: [222, 300], anchor: null, kind: "panel slot-side", html:
    `<span class="hl-k">Program, rehearsal 1</span>${code("t = robot.measure('sample tube 1')")}${code("robot.goto(grasp(t, at='cap'))")}${code("robot.gripper('close')")}${code("robot.goto(above(rack, slot=1), speed=1.0)")}${code("rehearse(p, inside(tube_1, rack))")}` },
  { id: "prog2", at: [300, 400], anchor: null, kind: "panel slot-side", html:
    `<span class="hl-k">Revised, rehearsal 2</span>${code("robot.goto(grasp(t, at='body'))")}${code("robot.goto(above(rack, slot=1),")}${code("          height=0.05, speed=0.4)")}` },
  { id: "prog3", at: [400, 452], anchor: null, kind: "panel slot-side", html:
    `<span class="hl-k">Revised, rehearsal 3</span>${code("robot.goto(above(rack, slot=1, z=0.30))")}${code("robot.goto(into(rack, slot=1))")}` },
  { id: "f1", at: [282, 454], anchor: "f1", kind: "tag fail", html: `✗ ${code("always (upright tube_1)")}<b>the tube swings past 20°</b>` },
  { id: "count", at: [342, 400], anchor: "front", kind: "tag fail", count: "down_f2", html: `✗ ${code("always (upright ?b)")}<b>bottles down: {n} of 5</b>` },
  { id: "f2", at: [400, 454], anchor: "f2", kind: "tag fail", html: `goal ✓ · constraint ✗<b>rejected: the bottles fall</b>` },
  { id: "f3", at: [440, 460], anchor: "f3", kind: "tag pass", html: `goal ✓ · constraints ✓<b>released to the robot</b>` },
  { id: "sync", at: [548, 584], anchor: "tube1", kind: "tag sync", html: `fast sync <i>Δ 1.4 cm → 0</i><b>slow sync refines the physics</b>` },
  { id: "verify", at: [584, 606], anchor: "rack", kind: "finder", html: `<span>tube 1 ✓ <i>on the real images</i></span>` },
  { id: "s2", at: [622, 640], anchor: "s2", kind: "tag pass", html: `✓ ${code("inside(tube_2, rack)")}` },
  { id: "s3", at: [675, 693], anchor: "s3", kind: "tag pass", html: `✓ ${code("inside(tube_3, rack)")}` },
  { id: "goal", at: [716, 756], anchor: null, kind: "panel slot-side pass", html: `<span class="hl-k">Goal</span>${code("inside(tube_1 … tube_3, rack) ✓")}${code("every tube and bottle upright ✓")}` },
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
  // The page opens on a question and its answer over the film's first frame (data-sv: the screens of scroll each one is
  // on); the film plays after the track's --pre screens, at the pace it had before.
  const asks = [...root.querySelectorAll("[data-sv]")].map((el) => ({ el, at: el.dataset.sv.split(",").map(Number) }));
  const askEnd = Math.max(0, ...asks.map((q) => q.at[1]));
  // An element's words, each in a span of class cls; a word inside an emphasis (<em class="k-twin">) keeps its class.
  // Text right after a word with no space between (the full stop after an emphasis) joins that word, in its own colour,
  // so a line never breaks before it.
  const splitWords = (el, cls) => {
    const words = [];
    const nodes = [...el.childNodes];
    el.textContent = "";
    let glued = false;
    for (const n of nodes) {
      const k = n.nodeType === 1 ? n.className : "";
      for (const part of n.textContent.split(/(\s+)/)) {
        if (!part) continue;
        if (/^\s+$/.test(part)) { el.append(" "); glued = false; continue; }
        if (glued && words.length) {
          const tail = document.createElement("span");
          tail.className = k || "k-plain";
          tail.textContent = part;
          words[words.length - 1].append(tail);
          continue;
        }
        glued = true;
        const w = document.createElement("span");
        w.className = k ? `${cls} ${k}` : cls;
        w.textContent = part;
        el.append(w);
        words.push(w);
      }
    }
    return words;
  };
  // The loader (index.html [data-loader]; the owner, 2026-12-09: "加载page的时候做个loading的动画。之后加载出来这个coding
  // agent的字从画面里浮现出来然后开始"). It stays until the opening can play: the first frame drawn, the film frames the
  // opening scrubs (0 to --pre-to) loaded, the fonts in (2.5 s at most for them); at least 0.9 s from the page's start,
  // so it never flashes, and at most 8 s. A reader sent to a section (a #), or past the opening, does not wait for it.
  // Then .is-ready on <html>: the loader lifts, the scene settles and the first line surfaces word by word (site.css).
  const loaderBar = document.querySelector("[data-loader] .loader-bar i");
  // the opening's lines, word by word, to surface in turn as their page is reached (site.css)
  for (const el of root.querySelectorAll(".hero-lead .ask-open, .hero-lead .ask-why, .hero-lead .ask-big, .hero-answer .ask-big, .hero-answer .ask-lead"))
    splitWords(el, "wi").forEach((w, i) => w.style.setProperty("--i", i));
  let isReady = false, fontsIn = false, drawn = false, openNeed = 1, openHave = 0;
  // page 1's scenes and words (see holdForIntro below): whether a scroll has asked them to hurry, whether they are done
  const lead = root.querySelector(".hero-lead"), cueEl = root.querySelector(".hero-cue");
  let hurry = false, readyAt = 0, introDone = reducedMotion || !lead || typeof document.getAnimations !== "function";
  const goReady = () => {
    if (isReady) return;
    isReady = true;
    readyAt = performance.now();
    doc.classList.add("is-ready");
    if (hurry) requestAnimationFrame(() => requestAnimationFrame(speedUp));
    setTimeout(() => { introDone = true; }, 9500);   // whatever happens, scrolling is never held for long
  };
  function checkReady() {
    if (isReady) return;
    if (loaderBar) loaderBar.style.setProperty("--p", ((Math.min(openHave, openNeed) + drawn + fontsIn) / (openNeed + 2)).toFixed(3));
    if (drawn && fontsIn && openHave >= openNeed) setTimeout(goReady, Math.max(0, 900 - performance.now()));
  }
  setTimeout(goReady, 8000);
  if (reducedMotion || location.hash.length > 1 || track.getBoundingClientRect().bottom < 0) goReady();
  Promise.race([document.fonts ? document.fonts.ready : Promise.resolve(), new Promise((r) => setTimeout(r, 2500))])
    .then(() => { fontsIn = true; checkReady(); });

  // While page 1's scenes play, a scroll plays them faster instead of turning the page (the owner, 2026-12-09: "如果动画
  // 展示中user scroll了直接跳过这个page, 我觉得不好，scroll的话就是加速展示，而不是跳过"): on page 1, until its scenes and
  // words have finished, a scroll down (the wheel, a swipe, the keys) is held and every animation on page 1 runs six
  // times as fast; after that a scroll turns the page as before. A scroll while the loader is up is held too, and the
  // scenes start fast.
  const introAnims = () => document.getAnimations().filter((a) => {
    const t = a.effect && a.effect.target;
    return t && (lead.contains(t) || (cueEl && cueEl.contains(t))) && a.effect.getComputedTiming().endTime !== Infinity;
  });
  function speedUp() { hurry = true; for (const a of introAnims()) if (a.playbackRate < 6) a.playbackRate = 6; }
  function introPlaying() {
    if (introDone) return false;
    if (!isReady || performance.now() - readyAt < 400) return true;
    if (introAnims().some((a) => a.playState !== "finished")) return true;
    introDone = true;
    return false;
  }
  function holdForIntro(e) {
    if (introDone || -track.getBoundingClientRect().top / window.innerHeight > 0.02) return;
    if (e.type === "wheel" && e.deltaY <= 0) return;
    if (e.type === "keydown" && !["ArrowDown", "PageDown", " ", "Spacebar", "End"].includes(e.key)) return;
    if (!introPlaying()) return;
    e.preventDefault();
    speedUp();
  }
  window.addEventListener("wheel", holdForIntro, { passive: false });
  window.addEventListener("touchmove", holdForIntro, { passive: false });
  window.addEventListener("keydown", holdForIntro);

  const [manifest, A] = await Promise.all([
    fetch("assets/media/hero/frames.json").then((r) => r.json()),
    fetch("assets/media/hero/anchors.json").then((r) => r.json()),
  ]);
  const small = window.innerWidth <= 760;
  const NF = A.frames;
  const grid = initGrid(gridCanvas, A.camera_end);
  // The frames. A phone in portrait gets a full-resolution band around the crop's point, every other film frame; any
  // other screen gets whole frames. A screen that grows wider than the band (a phone turned sideways) switches to
  // whole frames for good.
  const bandFits = () => !!manifest.band && window.innerWidth <= 760
    && window.innerWidth / Math.max(1, window.innerHeight) <= manifest.band.w / manifest.band.h;
  let band = !reducedMotion && bandFits();
  let set, step, N, blobs = [], gen = 0;
  const url = (i) => `${set.dir}/${String(i).padStart(4, "0")}.webp`;
  // decoded frames: index -> ImageBitmap (or a decoded <img> where createImageBitmap is missing), at most CAP of them
  const bitmaps = new Map(), decoding = new Set();
  let CAP = 24, want = 0, dir = 1;
  const AHEAD = 12, BEHIND = 4;              // the decode window: frames ahead in the scroll's direction, and behind
  const release = (b) => { if (b.close) b.close(); else if (b.src) URL.revokeObjectURL(b.src); };
  const decodeBlob = (b) => typeof createImageBitmap === "function" ? createImageBitmap(b)
    : new Promise((ok, no) => { const img = new Image(); img.src = URL.createObjectURL(b); img.decode().then(() => ok(img), no); });

  let still = null;                            // reduced motion: the fork row
  // The frames are fetched once the reader is within a screen and a half of the film (a reload mid-page does not
  // spend the reader's bandwidth on a film they have scrolled past); load() picks the set and, once started, fetches.
  let started = false;
  function load() {
    set = band ? manifest.band : manifest.large;
    step = band ? manifest.band.step : 1;
    N = set.count;
    blobs = new Array(N).fill(null);
    for (const b of bitmaps.values()) release(b);
    bitmaps.clear(); decoding.clear();
    // decoded frames kept: about 100 MB on a phone (the band), 200 MB on a wide screen, and always the decode window
    CAP = Math.max(AHEAD + BEHIND + 4, Math.round((band ? 100e6 : 200e6) / (set.w * set.h * 4)));
    const g = ++gen;                           // a newer set ignores the older set's loads
    if (!started) return;
    // Load order: the opening's frames (0 to --pre-to) in order, as the reader reads over them slowly and the loader waits
    // for them; then the last; then every 32nd, 16th, 8th, 4th, 2nd, then the rest; six at a time.
    openNeed = Math.min(N, Math.floor(preTo / step) + 1);
    openHave = 0;
    const order = [];
    const seen = new Set();
    for (let i = 0; i < openNeed; i++) { seen.add(i); order.push(i); }
    for (const s of [N, 32, 16, 8, 4, 2, 1]) for (let i = 0; i < N; i += s) if (!seen.has(i)) { seen.add(i); order.push(i); }
    if (!seen.has(N - 1)) order.splice(openNeed, 0, N - 1);
    let next = 0;
    const pump = () => {
      if (g !== gen || next >= order.length) return;
      const i = order[next++];
      fetch(url(i), { priority: i < openNeed ? "high" : "low" }).then((r) => (r.ok ? r.blob() : Promise.reject(r.status)))
        .then((b) => { if (g === gen) { blobs[i] = b; if (i < openNeed) { openHave++; checkReady(); } schedule(); } })
        .catch(() => {}).finally(pump);
    };
    for (let k = 0; k < 6; k++) pump();
  }
  if (reducedMotion) {
    still = new Image();
    still.src = manifest.reduced[small ? "small" : "large"];
    still.decode().then(() => { shown.k = -2; kick(); }).catch(() => {});
  } else load();

  // The labels' elements, made once; each frame only their position and opacity change.
  const labels = reducedMotion ? [] : LABELS.map((l) => {
    const el = document.createElement("div");
    el.className = `hl ${l.kind.split(" ").map((k) => `hl-${k}`).join(" ")}`;
    el.dataset.id = l.id;
    const html = l.count ? l.html.replace("{n}", "0") : l.html;
    el.innerHTML = l.anchor ? `<i class="hl-pin"></i><div class="hl-box">${html}</div>` : `<div class="hl-box">${html}</div>`;
    layer.append(el);
    return { ...l, el, box: el.querySelector(".hl-box"), w: 0, h: 0, a: -1, n: 0 };
  });
  // Sizes, and the places of the fixed panels and statements, which tags must not cover (they do not move).
  const rectOf = (el) => { const r = el.getBoundingClientRect(); return r.width ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null; };
  const measureLabels = () => {
    for (const l of labels) { l.w = l.box.offsetWidth; l.h = l.box.offsetHeight; if (!l.anchor) l.rect = rectOf(l.box); }
    for (const s of says) s.rect = rectOf(s.el.querySelector(".say-title")?.parentElement || s.el);
  };

  // the decoded frame nearest to i (on a tie, the one the scroll is heading to)
  function nearest(i) {
    let best = -1, bd = Infinity;
    for (const k of bitmaps.keys()) {
      const d = Math.abs(k - i) + ((k - i) * dir < 0 ? 0.5 : 0);
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  }
  // The frame loaded (as bytes) nearest to i, searching outward.
  function nearestBlob(i) {
    for (let d = 0; d < N; d++) {
      if (i + d * dir >= 0 && i + d * dir < N && blobs[i + d * dir]) return i + d * dir;
      if (i - d * dir >= 0 && i - d * dir < N && blobs[i - d * dir]) return i - d * dir;
    }
    return -1;
  }
  // Decode, two at a time, the frames the reader is about to see: the wanted one, then ahead in the scroll's direction
  // (three times as far as behind it), within the window; when none of those has loaded, the nearest that has.
  function schedule() {
    if (reducedMotion) return;
    const g = gen;
    while (decoding.size < 2) {
      let pick = -1;
      for (let d = 0; d <= AHEAD && pick < 0; d++) {
        for (const i of d <= BEHIND && d > 0 ? [want + d * dir, want - d * dir] : [want + d * dir]) {
          if (i >= 0 && i < N && blobs[i] && !bitmaps.has(i) && !decoding.has(i)) { pick = i; break; }
        }
      }
      if (pick < 0) {
        const k = nearest(want), b = nearestBlob(want);
        if (b >= 0 && !bitmaps.has(b) && !decoding.has(b) && (k < 0 || Math.abs(b - want) < Math.abs(k - want))) pick = b;
      }
      if (pick < 0) return;
      const i = pick;
      decoding.add(i);
      decodeBlob(blobs[i]).then((bm) => {
        if (g !== gen) { release(bm); return; }
        bitmaps.set(i, bm);
        // over the cap: drop the frames furthest from the wanted one (never the one on screen)
        while (bitmaps.size > CAP) {
          let far = -1, fd = -1;
          for (const k of bitmaps.keys()) if (k !== shown.k && Math.abs(k - want) > fd) { fd = Math.abs(k - want); far = k; }
          if (far < 0) break;
          release(bitmaps.get(far)); bitmaps.delete(far);
        }
        kick();
      }).catch(() => {}).finally(() => { decoding.delete(i); if (g === gen) schedule(); });
    }
  }

  let dpr = 1, cssW = 0, cssH = 0;
  let shown = { k: -1, W: 0 };
  // the opening: its screens (the track's --pre) play the film's frames 0 to --pre-to, slowly, under the question and
  // the answer; past them the film keeps its old pace
  let pre = 0, preTo = 0;
  function size() {
    const cs = getComputedStyle(track);
    pre = parseFloat(cs.getPropertyValue("--pre")) || 0;
    preTo = parseFloat(cs.getPropertyValue("--pre-to")) || 0;
    cssW = canvas.clientWidth; cssH = canvas.clientHeight;
    // the canvas holds no more pixels than the film shows at this size (a finer canvas only upscales, at a cost on
    // every frame): the screen's density, at most the film's pixels per CSS pixel of the cover crop
    const filmPx = 1 / Math.max(cssW / A.w, cssH / A.h, 1e-6);
    dpr = Math.max(0.5, Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2, filmPx));
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    grid.size(); grid.draw(0);
    measureLabels();
    shown = { k: -1, W: 0 };
    if (band && !bandFits()) { band = false; load(); }   // wider than the band now: whole frames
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
    const w = Math.min(N - 1, Math.round(clamp((p - FILM[0]) / (FILM[1] - FILM[0])) * (NF - 1) / step));
    if (!reducedMotion && w !== want) { dir = w > want ? 1 : -1; want = w; schedule(); }
    const k = reducedMotion ? -3 : nearest(want);
    if (k === shown.k && canvas.width === shown.W && shown.gen === gen) return;
    const img = reducedMotion ? still : bitmaps.get(k);
    if (!img || !img.width) return;   // nothing decoded yet: the poster stays
    ff = reducedMotion ? (manifest.reduced.frame ?? 446) : k * step;
    const c = crop(ff);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!reducedMotion && band) {               // the band, at its place in the whole frame
      const f = c.dw / set.fw;
      ctx.drawImage(img, (c.ox + set.x0[k] * f) * dpr, c.oy * dpr, set.w * f * dpr, c.dh * dpr);
    } else ctx.drawImage(img, c.ox * dpr, c.oy * dpr, c.dw * dpr, c.dh * dpr);
    shown = { k, W: canvas.width, gen };
    if (!world.classList.contains("is-live")) { world.classList.add("is-live"); drawn = true; checkReady(); }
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
      if (l.count && a > 0) {           // a live count (fork 2's fallen bottles): the frame drawn decides it
        const n = A.counts[l.count][Math.min(NF - 1, Math.max(0, f))];
        if (n !== l.n) { l.box.innerHTML = l.html.replace("{n}", n); l.n = n; }
      }
      a = Math.round(a * 100) / 100;
      if (a !== l.a) { l.el.style.setProperty("--a", a); l.el.classList.toggle("is-on", a > 0); l.a = a; }
      if (a > 0 && l.anchor) {
        put(l.el, "transform", `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`);
        put(l.el, "--dx", `${dx.toFixed(1)}px`);
        l.el.classList.toggle("is-below", below);
        if (l.kind === "finder") put(l.el, "--fw", `${(0.21 * c.dw).toFixed(0)}px`);   // frames the rack
      }
    }
  }

  // Style writes happen only when a value changes, on the element that uses it: a custom property set on the page's
  // root restyled every element of the page on every scrolled frame.
  const last = new WeakMap();
  const put = (el, k, v) => {
    if (!el) return;
    let m = last.get(el);
    if (!m) last.set(el, (m = {}));
    if (m[k] === v) return;
    m[k] = v;
    if (k.startsWith("--")) el.style.setProperty(k, v); else el.style[k] = v;
  };
  const stage = root.querySelector(".hero-stage"), cue = root.querySelector(".hero-cue");

  // The shown progress eases toward the scroll's, so the film glides rather than steps.
  let target = 0, cur = 0, raf = 0, shade = 0, moved = false, late = false;
  let screens = 0, curS = 0;                    // the scroll in screens from the top, for the opening question and answer
  function measure() {
    const r = track.getBoundingClientRect();
    const vh = window.innerHeight;
    screens = -r.top / vh;
    const D = (track.offsetHeight - vh) / vh;                    // the track's scroll, in screens
    const pF = pre > 0 ? FILM[0] + (preTo / (NF - 1)) * (FILM[1] - FILM[0]) : 0;   // the progress the opening ends on
    target = pre > 0 && screens < pre ? clamp(screens / pre) * pF
      : clamp(pF + ((screens - pre) / Math.max(1e-6, D - pre)) * (1 - pF));
    // after the hero: darken the grid under the sections and let it drift slowly closer
    const past = vh - r.bottom;
    shade = clamp(past / (vh * 0.9));
    if (!started && !reducedMotion && past < vh * 1.5) { started = true; load(); }
    if (r.bottom < 0) goReady();                // a reload far down the page: no waiting for the opening
    stage.classList.toggle("is-gone", r.bottom <= 0);   // scrolled away: the closing floor stops gliding
    put(world, "--shade", shade.toFixed(3));
    const rest = Math.max(1, doc.scrollHeight - track.offsetHeight);
    put(world, "--depth", clamp(past / rest).toFixed(3));
    nav?.classList.toggle("is-over", r.bottom > (nav?.offsetHeight || 56));
  }
  function frame() {
    raf = 0;
    if (moved) { moved = false; measure(); }   // read the scroll here, once a frame, before anything is written
    cur = reducedMotion ? target : cur + (target - cur) * 0.14;
    if (Math.abs(target - cur) < 0.0004) cur = target;
    curS = reducedMotion ? screens : curS + (screens - curS) * 0.14;
    if (Math.abs(screens - curS) < 0.002) curS = screens;
    for (const q of asks) {
      const a = reducedMotion ? 0 : smooth(0, 1, Math.min(clamp((curS - q.at[0]) / ASK_EDGE), clamp((q.at[1] - curS) / ASK_EDGE)));
      put(q.el, "--a", a.toFixed(3));
      q.el.classList.toggle("is-on", a > 0.5);
    }
    // the veil stays on through both pages and lifts just after the answer has gone, as the film's first statement comes
    // in; the film's labels wait under it
    const veil = reducedMotion || !asks.length ? 0 : smooth(0, 1, (askEnd + 0.12 - curS) / ASK_EDGE);
    put(stage, "--ask", veil.toFixed(3));
    const p = cur;
    // the film's frame for the statements: continuous, so they fade smoothly between drawn frames
    const fc = reducedMotion ? NF - 1 : clamp((p - FILM[0]) / (FILM[1] - FILM[0])) * (NF - 1);
    const out = reducedMotion ? shade : smooth(FILM[1], 1, p);      // the canvas fades into the grid
    put(canvas, "opacity", (1 - out).toFixed(3));
    put(poster, "opacity", (1 - out).toFixed(3));   // the first frame, shown until one is drawn, fades with the film
    put(cue, "--cue", (1 - smooth(0, pre > 0 ? 0.35 : 0.012, pre > 0 ? curS : p)).toFixed(3));   // gone a third of a screen in
    if (meter) {
      put(meter, "transform", `scaleX(${clamp((p - FILM[0]) / (FILM[1] - FILM[0])).toFixed(4)})`);
      put(meter.parentElement, "opacity", (smooth(0, 0.012, p) * (1 - smooth(FILM[1] - 0.02, FILM[1], p))).toFixed(3));
    }
    // the closing screen's backdrop picture is asked for once the film is past frame 560, well before it fades in at 770,
    // and like the frames only once the reader is near the film (a reload further down fetches nothing; reduced motion
    // keeps its still)
    if (!late && started && fc > 560) { late = true; stage.classList.add("is-late"); }
    let say = 0;
    for (const s of says) {
      const end = s.el.matches(".hero-end, .hero-end-bg");   // the closing screen and its backdrop
      const a = reducedMotion ? (end ? 1 : 0)
        : Math.min(clamp((fc - s.at[0]) / EDGE), clamp((s.at[1] - fc) / EDGE));
      put(s.el, "--a", a.toFixed(3));
      s.el.classList.toggle("is-on", a > 0.5);
      s.a = a;
      if (!end) say = Math.max(say, a);
    }
    put(stage, "--say", say.toFixed(3));
    draw(p);
    drawLabels(ff, (1 - out) * (1 - veil));
    if (cur !== target || curS !== screens) kick();
  }
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }
  const onScroll = () => { moved = true; kick(); };

  window.addEventListener("scroll", onScroll, { passive: true });

  // The opening turns like pages (Prof. Qi Zhu, 2026-12-09: "one scroll will lead to the second page, with 'Give it a
  // physical sandbox...' as the answer ... then another scroll will lead it to the 'Reconstruct' page"): page 1 at the
  // top, page 2 a screen down, page 3 where the film's first statement is fully on. A scroll that comes to rest between
  // two of them eases on to the next one in its direction; past page 3 the film scrolls freely, as before.
  const first = says.reduce((m, s) => (s.at[0] < m.at[0] ? s : m), says[0]);
  const screensOf = (f) => {                    // the scroll, in screens, at which film frame f shows
    const vh = window.innerHeight, D = (track.offsetHeight - vh) / vh;
    const p = FILM[0] + (f / (NF - 1)) * (FILM[1] - FILM[0]);
    const pF = pre > 0 ? FILM[0] + (preTo / (NF - 1)) * (FILM[1] - FILM[0]) : 0;
    return pre > 0 && p < pF ? (p / pF) * pre : pre + ((p - pF) / (1 - pF)) * (D - pre);
  };
  // the scroll's direction is its last movement (a page turn cut short by a further scroll down is still a scroll down)
  let touching = false, restTimer = 0, lastY = window.scrollY, lastDir = 1;
  window.addEventListener("scroll", () => {
    const y = window.scrollY;
    if (y !== lastY) { lastDir = y > lastY ? 1 : -1; lastY = y; }
  }, { passive: true });
  function onRest() {
    if (reducedMotion || pre <= 0 || !first || touching) return;
    const vh = window.innerHeight, s = -track.getBoundingClientRect().top / vh;
    const pages = [0, 1, screensOf(first.at[0] + EDGE)];
    if (s < 0 || s > pages[2] || pages.some((p) => Math.abs(s - p) < 0.02)) return;
    const to = lastDir > 0 ? pages.find((p) => p > s) : [...pages].reverse().find((p) => p < s);
    if (to === undefined) return;
    window.scrollTo({ top: track.getBoundingClientRect().top + window.scrollY + to * vh, behavior: "smooth" });
  }
  const later = () => { clearTimeout(restTimer); restTimer = setTimeout(onRest, 180); };
  // a finger still on the screen is not at rest; where scrollend is missing, a pause in the scroll stands for it
  window.addEventListener("touchstart", () => { touching = true; }, { passive: true });
  window.addEventListener("touchend", () => { touching = false; later(); }, { passive: true });
  if ("onscrollend" in window) window.addEventListener("scrollend", onRest);
  else window.addEventListener("scroll", later, { passive: true });
  window.addEventListener("resize", () => { size(); onScroll(); });
  document.fonts?.ready.then(() => { measureLabels(); kick(); });
  // the fonts swap in without holding up the page: when they arrive the labels change size, so measure them again
  document.fonts?.addEventListener?.("loadingdone", () => { measureLabels(); shown.k = -2; kick(); });
  size();
  measure();
  cur = target; curS = screens;
  kick();
  return { kick };
}

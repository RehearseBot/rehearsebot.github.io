// The opening: five pages, one scroll each, over a film that keeps its own time.
//
// Page 1 asks a question over the film's first picture. Pages 2 to 4 answer it, one sentence each, while one part of the
// film plays: the bench becomes its sandbox; there one program fails and the next passes; the real robot runs that one, and
// as it does the lab's lights come up. Page 5, the title page, is in that light, on the floor the rest of the page stands
// on. (The owner, 2026-12-22, of the film scrubbed by the scroll: "hero的动画现在就是太快了 ... 我希望不要有那么多内容，以一种自然的
// 速度的那种感觉"; of the title page when it was dark: "黑色的背景突然变成白色的".) So the scroll never drives the film: it only
// turns to the next page, and the page's part plays from its start, at the speed it was made, and rests on its last frame
// until the reader goes on. A reader who scrolls on while it plays does not skip it: it plays faster, and the page turns
// as it ends (rush; the owner, 2026-12-22, who had scrolled through and seen a few stills: "假设user直接scroll就会直接全部跳过").
//
// The film (scripts/hero_film/v4/) is three short videos, wide or upright to suit the screen, on a fixed layer behind the
// page; each dissolves over the one before. film.json holds their lengths, where the two labels sit in every frame, the
// frames of the last part over which the lights come up (the words over it turn to ink half-way, .is-lit on <html>), and
// the camera grid.js draws the floor with (.day in site.css, shown from the title page on, .is-day).
// Reduced motion: one screen, the title page.

import { fileAt } from "./files.js";
import { initGrid } from "./grid.js";

const clamp = (x) => Math.min(1, Math.max(0, x));
const DIR = "assets/media/hero/film/";
const LAST = 4;                    // the title page; pages 1 to 3 play the film's parts
const TURN = 620;                  // ms a page takes to turn
const DAWN = 960;                  // ms the day takes to come up over the film's last picture (.day in site.css)
const FADE = 700;                  // ms one part of the film takes to dissolve over the last (.world-beat in site.css)
const RUSH = [1, 3, 5];            // a part's speed: its own, after one scroll, after more
const REST = 450;                  // ms a hurried part's last picture stays before the page turns
const STUCK = 1500;                // ms without a new picture after which a hurried reader is let go anyway
const FOCUS = { land: [0.5, 0.5], port: [0.5, 0.75] };   // the point of the picture that stays put when the screen crops it (site.css has the same)

// The labels, both on page 3: what the check counts as the first program fails, and that the second one passed.
const LABELS = [
  { id: "fall", kind: "fail", html: "✗ bottles down: {n} of 5" },
  { id: "pass", kind: "pass", html: "✓ passes: released to the robot" },
];

// An element's words, each in a span; a word inside an emphasis (<em class="k-twin">) keeps its class. Text right after
// a word with no space between (the full stop after an emphasis) joins that word, in its own colour, so a line never
// breaks before it.
function splitWords(el) {
  const words = [], nodes = [...el.childNodes];
  el.textContent = "";
  let glued = false;
  for (const n of nodes) {
    const k = n.nodeType === 1 ? n.className : "";
    for (const part of n.textContent.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) { el.append(" "); glued = false; continue; }
      const w = document.createElement("span");
      w.textContent = part;
      if (glued && words.length) { w.className = k || "k-plain"; words[words.length - 1].append(w); continue; }
      glued = true;
      w.className = k ? `wi ${k}` : "wi";
      w.style.setProperty("--i", words.length);
      el.append(w);
      words.push(w);
    }
  }
}

export async function initHero(root, { reducedMotion }) {
  const doc = document.documentElement;
  const world = document.querySelector("[data-world]");
  const dayGrid = document.querySelector("[data-day-grid]");   // the floor in the light, from the title page on
  const poster = world.querySelector(".world-still");
  const track = root.querySelector(".hero-track"), stage = root.querySelector(".hero-stage");
  const nav = document.querySelector(".nav");
  const cue = root.querySelector(".hero-cue"), lead = root.querySelector(".hero-lead");
  const meter = [...root.querySelectorAll("[data-hero-meter] i")];
  const pages = [...root.querySelectorAll("[data-page]")].map((el) => ({ el, page: +el.dataset.page }));
  for (const el of root.querySelectorAll(".hero-lead .ask-open, .hero-lead .ask-why, .hero-lead .ask-big, .hero-says .say-title, .hero-says .say-sub")) splitWords(el);

  // ---------- the loader (index.html [data-loader]) ----------
  // It stays until the film's first picture is drawn and the fonts are in (2.5 s at most for them); at least 0.9 s from
  // the page's start, so it never flashes, and at most 8 s. A reader sent to a section (a #), or past the opening, does
  // not wait for it. Then .is-ready on <html>: the loader lifts, the scene settles and the first line surfaces.
  const loaderBar = document.querySelector("[data-loader] .loader-bar i");
  let isReady = false, readyAt = 0, fontsIn = false, drawn = false;
  let hurry = false, introDone = reducedMotion || !lead || typeof document.getAnimations !== "function";
  const goReady = () => {
    if (isReady) return;
    isReady = true;
    readyAt = performance.now();
    doc.classList.add("is-ready");
    if (hurry) requestAnimationFrame(() => requestAnimationFrame(speedUp));
    setTimeout(() => { introDone = true; }, 9500);   // whatever happens, scrolling is never held for long
  };
  const checkReady = () => {
    if (isReady) return;
    loaderBar?.style.setProperty("--p", ((drawn + fontsIn) / 2).toFixed(2));
    if (drawn && fontsIn) setTimeout(goReady, Math.max(0, 900 - performance.now()));
  };
  setTimeout(goReady, 8000);
  if (reducedMotion || location.hash.length > 1 || track.getBoundingClientRect().bottom < 0) goReady();
  Promise.race([document.fonts ? document.fonts.ready : Promise.resolve(), new Promise((r) => setTimeout(r, 2500))])
    .then(() => { fontsIn = true; checkReady(); });
  poster.decode().catch(() => {}).then(() => { drawn = true; checkReady(); });

  // While page 1's scenes play, a scroll plays them faster instead of turning the page (the owner, 2026-12-09: "如果动画
  // 展示中user scroll了直接跳过这个page, 我觉得不好，scroll的话就是加速展示，而不是跳过"): every animation on page 1 runs six times
  // as fast; once they are done a scroll turns the page. A scroll while the loader is up is held too.
  const introAnims = () => document.getAnimations().filter((a) => {
    const t = a.effect?.target;
    return t && (lead.contains(t) || cue.contains(t)) && a.effect.getComputedTiming().endTime !== Infinity;
  });
  function speedUp() { hurry = true; for (const a of introAnims()) if (a.playbackRate < 6) a.playbackRate = 6; }
  function introPlaying() {
    if (introDone) return false;
    if (!isReady || performance.now() - readyAt < 400) return true;
    if (introAnims().some((a) => a.playState !== "finished")) return true;
    introDone = true;
    return false;
  }

  const F = await fetch(fileAt(`${DIR}film.json`)).then((r) => r.json());
  const grid = initGrid(dayGrid, F.camera_end);

  // ---------- the film ----------
  const wide = window.matchMedia("(min-aspect-ratio: 19/20)");
  let view = wide.matches ? "land" : "port";
  let page = -1, layerTop = 0;                  // the page on show; the pictures' stacking order
  const beats = reducedMotion ? [] : F.beats.map((b, i) => {
    const v = document.createElement("video");
    v.className = "world-beat";
    v.muted = true; v.playsInline = true; v.preload = "none"; v.disableRemotePlayback = true; v.tabIndex = -1;
    v.setAttribute("muted", "");
    world.append(v);
    v.addEventListener("ended", () => { if (page === i + 1) kick(); });
    return { v, frames: b.frames, len: b.frames / F.fps, asked: false, seen: false };
  });
  // A part is asked for when the reader is about to need it: the first with the page, each other once the one before it
  // is in (or on show). A reload further down the page fetches none.
  // After a reload the browser puts the reader back where they were only as the page finishes loading: wait for that.
  let started = false, placed = document.readyState === "complete" || performance.getEntriesByType("navigation")[0]?.type === "navigate";
  if (!placed) window.addEventListener("load", () => setTimeout(() => { placed = true; measure(); }, 100), { once: true });
  function ask(i) {
    const b = beats[i];
    if (!b || b.asked) return;
    b.asked = true;
    b.v.addEventListener("canplaythrough", () => { if (i === 0) world.classList.add("is-live"); ask(i + 1); }, { once: true });
    b.v.preload = "auto";
    b.v.src = fileAt(`${DIR}${view}_${i + 1}.mp4`);
    b.v.load();
  }
  // Bring a page's picture up: its part from the start (page 1: the first picture; the title page: the day, over them all).
  // What was there stays under it, still playing, until it has dissolved in.
  const day = (on) => doc.classList.toggle("is-day", on);
  function bring(p, from = 0) {
    const me = ++layerTop, now = p === 0 ? poster : p === LAST ? null : beats[p - 1].v;
    const only = () => { for (const el of [poster, ...beats.map((b) => b.v)]) if (el !== now) { el.classList.remove("is-on"); el.pause?.(); } };
    const up = () => {
      if (me !== layerTop) return;
      now.style.zIndex = me;
      now.classList.add("is-on");
      day(false);
      setTimeout(() => { if (me === layerTop) only(); }, FADE + 60);
      kick();
    };
    if (!now) { day(true); setTimeout(() => { if (me === layerTop) only(); }, DAWN); return; }
    if (now === poster) { up(); return; }
    ask(p - 1);
    now.classList.remove("is-on");
    now.pause();
    now.playbackRate = 1;
    const go = () => {
      if (me !== layerTop) return;
      now.play().then(() => {
        ask(p);
        if (now.requestVideoFrameCallback) now.requestVideoFrameCallback(up);   // once its first picture is really there
        setTimeout(up, now.requestVideoFrameCallback ? 400 : 60);
      }, (err) => {
        if (me !== layerTop || err.name === "AbortError") return;
        now.currentTime = Math.max(0, beats[p - 1].len - 0.05);                  // a browser that plays nothing by itself: the part's end
        up();
      });
    };
    if (now.readyState && Math.abs(now.currentTime - from) > 0.01) {
      now.addEventListener("seeked", go, { once: true });
      now.currentTime = from;
    } else {                                    // nothing loaded yet: it will start from there, and says nothing of a seek
      if (from) now.currentTime = from;
      go();
    }
  }

  // ---------- the labels ----------
  const layer = root.querySelector("[data-labels]");
  const labels = reducedMotion ? [] : LABELS.map((l) => {
    const el = document.createElement("div");
    el.className = `hl hl-tag hl-${l.kind}`;
    el.dataset.id = l.id;
    el.innerHTML = `<i class="hl-pin"></i><div class="hl-box">${l.html.replace("{n}", "0")}</div>`;
    layer.append(el);
    return { ...l, el, box: el.querySelector(".hl-box"), n: 0 };
  });
  function drawLabels() {
    const b = page === 2 && beats[1], f = b ? Math.min(b.frames - 1, Math.floor(b.v.currentTime * F.fps)) : -1;
    const W = world.offsetWidth, H = world.offsetHeight, P = F[view], s = Math.max(W / P.w, H / P.h);
    for (const l of labels) {
      const [a, z] = F.cues[l.id];
      l.el.classList.toggle("is-on", f >= a && f < z && b.v.classList.contains("is-on"));
      if (f < 0 || f < a - 30) continue;
      if (l.id === "fall" && F.down[f] !== l.n) { l.n = F.down[f]; l.box.textContent = l.html.replace("{n}", l.n); }
      const [px, py] = P.at[l.id][f];           // through the same crop as the picture's (object-fit: cover)
      const x = px * P.w * s + (W - P.w * s) * FOCUS[view][0], y = py * P.h * s + (H - P.h * s) * FOCUS[view][1];
      const half = l.box.offsetWidth / 2, dx = Math.min(Math.max(x, half + 10), W - half - 10) - x;
      l.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      l.el.style.setProperty("--dx", `${dx.toFixed(1)}px`);
    }
  }

  // ---------- the pages ----------
  const shown = () => (page >= 1 && page < LAST ? beats[page - 1] : null);
  const unit = () => track.offsetHeight / (LAST + 1);
  const at = () => -track.getBoundingClientRect().top / unit();   // the scroll, in pages
  const late = () => { if (started && page >= 2) stage.classList.add("is-late"); };   // the title page's floor of runs is asked for well before it shows
  function setPage(p) {
    if (p === page) return;
    page = p;
    gear(0);
    for (const q of pages) {
      q.el.style.setProperty("--a", q.page === p ? 1 : 0);
      q.el.classList.toggle("is-on", q.page === p);
    }
    stage.style.setProperty("--ask", p === 0 ? 1 : 0);
    stage.style.setProperty("--say", p > 0 && p < LAST ? 1 : 0);
    stage.classList.toggle("is-playing", p > 0 && p < LAST);
    late();
    if (reducedMotion) doc.classList.add("is-day"); else bring(p);
    kick();
  }
  // A scroll while a part plays: faster, up to its end, and then the page turns (frame, below). True when it took the scroll:
  // a part that has been seen to its end holds nobody.
  let rushed = 0, movedAt = 0, movedTo = 0;     // the part's gear in RUSH; when, and at what time of the film, it last moved
  function gear(g) {
    rushed = g;
    if (g) shown().v.playbackRate = RUSH[g];
    stage.classList.toggle("is-rushed", !!g);
  }
  function rush() {
    const b = shown();
    if (!b || b.seen) return false;
    if (!rushed) movedAt = performance.now();
    gear(Math.min(RUSH.length - 1, rushed + 1));
    turnedAt = performance.now();               // a wheel kept rolling is heard again in a second
    kick();
    return true;
  }
  function rushOn(b, done) {
    const now = performance.now(), t = b.v.currentTime;
    if (t !== movedTo) { movedTo = t; movedAt = now; }
    if (turning) return;
    if (Math.abs(at() - page) > 0.05) { gear(0); b.v.playbackRate = 1; }       // the reader has gone elsewhere (the bar, a link)
    else if (now - movedAt > (done >= 1 ? REST : STUCK)) turnTo(page + 1);
  }
  let raf = 0;
  function frame() {
    raf = 0;
    const b = shown(), done = b ? clamp(b.v.currentTime / (b.len - 0.05)) : 1;
    if (b && done >= 1) b.seen = true;
    if (b && rushed) rushOn(b, done);
    meter.forEach((el, i) => el.style.setProperty("--p", (i + 1 < page ? 1 : i + 1 === page ? done : 0).toFixed(4)));
    cue.style.setProperty("--cue", page === 0 || (b && done >= 1 && !rushed) ? 1 : 0);   // the cue comes back once a part has played
    drawLabels();
    light();
    if (b && (done < 1 || rushed) && !world.classList.contains("is-gone")) kick();
  }
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }

  // The lights: up from half-way through the last part's dawn, and from the title page on. The nav, the words over the film
  // and the browser's bar follow.
  let lit = null;
  function light() {
    const on = doc.classList.contains("is-day") || (page === LAST - 1 && beats[page - 1].v.classList.contains("is-on") && beats[page - 1].v.currentTime * F.fps >= (F.dawn[0] + F.dawn[1]) / 2);
    if (on === lit) return;
    lit = on;
    doc.classList.toggle("is-lit", on);
    nav?.classList.toggle("is-over", !on);
    doc.style.backgroundColor = on ? "#e3ecf3" : "";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", on ? "#f5f9fb" : "#020509");
  }

  // where the reader is, and what the nav and the floor make of it
  let wait = 0, turning = 0, turnedAt = 0, turns = 0, lastAt = 0, lastUnit = 0;
  function measure() {
    const r = track.getBoundingClientRect(), vh = window.innerHeight, past = vh - r.bottom;
    lastAt = at(); lastUnit = unit();
    if (!started && !reducedMotion && placed && past < vh * 1.5) { started = true; ask(0); late(); }
    if (r.bottom < 0) goReady();                // a reload far down the page: no waiting for the opening
    const gone = r.bottom <= 0;
    if (gone !== world.classList.contains("is-gone")) {
      stage.classList.toggle("is-gone", gone);  // scrolled away: the title page's floor stops gliding
      world.classList.toggle("is-gone", gone);  // and the film is no longer drawn behind the day
      const b = shown();
      if (b && !b.v.ended) { if (gone) b.v.pause(); else b.v.play().catch(() => {}); }
      kick();
    }
    // the floor drifts slowly closer, once the title page is off the screen
    dayGrid?.style.setProperty("--depth", gone ? clamp(-r.bottom / Math.max(1, doc.scrollHeight - track.offsetHeight - vh)).toFixed(3) : "0");
    nav?.classList.toggle("is-clear", past <= 8);   // the title page's words pass under the bar as it leaves: give it its sheet
    if (turning) return;                        // a turning page is already the one it turns to
    const p = reducedMotion ? LAST : Math.min(LAST, Math.max(0, Math.round(at())));
    clearTimeout(wait);
    if (page < 0) setPage(p);
    else if (p !== page) wait = setTimeout(() => { if (!turning) setPage(p); }, 120);   // a page only passed through does not play
  }

  // ---------- turning ----------
  // One movement of the wheel, one swipe or one key turns one page, however hard it is made, once what the page shows has
  // played; until then it plays that faster. Below the title page the page scrolls as any other.
  function turnTo(p) {
    const from = window.scrollY, to = track.getBoundingClientRect().top + from + p * unit(), t0 = performance.now(), me = ++turns;
    turning = me; turnedAt = t0;
    clearTimeout(wait);
    setPage(p);
    const step = () => {
      if (turning !== me) return;
      const x = clamp((performance.now() - t0) / TURN), e = x < 0.5 ? 4 * x * x * x : 1 - (2 - 2 * x) ** 3 / 2;
      window.scrollTo({ top: from + (to - from) * e, behavior: "instant" });
      if (x < 1) requestAnimationFrame(step); else { turning = 0; measure(); }
    };
    requestAnimationFrame(step);
  }
  // Turn a page down (1) or up (-1) from where the reader is; false when that is not the opening's to do.
  function act(dir) {
    if (turning) return true;
    const s = at(), p = dir > 0 ? Math.floor(s + 0.02) + 1 : Math.ceil(s - 0.02) - 1;
    if (s > LAST + 0.02 || p > LAST || p < 0) return false;
    if (dir > 0 && p === 1 && introPlaying()) { speedUp(); return true; }
    if (dir > 0 && p === page + 1 && rush()) return true;
    turnTo(p);
    return true;
  }
  const inside = (dir) => { const s = at(); return s > -0.02 && (s < LAST - 0.02 || (s <= LAST + 0.02 && (dir < 0 || !!turning))); };

  if (!reducedMotion) {
    // The wheel: a trackpad goes on sending movement for a second after the fingers leave it, so everything until a pause
    // (or a push clearly stronger than the fading tail) is the same movement. A wheel that is kept rolling turns a page
    // about every second.
    let lastWheel = 0, spent = false, sum = 0, mag = 0;
    root.addEventListener("wheel", (e) => {
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !e.deltaY) return;
      const now = performance.now(), m = Math.abs(e.deltaY) * (e.deltaMode === 1 ? 32 : 1), dir = e.deltaY > 0 ? 1 : -1;
      const since = now - turnedAt, pushed = since > TURN + 80 && m > mag * 1.6 + 6, rolling = since > 1000 && m >= 60 && m >= mag * 0.98;
      if (now - lastWheel > 160 || pushed || rolling) { spent = false; sum = 0; }
      lastWheel = now; mag = m;
      if (!inside(dir) && !(spent && dir > 0 && at() <= LAST + 0.02)) return;
      if (!e.cancelable) return;                // already the browser's own scroll: it settles below (rest)
      e.preventDefault();
      if (spent || turning) return;
      sum += m * dir;
      if (Math.abs(sum) >= 16 && act(dir)) spent = true;
    }, { passive: false });
    // A swipe: the page turns as soon as its direction is clear.
    let y0 = 0, x0 = 0, own = null, fired = false;
    root.addEventListener("touchstart", (e) => { own = e.touches.length === 1 ? null : false; fired = false; y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; }, { passive: true });
    root.addEventListener("touchmove", (e) => {
      const dy = y0 - e.touches[0].clientY, dx = x0 - e.touches[0].clientX, dir = dy > 0 ? 1 : -1;
      if (own === null && (dy || dx)) own = Math.abs(dy) >= Math.abs(dx) && inside(dir) && !(dir < 0 && at() < 0.02);
      if (!own || !e.cancelable) return;
      e.preventDefault();
      if (!fired && Math.abs(dy) > 28) { fired = true; act(dir); }
    }, { passive: false });
    window.addEventListener("keydown", (e) => {
      const dir = { ArrowDown: 1, PageDown: 1, " ": e.shiftKey ? -1 : 1, ArrowUp: -1, PageUp: -1 }[e.key];
      if (!dir || e.altKey || e.ctrlKey || e.metaKey || document.querySelector("dialog[open]") || !inside(dir)) return;
      if (e.key === " " && e.target.closest?.("a, button, input, select, textarea, video")) return;
      e.preventDefault();
      if (!e.repeat) act(dir);
    });
    // A scroll by other means (the bar, a swipe that began below) that comes to rest between two pages goes on to the next
    // one in its direction. Where scrollend is missing, a pause in the scroll stands for it.
    let touching = false, timer = 0, lastY = window.scrollY, lastDir = 1;
    const rest = () => {
      const s = at();
      if (turning || touching || s < 0 || s > LAST || Math.abs(s - Math.round(s)) < 0.02) return;
      turnTo(lastDir > 0 ? Math.ceil(s) : Math.floor(s));
    };
    const later = () => { clearTimeout(timer); timer = setTimeout(rest, 180); };
    window.addEventListener("scroll", () => {
      const y = window.scrollY;
      if (y !== lastY) { lastDir = y > lastY ? 1 : -1; lastY = y; }
    }, { passive: true });
    if ("onscrollend" in window) window.addEventListener("scrollend", rest);
    else window.addEventListener("scroll", later, { passive: true });
    window.addEventListener("touchstart", () => { touching = true; }, { passive: true });
    for (const t of ["touchend", "touchcancel"]) window.addEventListener(t, () => { touching = false; later(); }, { passive: true });
  }

  // ---------- the screen's size ----------
  function size() {
    grid.size(); grid.draw(0);
    kick();
  }
  wide.addEventListener("change", () => {       // a phone turned: the other set, going on from the same moment
    view = wide.matches ? "land" : "port";
    if (!started || !beats.length) return;
    const t = shown()?.v.currentTime || 0;
    for (const b of beats) { b.asked = false; b.v.pause(); b.v.classList.remove("is-on"); b.v.removeAttribute("src"); b.v.load(); }
    if (page >= 1 && page < LAST) bring(page, t); else ask(0);
  });
  let queued = false;
  window.addEventListener("scroll", () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; measure(); });
  }, { passive: true });
  window.addEventListener("resize", () => {
    size();
    // pages of another height now (a phone turned; not its address bar, which leaves them as they are): the page that was
    // on show stays on show
    if (!reducedMotion && page >= 0 && Math.abs(unit() - lastUnit) > 1) {
      turning = 0;
      if (lastAt <= LAST + 0.02) window.scrollTo({ top: track.getBoundingClientRect().top + window.scrollY + page * unit(), behavior: "instant" });
    }
    measure();
  });
  size();
  measure();
  return { kick, turnTo, at, beats, page: () => page };
}

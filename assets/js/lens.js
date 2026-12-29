// The wall's lens (the owner, 2026-12-22, of AMP's galleries: "光标hover会放大那种感觉"): the tile under the pointer, or the one
// the keyboard is on, grows where it lies to three columns' width over its neighbours, which keep their places, and says
// its task's instruction. It never leaves the wall, nor the screen where there is room. Moving on, the next tile grows as
// this one goes back. A tile that is looked at for a moment gets a sharp clip of its own, from the same moment of the loop.
// The real robot's tiles, three columns wide already, grow by one and have their clip.
// The look is .is-near in site.css; the picture lets the pointer through, so what is clicked is always the tile under it.

const GROW = 450;       // ms a tile takes to grow or go back (.tile-pic in site.css)
const LINGER = 160;     // ms on a tile before its sharp clip is asked for

export function initLens(grid, { clip, now, still }) {
  const tiles = [...grid.querySelectorAll(".th-task")];
  const frugal = still || navigator.connection?.saveData;
  let near = null, timer = 0, top = 0;

  // Where the grown tile lies: centred on its own place, then moved inside the wall and, where there is room, the screen.
  function place(b) {
    const cs = getComputedStyle(grid), cols = cs.gridTemplateColumns.split(" ").length, gap = parseFloat(cs.columnGap) || 0;
    const w = b.offsetWidth, h = b.offsetHeight, own = Math.round((w + gap) / (parseFloat(cs.gridTemplateColumns) + gap));      // the columns it has, as many as its rows
    const span = Math.min(own > 1 ? own + 1 : cols >= 8 ? 3 : 2, cols), row = (h - (own - 1) * gap) / own, zoom = span > own ? (span * row + (span - 1) * gap) / h : 1;     // covers its rows and the gaps between them
    const W = w * zoom, H = h * zoom, up = grid.getBoundingClientRect().top, bar = document.querySelector(".nav")?.getBoundingClientRect().bottom || 0;
    let lo = Math.max(0, bar + 10 - up), hi = Math.min(grid.clientHeight, innerHeight - 10 - up);
    if (hi - lo < H) { lo = 0; hi = grid.clientHeight; }
    const inside = (at, size, grown, a, z) => Math.max(a, Math.min(at - (grown - size) / 2, z - grown)) - at;
    const set = { "--lz": zoom.toFixed(4), "--lx": `${inside(b.offsetLeft, w, W, 0, grid.clientWidth).toFixed(1)}px`, "--ly": `${inside(b.offsetTop, h, H, lo, hi).toFixed(1)}px`,
      "--lw": `${W.toFixed(1)}px`, "--lh": `${H.toFixed(1)}px` };
    for (const [k, v] of Object.entries(set)) b.style.setProperty(k, v);
  }

  function sharpen(b) {
    if (frugal || b.querySelector("video")) return;
    const v = Object.assign(document.createElement("video"), { className: "is-clip", muted: true, loop: true, playsInline: true, preload: "auto", src: clip(b.dataset.task) });
    v.addEventListener("loadeddata", () => {
      v.currentTime = now();
      v.play().catch(() => {});
      v.addEventListener("seeked", () => v.classList.add("is-live"), { once: true });
    }, { once: true });
    b.querySelector("canvas").after(v);
  }

  function show(b) {
    if (b === near) return;
    clearTimeout(timer);
    const was = near;
    near = b;
    if (was) {
      was.classList.remove("is-near");
      setTimeout(() => { if (was !== near) was.querySelector("video.is-clip")?.remove(); }, still ? 0 : GROW);
    }
    if (!b) return;
    place(b);
    b.style.zIndex = ++top;       // over the one still going back
    b.classList.add("is-near");
    timer = setTimeout(() => sharpen(b), LINGER);
  }

  const under = (e) => {          // the tile whose place the pointer is in, the gap around it included
    const r = grid.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, pad = (parseFloat(getComputedStyle(grid).columnGap) || 0) / 2 + 0.5;
    return tiles.find((b) => x >= b.offsetLeft - pad && x < b.offsetLeft + b.offsetWidth + pad && y >= b.offsetTop - pad && y < b.offsetTop + b.offsetHeight + pad) || null;
  };
  grid.addEventListener("pointermove", (e) => { if (e.pointerType !== "touch") show(under(e)); });
  grid.addEventListener("pointerleave", (e) => { if (e.pointerType !== "touch") show(null); });
  grid.addEventListener("focusin", (e) => { const b = e.target.closest(".th-task"); if (b?.matches(":focus-visible")) show(b); });
  grid.addEventListener("focusout", () => show(null));
  window.addEventListener("resize", () => show(null));
}

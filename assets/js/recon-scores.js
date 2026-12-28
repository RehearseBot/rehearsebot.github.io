// The scores of the reconstructions as a radar chart, read from the table beside it in the page (written by
// scripts/recon30/scores.py). RehearseBot is always drawn, the chosen method over it, the others as thin outlines; an axis
// under the pointer shows every method's number and what the measure says, and the numbers behind it where there are some.

const NS = "http://www.w3.org/2000/svg";
const W = 412, H = 372, X = 198, Y = 190, R = 116;       // the drawing, its middle and its rim
const RING = [R + 3, R + 20], WORDS = R + 28, FAR = R + 62;   // the ring that names the groups; where an axis's words begin
const OURS = "ours";
const el = (tag, attrs = {}, text) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; };
const at = (angle, r) => [X + r * Math.sin(angle), Y - r * Math.cos(angle)];
const point = (angle, r) => at(angle, r).map((v) => v.toFixed(2)).join(" ");

const band = (a, b, [r, s]) => `M${point(a, s)}A${s} ${s} 0 ${b - a > Math.PI ? 1 : 0} 1 ${point(b, s)}L${point(b, r)}A${r} ${r} 0 ${b - a > Math.PI ? 1 : 0} 0 ${point(a, r)}Z`;

// An arc for a word: left to right for the reader, so the lower half runs the other way round.
function along(angle, half, r, size) {
  const low = Math.cos(angle) < -0.05, base = r + (low ? 0.36 : -0.36) * size, [a, b] = low ? [angle + half, angle - half] : [angle - half, angle + half];
  return `M${point(a, base)}A${base} ${base} 0 0 ${low ? 0 : 1} ${point(b, base)}`;
}

export function initScores(root, { reducedMotion = false } = {}) {
  const table = root.querySelector("table"), chart = root.querySelector("[data-rd-chart]"), key = root.querySelector("[data-rd-key]");
  const heads = [...table.tHead.rows[0].cells].slice(1);
  const rows = [...table.tBodies[0].rows].map((r) => ({ id: r.dataset.method, name: r.cells[0].textContent, given: r.dataset.given, shown: [...r.cells].slice(1).map((c) => c.textContent) }));
  const axes = heads.map((h, k) => ({ k, name: h.textContent, group: h.dataset.group, from: Number(h.dataset.from), to: Number(h.dataset.to), says: h.dataset.says,
    behind: heads.map((b, j) => ({ k: j, name: b.textContent, lower: b.dataset.better === "lower", says: b.dataset.says, of: b.dataset.of })).filter((b) => b.of === h.textContent) }))
    .filter((a) => a.group && rows.every((r) => !Number.isNaN(Number(r.shown[a.k]))));
  const groups = [...new Set(axes.map((a) => a.group))], step = (2 * Math.PI) / axes.length;
  const place = (a, row) => Math.min(1, Math.max(0, (Number(row.shown[a.k]) - a.from) / (a.to - a.from)));
  // the middle of the second group stands on top: what lies where, and in which shape
  const mid = axes.map((a, i) => (a.group === groups[1] ? i : -1)).filter((i) => i >= 0);
  axes.forEach((a, i) => { a.angle = (i - (mid[0] + mid[mid.length - 1]) / 2) * step; });

  // ---- the web and the words around it ----
  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "rd-svg", role: "group", "aria-label": "Radar chart of the reconstruction scores" });
  const [defs, web, words, plot, hits] = ["defs", "web", "words", "plot", "hits"].map((k) => svg.appendChild(el(k === "defs" ? k : "g", k === "defs" ? {} : { class: `rd-${k}` })));
  web.append(el("circle", { cx: X, cy: Y, r: R, class: "is-rim" }), ...[0.25, 0.5, 0.75].map((f) => el("circle", { cx: X, cy: Y, r: R * f })));
  for (const a of axes) {
    const [x, y] = at(a.angle, R), [wx, wy] = at(a.angle, WORDS), side = Math.sin(a.angle), up = Math.cos(a.angle);
    a.spoke = web.appendChild(el("line", { x1: X, y1: Y, x2: x.toFixed(2), y2: y.toFixed(2) }));
    // the name and under it the numbers; at the sides, where the room is narrow, in more and shorter lines
    a.narrow = Math.abs(side) > 0.9;
    const lines = a.narrow ? a.name.split(" ") : [a.name], high = 15 * (lines.length + 1);
    const top = wy - (high * (1 + up)) / 2;
    a.words = words.appendChild(el("g", { "text-anchor": Math.abs(side) < 0.2 ? "middle" : side > 0 ? "start" : "end" }));
    a.words.append(...lines.map((s, i) => el("text", { class: "rd-name", x: wx.toFixed(1), y: (top + 12 + 15 * i).toFixed(1) }, s)));
    a.value = a.words.appendChild(el("text", { class: "rd-value", x: wx.toFixed(1), y: (top + 12 + 15 * lines.length).toFixed(1) }));
  }
  groups.forEach((g, i) => {
    const own = axes.filter((a) => a.group === g), from = own[0].angle - step / 2 + 0.02, to = own[own.length - 1].angle + step / 2 - 0.02, id = `rd-ring-${i}`;
    web.append(el("path", { class: "rd-ring", d: band(from, to, RING) }));
    defs.append(el("path", { id, d: along((from + to) / 2, Math.min((to - from) / 2, 1.4), (RING[0] + RING[1]) / 2, 11.5) }));
    const text = words.appendChild(el("text", { class: "rd-group" }));
    text.append(el("textPath", { href: `#${id}`, startOffset: "50%" }, g));
  });

  // ---- one outline per method ----
  const shapes = new Map(rows.map((r) => {
    const g = el("g", { class: `rd-shape${r.id === OURS ? " is-ours" : ""}` });
    g.append(el("polygon", { points: axes.map((a) => point(a.angle, R * place(a, r)).replace(" ", ",")).join(" ") }),
      ...axes.map((a) => { const [cx, cy] = at(a.angle, R * place(a, r)); return el("circle", { cx: cx.toFixed(2), cy: cy.toFixed(2), r: 3.6 }); }));
    return [r.id, g];
  }));

  // ---- an axis under the pointer ----
  const tip = document.createElement("div");
  tip.className = "rd-tip";
  tip.hidden = true;
  let chosen = OURS, looked = null, over = null;
  const swatch = (id) => `<i class="${id === OURS ? "is-ours" : id === (looked || chosen) ? "is-chosen" : ""}"></i>`;
  function open(a) {
    over = a;
    for (const b of axes) { b.spoke.classList.toggle("is-on", b === a); b.words.classList.toggle("is-on", b === a); }
    tip.hidden = !a;
    if (!a) return;
    const more = a.behind.filter((b) => b.says).map((b) => ` ${b.name}: ${b.says}`).join("");
    const heads = a.behind.length ? `<li class="is-head"><span></span><em>Score</em>${a.behind.map((b) => `<em>${b.name}${b.lower ? " ↓" : ""}</em>`).join("")}</li>` : "";
    tip.innerHTML = `<b>${a.name}</b><p>${a.says}${more}</p><ul>${heads}${rows.map((r) => `<li${r.id === (looked || chosen) || r.id === OURS ? ' class="is-on"' : ""}>${swatch(r.id)}<span>${r.name}</span>${[a, ...a.behind].map((b) => `<em>${r.shown[b.k]}</em>`).join("")}</li>`).join("")}</ul>`;
    tip.classList.toggle("is-wide", a.behind.length > 0);
    tip.classList.toggle("is-low", Math.cos(a.angle) > 0);       // on the other half, so the axis itself stays in sight
  }
  for (const a of axes) {
    const wedge = el("path", { d: `M${X} ${Y}L${point(a.angle - step / 2, FAR)}A${FAR} ${FAR} 0 0 1 ${point(a.angle + step / 2, FAR)}Z`, tabindex: "0", role: "img",
      "aria-label": `${a.name}. ${a.says} ${[a, ...a.behind].map((b) => `${b === a ? "" : `${b.name}${b.lower ? ", lower is better" : ""}: `}${rows.map((r) => `${r.name} ${r.shown[b.k]}`).join(", ")}.`).join(" ")}` });
    wedge.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") open(a); });
    wedge.addEventListener("click", () => open(over === a && !matchMedia("(hover: hover)").matches ? null : a));
    wedge.addEventListener("focus", () => { if (wedge.matches(":focus-visible")) open(a); });
    wedge.addEventListener("blur", () => open(null));
    wedge.addEventListener("keydown", (e) => { if (e.key === "Escape") open(null); });
    hits.append(wedge);
  }
  svg.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") open(null); });
  document.addEventListener("pointerdown", (e) => { if (over && !svg.contains(e.target)) open(null); });

  // ---- the chosen method over ours ----
  function draw() {
    const id = looked || chosen, other = id !== OURS ? rows.find((r) => r.id === id) : null, ours = rows.find((r) => r.id === OURS);
    for (const [k, g] of shapes) g.classList.toggle("is-chosen", k === id && k !== OURS);
    plot.append(...[...shapes].filter(([k]) => k !== id && k !== OURS).map(([, g]) => g), shapes.get(OURS), ...(other ? [shapes.get(id)] : []));
    for (const a of axes) {
      a.value.replaceChildren(...(other ? [el("tspan", { class: "is-ours" }, ours.shown[a.k]), el("tspan", { ...(a.narrow ? { x: a.value.getAttribute("x"), dy: 15 } : { dx: 7 }), class: "is-chosen" }, other.shown[a.k])] : [el("tspan", { class: "is-ours" }, ours.shown[a.k])]));
    }
    key.innerHTML = `<span><i class="is-ours"></i>${ours.name}</span>${other ? `<span><i class="is-chosen"></i>${other.name}</span>` : ""}<span><i></i>${other ? "The others" : "The four other methods"}</span>`;
    if (over) open(over);
  }
  chart.append(svg, tip);
  draw();
  if (!reducedMotion) {
    plot.classList.add("is-waiting");
    new IntersectionObserver((seen, me) => { if (seen.some((x) => x.isIntersecting)) { me.disconnect(); plot.classList.remove("is-waiting"); } }, { threshold: 0.5 }).observe(svg);
  }
  return {
    rows, axes,
    choose(id) { chosen = id; looked = null; draw(); },
    look(id) { if (looked !== id) { looked = id; draw(); } },     // while the pointer is on a method's button
    get now() { return { chosen, looked, over: over?.name || null }; },
  };
}

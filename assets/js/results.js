// The main result as a picture: a column per task, a square per episode, a row per method (assets/data/suite.json, the
// counts behind the paper's table). Pointing at a column, or moving along the columns with the arrow keys, names the task
// and every method's count under the picture; pressing it opens the task's recorded run in the replay.
import { fileAt } from "./files.js";

export async function initSuite(root, { onPick } = {}) {
  const s = await (await fetch(fileAt("assets/data/suite.json"))).json();
  const n = s.episodes, line = root.querySelector("[data-suite-line]"), idle = line.textContent;
  const plot = root.querySelector("[data-suite]");
  const share = (wins, tasks) => ((100 * wins) / (tasks * n)).toFixed(1);
  const cols = [];
  for (const b of s.benchmarks) {
    const box = document.createElement("div");
    box.className = "suite-b";
    box.style.setProperty("--n", b.tasks.length);
    box.innerHTML = `<h4>${b.name}</h4>` + s.methods.map((m, i) => {
      const wins = b.tasks.reduce((a, t) => a + t.wins[i], 0);
      return `<div class="suite-r${i ? "" : " is-ours"}"><span class="suite-m">${m}</span><b>${share(wins, b.tasks.length)}<small>%</small></b></div>`;
    }).join("");
    const grid = document.createElement("div");
    grid.className = "suite-cols";
    for (const t of b.tasks) {
      const c = document.createElement("button");
      c.type = "button";
      c.className = "suite-c";
      c.dataset.slug = t.slug;
      c.tabIndex = cols.length ? -1 : 0;
      c.setAttribute("aria-label", `${t.name}, ${b.name}: ${s.methods.map((m, i) => `${m} ${t.wins[i]} of ${n}`).join(", ")}. Open its run.`);
      c.innerHTML = t.wins.map((w, i) => `<span class="${i ? "" : "is-ours"}">${Array.from({ length: n }, (_, k) => `<i${n - k <= w ? ' class="on"' : ""}></i>`).join("")}</span>`).join("");
      const tell = () => {
        cols.forEach((x) => x.classList.toggle("is-hover", x === c));
        line.innerHTML = `<b>${t.name}</b> ${s.methods.map((m, i) => `<span>${m} <b>${t.wins[i]}/${n}</b></span>`).join("")}`;
      };
      c.addEventListener("pointerenter", tell);
      c.addEventListener("focus", tell);
      c.addEventListener("click", () => onPick?.(t.slug));
      grid.append(c);
      cols.push(c);
    }
    box.append(grid);
    plot.append(box);
  }
  const all = s.benchmarks.flatMap((b) => b.tasks);
  const sum = document.createElement("div");
  sum.className = "suite-b suite-all";
  sum.innerHTML = `<h4>All ${all.length * n}</h4>` + s.methods.map((m, i) => `<div class="suite-r${i ? "" : " is-ours"}"><span class="suite-m">${m}</span><b>${share(all.reduce((a, t) => a + t.wins[i], 0), all.length)}<small>%</small></b></div>`).join("");
  plot.append(sum);
  const quiet = () => { cols.forEach((x) => x.classList.remove("is-hover")); line.textContent = idle; };
  plot.addEventListener("pointerleave", quiet);
  plot.addEventListener("focusout", (e) => { if (!plot.contains(e.relatedTarget)) quiet(); });
  plot.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key], i = cols.indexOf(document.activeElement);
    if (!step || i < 0) return;
    e.preventDefault();
    const to = cols[(i + step + cols.length) % cols.length];
    cols.forEach((x) => { x.tabIndex = x === to ? 0 : -1; });
    to.focus();
  });
  // the same counts as a table, for a reader who wants the numbers
  const body = root.querySelector("[data-suite-table]");
  body.innerHTML = s.benchmarks.map((b) => b.tasks.map((t, k) => `<tr>${k ? "" : `<th scope="rowgroup" rowspan="${b.tasks.length}">${b.name}</th>`}<th scope="row">${t.name}</th>`
    + t.wins.map((w) => `<td${w === Math.max(...t.wins) && w ? ' class="is-best"' : ""}>${w}</td>`).join("") + "</tr>").join("")).join("");
  return { cols };
}

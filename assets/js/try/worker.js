// The physics, off the page's own thread: MuJoCo and the two worlds. "start" loads them; "run" takes a side and the settings
// and answers with every body's pose at 50 frames a second and the verdict. A run is worked out at once and then played.
import loadMujoco from "../../../vendor/mujoco/mujoco.js?v=ba38ad44";
import { unpacked } from "../mesh-file.js?v=ba38ad44";
import { World, writeProgram } from "./program.js?v=ba38ad44";

const file = (path) => new URL(`../../../${path}${self.location.search}`, import.meta.url), worlds = {};   // each by its content, as the worker itself (files.js)

async function start() {
  const [wasm, things, ...models] = await Promise.all([
    unpacked(file("vendor/mujoco/mujoco.wasm.gz")).then((r) => r.arrayBuffer()),
    fetch(file("assets/data/try/things.json")).then((r) => { if (!r.ok) throw new Error(`things.json: ${r.status}`); return r.json(); }),
    ...["sandbox", "libero"].map((side) => unpacked(file(`assets/data/try/${side}.xml.gz`)).then((r) => r.text())),
  ]);
  const mj = await loadMujoco({ wasmBinary: wasm });
  const about = {};
  ["sandbox", "libero"].forEach((side, i) => {
    const w = (worlds[side] = new World(mj, models[i], things[side]));
    about[side] = { bodies: w.drawn, rest: w.pose(), start: w.start, named: Object.fromEntries(Object.entries(things[side]).map(([k, t]) => [k, t.body])) };
  });
  return about;
}

function run({ side, settings }) {
  const { frames, ...rest } = worlds[side].run(writeProgram(settings), settings.thing, worlds.sandbox.start);
  return { frames, ...rest };
}

self.onmessage = async ({ data: { id, ask, ...more } }) => {
  try {
    const answer = ask === "start" ? await start() : run(more);
    self.postMessage({ id, answer }, answer.frames ? [answer.frames.buffer] : []);
  } catch (err) {
    self.postMessage({ id, error: String(err?.message || err) });
  }
};

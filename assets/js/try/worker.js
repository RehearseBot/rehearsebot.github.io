// The physics, off the page's own thread: MuJoCo and the two worlds. "start" loads them; "run" takes a side and the settings
// and answers with every body's pose at 50 frames a second and the verdict. A run is worked out at once and then played.
import loadMujoco from "../../../vendor/mujoco/mujoco.js";
import { unpacked } from "../mesh-file.js";
import { World, writeProgram } from "./program.js";

const DATA = new URL("../../data/try/", import.meta.url), worlds = {};

async function start() {
  const [wasm, things, ...models] = await Promise.all([
    unpacked(new URL("../../../vendor/mujoco/mujoco.wasm.gz", import.meta.url)).then((r) => r.arrayBuffer()),
    fetch(new URL("things.json", DATA)).then((r) => { if (!r.ok) throw new Error(`things.json: ${r.status}`); return r.json(); }),
    ...["sandbox", "libero"].map((side) => unpacked(new URL(`${side}.xml.gz`, DATA)).then((r) => r.text())),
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

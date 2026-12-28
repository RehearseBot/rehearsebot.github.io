// A program for the arm, and a world that runs it. The settings of the page's controls become the program's lines
// (writeProgram); the same lines are shown and run. A world is one MuJoCo model: the sandbox or the real side. Nothing here
// knows which it is, and nothing here touches the page: the worker runs it, and node checks it (scripts/try/check_programs.mjs).

export const THINGS = {                 // what can be picked up: its name on the page, and the one the sandbox gave it
  cheese: { name: "Cream cheese", code: "cream_cheese" },
  butter: { name: "Butter", code: "butter" },
  soup: { name: "Soup", code: "blue_can" },
  sauce: { name: "Tomato sauce", code: "green_can" },
  milk: { name: "Milk", code: "milk" },
  juice: { name: "Juice", code: "orange_juice" },
  ketchup: { name: "Ketchup", code: "ketchup" },
};
export const LIMITS = { height: [-2, 8, 0.5], side: [-5, 5, 0.5], turn: [-90, 90, 5] };   // cm, cm, degrees: from, to, step
export const FIRST = { thing: "cheese", height: 0, side: 0, turn: 0 };   // the hand comes down on the milk beside it

const num = (cm) => (cm / 100).toFixed(3);
const ABOVE = 0.15, CARRY = 0.26, OVER = 0.17;      // metres over the thing, over the table's things, over the basket's middle

// One line: its words, the parts of it a control sets, and what it does.
export function writeProgram({ thing, height, side, turn }) {
  const it = THINGS[thing].code, s = side / 100, h = height / 100, yaw = (turn * Math.PI) / 180, off = ["[0, ", { of: "side", text: num(side) }];
  return [
    { code: ["item = robot.measure(", { of: "thing", text: `"${it}"` }, ")"], op: "measure", thing },
    { code: ["basket = robot.measure(\"basket\")"], op: "measure", thing: "basket" },
    { code: ["robot.goto(item + ", ...off, `, ${ABOVE}], yaw=`, { of: "turn", text: String(turn) }, ")"], op: "goto", from: "item", by: [0, s, ABOVE], yaw },
    { code: ["robot.goto(item + ", ...off, ", ", { of: "height", text: num(height) }, "], gentle=True)"], op: "goto", from: "item", by: [0, s, h], yaw, gentle: true },
    { code: ["robot.gripper(\"close\")"], op: "close" },
    { code: ["robot.goto(item + ", ...off, `, ${CARRY}])`], op: "goto", from: "item", by: [0, s, CARRY], yaw },
    { code: [`robot.goto(basket + [0, 0, ${CARRY}])`], op: "goto", from: "basket", by: [0, 0, CARRY], yaw },
    { code: [`robot.goto(basket + [0, 0, ${OVER}], gentle=True)`], op: "goto", from: "basket", by: [0, 0, OVER], yaw, gentle: true },
    { code: ["robot.gripper(\"open\")"], op: "open" },
    { code: ["robot.home()"], op: "home" },
  ];
}

const HOME = [0, -0.161037389, 0, -2.44459747, 0, 2.2267522, Math.PI / 4];   // LIBERO's start joints
const GAINS = [4500, 4500, 3500, 3500, 2000, 2000, 2000];                     // the arm's position servos, both worlds alike
const STEP = 0.002, EVERY = 10, SPEED = 0.32, SLOW = 0.12;                     // seconds; steps per frame; metres a second
const TOUCH = 0.012;                                                          // metres the hand lags its order: it has touched something
const length = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export class World {
  constructor(mj, xml, things) {        // things: per key its body, and the middle and half size of what is drawn of it
    this.mj = mj;
    this.m = mj.MjModel.from_xml_string(xml);
    this.d = new mj.MjData(this.m);
    this.k = new mj.MjData(this.m);
    const id = (type, name) => mj.mj_name2id(this.m, type.value, name), { mjOBJ_BODY: BODY, mjOBJ_SITE: SITE } = mj.mjtObj;
    this.site = id(SITE, "gripper0_grip_site");
    this.things = things;
    this.body = Object.fromEntries(Object.entries(things).map(([k, t]) => [k, id(BODY, t.body)]));
    this.drawn = [];                      // the bodies the page draws, by name, in the order of a frame's numbers
    for (let b = 1; b < this.m.nbody; b++) this.drawn.push(mj.mj_id2name(this.m, BODY.value, b));
    GAINS.forEach((kp, j) => { this.m.actuator_gainprm[10 * j] = kp; this.m.actuator_biasprm[10 * j + 1] = -kp; this.m.actuator_biasprm[10 * j + 2] = -kp / 10; });
    this.jp = new mj.DoubleBuffer(3 * this.m.nv);
    this.jr = new mj.DoubleBuffer(3 * this.m.nv);
    this.reset();
    this.start = this.measureAll();
  }

  reset() {
    const { mj, m, d } = this;
    mj.mj_resetData(m, d);
    HOME.forEach((q, i) => { d.qpos[i] = q; d.ctrl[i] = q; });
    d.qpos[7] = 0.04; d.qpos[8] = -0.04;
    this.fingers(true);
    mj.mj_forward(m, d);
    this.q = [...HOME];
    this.at = this.first = this.hand();
    this.yaw = 0;
    this.frames = null;
    this.count = 0;
    this.steps(400);                      // the things come to rest
    this.count = 0;
  }

  fingers(open) { this.d.ctrl[7] = open ? 0.04 : 0; this.d.ctrl[8] = open ? -0.04 : 0; }
  hand() { return [...this.d.site_xpos.slice(3 * this.site, 3 * this.site + 3)]; }
  gap() { return this.d.qpos[7] - this.d.qpos[8]; }
  middle(key) {                         // of the thing as it is drawn
    const b = this.body[key], at = this.d.xpos.slice(3 * b, 3 * b + 3), r = this.d.xmat.slice(9 * b, 9 * b + 9), c = this.things[key].middle;
    return [0, 1, 2].map((i) => at[i] + r[3 * i] * c[0] + r[3 * i + 1] * c[1] + r[3 * i + 2] * c[2]);
  }
  upright(key) { return this.d.xmat[9 * this.body[key] + 8]; }      // the thing's own upward axis, how far it still points up
  within(key, other) {                  // is the middle of one thing inside the walls and under the rim of the other?
    const b = this.body[other], r = this.d.xmat.slice(9 * b, 9 * b + 9), p = this.middle(key), q = this.middle(other), h = this.things[other].half, e = p.map((v, i) => v - q[i]);
    const own = [0, 1, 2].map((i) => r[i] * e[0] + r[3 + i] * e[1] + r[6 + i] * e[2]);
    return Math.abs(own[0]) < h[0] && Math.abs(own[1]) < h[1] && Math.abs(own[2]) < h[2] + 0.02;
  }
  measureAll() { return Object.fromEntries(Object.keys(this.body).map((k) => [k, { at: this.middle(k), up: this.upright(k) }])); }

  pose() {
    const { d } = this, n = this.drawn.length, out = new Float32Array(7 * n);
    for (let i = 0; i < n; i++) {
      out.set(d.xpos.slice(3 * (i + 1), 3 * (i + 1) + 3), 7 * i);
      out.set(d.xquat.slice(4 * (i + 1), 4 * (i + 1) + 4), 7 * i + 3);
    }
    return out;
  }

  steps(n) {
    for (let i = 0; i < n; i++) {
      this.mj.mj_step(this.m, this.d);
      if (++this.count % EVERY === 0 && this.frames) this.frames.push(this.pose());
    }
  }

  // The joints that hold the fingertips at p, the hand pointing down and turned by yaw: damped least squares from where it is.
  reach(p, yaw) {
    const { mj, m, k } = this, nv = m.nv, c = Math.cos(yaw), s = Math.sin(yaw), W = [s, c, 0, c, -s, 0, 0, 0, -1];
    for (let turn = 0; turn < 60; turn++) {
      this.q.forEach((q, i) => { k.qpos[i] = q; });
      mj.mj_kinematics(m, k);
      mj.mj_comPos(m, k);
      const x = k.site_xpos.slice(3 * this.site, 3 * this.site + 3), r = k.site_xmat.slice(9 * this.site, 9 * this.site + 9), e = [p[0] - x[0], p[1] - x[1], p[2] - x[2], 0, 0, 0];
      for (let a = 0; a < 3; a++) {
        const u = [r[a], r[3 + a], r[6 + a]], v = [W[a], W[3 + a], W[6 + a]];
        e[3] += 0.5 * (u[1] * v[2] - u[2] * v[1]); e[4] += 0.5 * (u[2] * v[0] - u[0] * v[2]); e[5] += 0.5 * (u[0] * v[1] - u[1] * v[0]);
      }
      if (Math.hypot(...e) < 1e-4) break;
      mj.mj_jacSite(m, k, this.jp, this.jr, this.site);
      const jp = this.jp.GetView(), jr = this.jr.GetView(), J = Array.from({ length: 6 }, (_, i) => Array.from({ length: 7 }, (_, j) => (i < 3 ? jp[i * nv + j] : jr[(i - 3) * nv + j])));
      const A = J.map((row, i) => [...J.map((other, j) => row.reduce((t, v, n) => t + v * other[n], i === j ? 1e-4 : 0)), e[i]]);
      for (let i = 0; i < 6; i++) {
        let b = i;
        for (let n = i; n < 6; n++) if (Math.abs(A[n][i]) > Math.abs(A[b][i])) b = n;
        [A[i], A[b]] = [A[b], A[i]];
        for (let n = 0; n < 6; n++) if (n !== i) { const f = A[n][i] / A[i][i]; for (let q = i; q < 7; q++) A[n][q] -= f * A[i][q]; }
      }
      this.q = this.q.map((q, j) => q + Math.max(-0.2, Math.min(0.2, J.reduce((t, row, i) => t + (row[j] * A[i][6]) / A[i][i], 0))));
    }
  }

  // Along a straight line, gently at both ends. A gentle move stops where the hand touches something.
  goto(p, yaw, gentle) {
    const from = this.at, y0 = this.yaw, far = length(p, from), wide = Math.abs(yaw - y0) * 0.12, n = Math.max(10, Math.ceil((1.5 * Math.max(far, wide)) / (gentle ? SLOW : SPEED) / (STEP * EVERY)));
    for (let i = 1; i <= n; i++) {
      const t = i / n, f = t * t * (3 - 2 * t), to = from.map((v, j) => v + (p[j] - v) * f);
      this.reach(to, y0 + (yaw - y0) * f);
      this.q.forEach((q, j) => { this.d.ctrl[j] = q; });
      this.steps(EVERY);
      this.at = to;
      const met = gentle ? this.touches() : [], table = met.includes("table");
      if (table || (met.length && length(this.hand(), to) > TOUCH)) {
        this.at = this.hand();
        this.at[2] += table ? 0.003 : 0;      // off the table, so that the fingers can close
        this.yaw = y0 + (yaw - y0) * f;
        this.reach(this.at, this.yaw);
        this.q.forEach((q, j) => { this.d.ctrl[j] = q; });
        this.steps(80);
        return table ? null : met[0];
      }
    }
    this.yaw = yaw;
    this.steps(100);
    return null;
  }

  // What the hand or the arm touches: the things by their keys, and "table".
  touches() {
    const { d, m } = this, list = d.contact, keys = Object.entries(this.body), mine = (b) => /^(robot0|gripper0)_/.test(this.drawn[b - 1] || ""), found = new Set();
    for (let i = 0; i < list.size(); i++) {
      const c = list.get(i), a = m.geom_bodyid[c.geom1], b = m.geom_bodyid[c.geom2];
      if (mine(a) !== mine(b) && c.dist < 0.001) { const other = mine(a) ? b : a; found.add(keys.find(([, id]) => id === other)?.[0] || "table"); }
      c.delete?.();
    }
    list.delete?.();
    return [...found];
  }

  // known: where the things are, as the sandbox measures them. The program is the same on both sides, and so are its numbers.
  run(program, thing, known) {
    this.reset();
    this.frames = [this.pose()];
    const lines = [], note = { stopped: null, held: 0, lifted: 0 };
    for (const line of program) {
      lines.push(this.frames.length - 1);
      if (line.op === "measure") this.steps(60);
      else if (line.op === "goto") {
        const from = known[line.from === "item" ? thing : "basket"].at, stop = this.goto(from.map((v, i) => v + line.by[i]), line.yaw, line.gentle);
        if (line.gentle && line.from === "item") note.stopped = stop;
        if (!line.gentle && line.from === "item" && line !== program[2]) note.lifted = this.middle(thing)[2] - this.start[thing].at[2];
      } else if (line.op === "home") {
        this.goto([this.at[0], this.at[1], this.first[2]], line.yaw ?? this.yaw);
        this.goto(this.first, 0);
      } else { this.fingers(line.op === "open"); this.steps(250); if (line.op === "close") note.held = this.gap(); }
    }
    this.steps(150);
    const frames = this.frames;
    this.frames = null;
    const out = new Float32Array(frames.length * frames[0].length);
    frames.forEach((f, i) => out.set(f, i * f.length));
    return { frames: out, count: frames.length, fps: 1 / (STEP * EVERY), lines, verdict: this.judge(thing, note) };
  }

  // The verdict, from the world's exact state: the three things the program should bring about, and why the first one missed did not.
  judge(thing, note) {
    const now = this.measureAll(), it = now[thing], inside = this.within(thing, "basket");
    const moved = Object.keys(now).filter((k) => k !== thing && (length(now[k].at, this.start[k].at) > (k === "basket" ? 0.05 : 0.025) || now[k].up < this.start[k].up - 0.3));
    const grasped = note.lifted > 0.08, checks = { grasped, inside: grasped && inside, others: !moved.length }, passed = checks.grasped && checks.inside && checks.others;
    const why = passed ? null : !grasped ? (note.stopped ? { kind: "stopped", by: note.stopped } : { kind: note.lifted > 0.015 ? "slipped" : "empty" }) : !checks.inside ? { kind: "outside" } : { kind: "moved", by: moved[0] };
    return { passed, checks, why, end: it.at, lifted: note.lifted, held: note.held };
  }
}

/* The robot as far as it is built: what an action adds has its colours, what stands already is pale, the rest is missing. */
import { groups } from "../js/model.js";
import { Stage, VIEW } from "../js/stage.js";

const T = window.THREE;
const FOLLOW = 7, COMES = 0.9, OPENS = 1.6, WAITS = 0.6, NEAR = 120, FAR = 5000, SMALLEST = 95, SMALLEST_ALONE = 34, MARGIN = 1.08, TAP = 6, GHOST = 0.17, BLACK = 0.11;     // 1/s; s; s at the table; s; mm; mm; mm; mm; share; pixels; opacity; brightness
const BEARING = /轴承 .*ZZ$/, BRIGHT = "steel";      // black in the model, hard to see on black sheets
const REST = { clip: "lift", t: 0, drive: 0 };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** The prints that lie alone on the table join the parts of the robot. */
export function joined(robot, props, plan) {
  const shapes = robot.shapes.length, extra = props.parts.map((p) => p.map((v, i) => (i === 0 ? v + shapes : i === 2 || (i >= 17 && i < 20) ? 0 : v)));
  return [
    { ...robot, shapes: [...robot.shapes, ...props.shapes], parts: [...robot.parts, ...extra] },
    { ...plan, stage: [...plan.stage, ...props.parts.map((p) => p[2])], way: [...plan.way, ...props.parts.map((p) => p.slice(17, 20))], label: [...plan.label, ...plan.props], side: [...plan.side, ...props.parts.map(() => 0)] },
  ];
}

/** The model with action and side in place of the subsystem, and the way every part comes from in place of the exploded view. */
function staged(robot, plan) {
  const first = robot.subs.length, count = plan.steps.reduce((n, s) => n + s.actions.length, 0);
  const steel = robot.shades.indexOf(BRIGHT);
  const row = (part, sub, way, name) => part.map((v, i) => (i === 1 && BEARING.test(name) ? steel : i === 2 ? first + sub : i >= 17 && i < 20 ? way[i - 17] : v));
  return {
    ...robot, gone: 2,
    subs: [...robot.subs, ...Array.from({ length: count * 2 }, (_, i) => String(i))],
    when: Object.fromEntries(robot.subs.map((s) => [s, [0, 1]])),
    parts: robot.parts.map((p, i) => row(p, plan.stage[i] * 2 + plan.side[i], plan.way[i], plan.names[plan.label[i]])),
    lines: robot.lines.map((l, i) => ({ ...l, part: l.part.map((v, k) => (k === 1 ? first + plan.lines[i] * 2 : v)), far: [0, 0, 0] })),
  };
}

const PUSHED = 0.55;                                          // share of the time for the way along the shaft
const ease = (p) => { const q = clamp(p, 0, 1); return q * q * (3 - 2 * q); };
const placeOf = (mesh) => { const sub = Number(mesh.userData.sub); return [sub >> 1, sub & 1]; };

export class Bench {
  constructor(canvas, bare, props, first, tapped) {
    const [robot, plan] = joined(bare, props, first), model = staged(robot, plan), named = new Map(robot.parts.map((p, i) => [`${robot.shapes[p[0]].n},${p.slice(5, 17)}`, plan.names[plan.label[i]]]));
    Object.assign(this, { canvas, tapped, stage: new Stage(canvas, model), actions: plan.steps.flatMap((s) => s.actions), action: 0, alone: false, apart: false, came: 1, wait: 0, dirty: true });
    this.lists = groups(model).map((g) => g.list.map(({ shape, m }) => ({ corners: shape.m, name: named.get(`${shape.n},${m}`) })));
    this.stage.ghost.opacity = GHOST;
    robot.shades.forEach((shade, i) => { if (shade === "plate_black") this.stage.paints[i].color.setScalar(BLACK); });          // black sheets would vanish on the dark ground
    this.come = this.stage.parts.map((m) => m.userData.far);
    this.now = { az: 0.7, el: 0.3, dist: 1600, at: new T.Vector3(0, 0, 175) };
    this.goal = { ...this.now, at: this.now.at.clone() };
    this.still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.hands();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.last = performance.now();
    requestAnimationFrame((ms) => this.loop(ms));
  }

  /** action: number of the action, or null for the finished robot. */
  show(action, view, box, alone = false) {
    const whole = action === null, moves = action !== this.action, plan = whole ? null : this.actions[action], old = new Set(plan ? plan.old : []);
    Object.assign(this, { action, alone, box, plan, old });
    this.stage.meshes.forEach((m, i) => {
      const [own, side] = placeOf(m), pale = !whole && old.has(own), twin = m.children[0], brought = plan && plan.bring[own];
      m.userData.far = brought ? [brought[0], side ? -brought[1] : brought[1], brought[2]] : own === action && this.come[i] ? this.come[i] : [0, 0, 0];
      m.material = pale ? this.stage.ghost : this.stage.paints[m.userData.colour];
      Object.assign(m, { renderOrder: pale ? 3 : 0, castShadow: !pale });
      Object.assign(twin, { visible: pale, renderOrder: 2 });
    });
    if (moves) this.start();
    this.goal.az += Math.atan2(Math.sin(view[0] - this.goal.az), Math.cos(view[0] - this.goal.az));
    this.goal.el = view[1];
    this.fit();
    this.place();
  }

  /** The parts come from where they start; pulled apart they stay there. */
  start() {
    const rest = this.action === null || this.still;
    this.came = rest && !this.apart ? 1 : 0;
    this.wait = this.plan && this.plan.table ? WAITS : 0;
  }

  pull(apart) {
    this.apart = apart;
    if (this.still) { this.came = apart ? 0 : 1; this.place(); }
    this.wait = 0;
  }

  fit() {
    if (!this.box) return;
    const [a, b, c, d, e, f] = this.box, size = Math.max(this.plan && this.plan.solo ? SMALLEST_ALONE : SMALLEST, Math.hypot(d - a, e - b, f - c) / 2), wide = Math.min(1, this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight));
    this.goal.at.set((a + d) / 2, (b + e) / 2, (c + f) / 2);
    this.goal.dist = (size * MARGIN) / Math.sin((VIEW * Math.PI) / 360) / wide;
    this.dirty = true;
  }

  place() {
    const { stage } = this;
    stage.shown = "";
    stage.pose({ ...REST, apart: 1 - this.came });
    this.turned();
    stage.floor.visible = !this.alone && !(this.plan && this.plan.table && !this.plan.solo);
    for (const m of stage.meshes) {
      const [own, side] = placeOf(m);
      m.visible = this.plan ? (own === this.action || own in this.plan.bring || (this.old.has(own) && !this.alone)) && !(side && this.plan.half) : !this.actions[own].solo;
    }
    this.dirty = true;
  }

  /** An assembly that goes on turned: along its shaft first, then round to its place. */
  turned() {
    const turn = this.plan && this.plan.turn;
    if (!turn) return;
    const push = 1 - ease(this.came / PUSHED), round = 1 - ease((this.came - PUSHED) / (1 - PUSHED));
    for (const m of this.stage.parts) {
      const [own, side] = placeOf(m);
      if (!turn.of.includes(own)) continue;
      const s = side ? -1 : 1, far = this.plan.bring[own], at = new T.Vector3(turn.at[0], turn.at[1] * s, turn.at[2]);
      m.matrix.makeRotationAxis(new T.Vector3(turn.axis[0], turn.axis[1] * s, turn.axis[2]).normalize(), (turn.deg * s * round * Math.PI) / 180);
      m.matrix.setPosition(at.clone().sub(at.clone().applyMatrix4(m.matrix)).add(new T.Vector3(far[0], far[1] * s, far[2]).multiplyScalar(push)));
      m.matrixWorldNeedsUpdate = true;
    }
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.stage.resize(w, h, 0);
    this.fit();
  }

  loop(ms) {
    requestAnimationFrame((t) => this.loop(t));
    const dt = Math.min(0.05, (ms - this.last) / 1000), { now, goal, stage } = this, k = 1 - Math.exp(-dt * FOLLOW);
    this.last = ms;
    const end = this.apart && this.action !== null ? 0 : 1;
    if (this.came !== end && this.wait > 0) this.wait -= dt;
    else if (this.came !== end) { const by = dt / (this.plan && this.plan.table ? OPENS : COMES); this.came = end ? Math.min(1, this.came + by) : Math.max(0, this.came - by); this.place(); }
    const left = Math.abs(goal.az - now.az) + Math.abs(goal.el - now.el) + Math.abs(goal.dist - now.dist) / 1000 + goal.at.distanceTo(now.at) / 1000;
    if (left < 1e-4 && !this.dirty) return;
    for (const key of ["az", "el", "dist"]) now[key] += (goal[key] - now[key]) * k;
    now.at.lerp(goal.at, k);
    stage.camera.position.set(Math.cos(now.az) * Math.cos(now.el), Math.sin(now.az) * Math.cos(now.el), Math.sin(now.el)).multiplyScalar(now.dist).add(now.at);
    stage.camera.near = Math.max(5, now.dist / 40);
    stage.camera.updateProjectionMatrix();
    stage.camera.lookAt(now.at);
    this.dirty = false;
    stage.draw();
  }

  /** Name of the part under the finger. */
  hit(x, y) {
    const r = this.canvas.getBoundingClientRect(), ray = new T.Raycaster(), { stage } = this;
    ray.setFromCamera(new T.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), stage.camera);
    const found = ray.intersectObjects(stage.parts.filter((m) => m.visible), false), hit = found.find((h) => h.object.material !== stage.ghost) || found[0];
    if (!hit) return "";
    let at = hit.faceIndex * 3;
    return this.lists[stage.parts.indexOf(hit.object)].find((p) => (at -= p.corners) < 0)?.name || "";
  }

  hands() {
    const { canvas, goal } = this, fingers = new Map();
    let spread = 0, middle = null, tap = null;
    const shift = (dx, dy) => {
      const mm = (2 * goal.dist * Math.tan((VIEW * Math.PI) / 360)) / canvas.clientHeight, e = this.stage.camera.matrixWorld.elements;
      goal.at.add(new T.Vector3(e[0], e[1], e[2]).multiplyScalar(-dx * mm)).add(new T.Vector3(e[4], e[5], e[6]).multiplyScalar(dy * mm));
    };
    const two = ([a, b]) => {
      const wide = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), at = [(a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2];
      if (spread) { goal.dist = clamp(goal.dist * (spread / wide), NEAR, FAR); shift(at[0] - middle[0], at[1] - middle[1]); }
      [spread, middle] = [wide, at];
    };
    canvas.addEventListener("pointerdown", (e) => {
      fingers.set(e.pointerId, e);
      canvas.setPointerCapture(e.pointerId);
      tap = fingers.size === 1 && e.button === 0 ? [e.clientX, e.clientY] : null;
      spread = 0;
    });
    canvas.addEventListener("pointermove", (e) => {
      const before = fingers.get(e.pointerId);
      if (!before) return;
      fingers.set(e.pointerId, e);
      if (tap && Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) > TAP) tap = null;
      const dx = e.clientX - before.clientX, dy = e.clientY - before.clientY;
      if (fingers.size === 2) two([...fingers.values()]);
      else if (e.buttons & 2 || e.shiftKey) shift(dx, dy);
      else { goal.az -= dx * 0.0075; goal.el = clamp(goal.el + dy * 0.006, -1.4, 1.5); }
      this.dirty = true;
    });
    for (const end of ["pointerup", "pointercancel"]) canvas.addEventListener(end, (e) => {
      fingers.delete(e.pointerId);
      spread = 0;
      if (tap && end === "pointerup") this.tapped(this.hit(...tap));
      tap = null;
    });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      goal.dist = clamp(goal.dist * Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), NEAR, FAR);
      this.dirty = true;
    }, { passive: false });
  }
}

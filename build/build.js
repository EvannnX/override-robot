/* The pages of the tutorial: before the start, the steps with their actions, first power on. */
import { load } from "../js/model.js";
import { Bench } from "./scene.js?v=3";

const $ = (id) => document.getElementById(id);
const nav = $("steps"), text = $("text"), back = $("back"), next = $("next"), alone = $("alone"), bar = $("load"), named = $("name"), apart = $("apart");
const WHOLE = { view: [0.72, 0.2], box: [-187, -188, 0, 187, 188, 380] }, CABLES_AT = ["走线", "配好 17 根智能线"];

function make(tag, words = "", more = {}) {
  return Object.assign(document.createElement(tag), { textContent: words }, more);
}

function list(rows, tag = "li") {
  const ul = make("ul");
  ul.append(...rows.map((w) => make(tag, w)));
  return ul;
}

function table(heads, rows, name = "num") {
  const t = make("table", "", { className: name }), head = t.createTHead().insertRow(), body = t.createTBody();
  head.append(...heads.map((h) => make("th", h)));
  for (const cells of rows) {
    const tr = body.insertRow();
    for (const c of cells) {
      const [word, small] = [c].flat(), td = tr.insertCell();
      td.textContent = word;
      if (small) td.append(make("small", small));
    }
  }
  return t;
}

/** Every page: a step with one open action, or one of the two texts. */
function pagesOf(plan) {
  let n = 0;
  const steps = plan.steps.flatMap((step, s) => step.actions.map((action, a) => ({ hash: `${s + 1}-${a + 1}`, s, a, step, action, number: n++ })));
  return [{ hash: "prep", title: "开始之前" }, ...steps, { hash: "power", title: "第一次开机" }];
}

function details(action, plan) {
  const box = make("div");
  box.append(list(action.work));
  const parts = action.parts.map(([name, spec, file, n]) => [[name, spec || file], n]), screws = action.screws.map(([name, n]) => [name, n]);
  if (parts.length) box.append(table(["零件", "数量"], parts));
  if (screws.length) box.append(table(["螺丝和螺母", "数量"], screws));
  if (CABLES_AT.includes(action.name)) box.append(table(["口", "接到", "官方线长 mm"], plan.cables.map(([port, to, long]) => [port, to, long])));
  if (action.link) box.append(make("a", action.link[0], { href: action.link[1], target: "_blank", rel: "noopener", className: "more" }));
  return box;
}

function start(plan) {
  const pages = pagesOf(plan);
  let at = 0, bench = null;

  const goTo = (i) => { history.pushState(null, "", `#${pages[i].hash}`); open(i); };
  const buttons = [["开始之前", 0], ...plan.steps.map((s, i) => [`${i + 1}　${s.name}`, pages.findIndex((p) => p.s === i)]), ["第一次开机", pages.length - 1]].map(([word, i]) => {
    const b = make("button", word, { type: "button" });
    b.addEventListener("click", () => goTo(i));
    return [b, i];
  });
  nav.append(make("a", "3D 模型", { href: "../" }), ...buttons.map(([b]) => b));

  function pull(on) {
    apart.setAttribute("aria-pressed", String(on));
    apart.textContent = on ? "装回去" : "拆开看";
    if (bench) bench.pull(on);
  }

  function draw() {
    const { step, action, number } = pages[at];
    if (!bench) return;
    if (step) bench.show(number, action.view, action.box, alone.getAttribute("aria-pressed") === "true");
    else bench.show(null, WHOLE.view, WHOLE.box);
  }

  function write(page) {
    if (!page.step) return [document.importNode($(page.hash).content, true)];
    const { step, s, a } = page;
    const rows = step.actions.map((action, i) => {
      const row = make("div", "", { className: i === a ? "act on" : "act" }), b = make("button", action.name, { type: "button" });
      b.setAttribute("aria-expanded", String(i === a));
      b.addEventListener("click", () => goTo(at - a + i));
      row.append(b, ...(i === a ? [details(action, plan)] : []));
      return row;
    });
    const check = make("div", "", { className: "check" });
    check.append(make("h2", "装完检查"), list([step.check]));
    return [make("p", `第 ${s + 1} 步，共 ${plan.steps.length} 步`, { className: "count" }), make("h1", step.name), ...rows, check];
  }

  function open(i) {
    const before = pages[at];
    at = i;
    const page = pages[i];
    text.replaceChildren(...write(page));
    const on = text.querySelector(".act.on");
    text.scrollTop = 0;
    if (on && page.a > 0) text.scrollTop = on.offsetTop - text.offsetTop - 12;
    buttons.forEach(([b, first]) => {
      const here = page.step ? pages[first].s === page.s : first === i;
      if (here) { b.setAttribute("aria-current", "step"); if (before.s !== page.s || !page.step) nav.scrollLeft = b.offsetLeft - 20; } else b.removeAttribute("aria-current");
    });
    back.disabled = i === 0;
    next.disabled = i === pages.length - 1;
    apart.hidden = !page.step;
    alone.hidden = !page.step || !page.action.old.length;
    pull(false);
    named.textContent = page.step ? page.action.half : "";
    document.title = `${page.step ? page.step.name : page.title} · Override 搭建教程`;
    draw();
  }

  const fromHash = () => Math.max(0, pages.findIndex((p) => p.hash === location.hash.slice(1)));
  back.addEventListener("click", () => goTo(at - 1));
  next.addEventListener("click", () => goTo(at + 1));
  alone.addEventListener("click", () => { alone.setAttribute("aria-pressed", String(alone.getAttribute("aria-pressed") !== "true")); draw(); });
  apart.addEventListener("click", () => pull(apart.getAttribute("aria-pressed") !== "true"));
  addEventListener("popstate", () => open(fromHash()));
  addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight" && !next.disabled) next.click();
    if (e.key === "ArrowLeft" && !back.disabled) back.click();
  });
  open(fromHash());
  return (robot, props) => { bench = new Bench($("view"), robot, props, plan, (name) => { named.textContent = name; }); draw(); };
}

function failed(e) {
  console.error(e);
  bar.classList.add("done");
  named.textContent = "3D 模型没有加载出来，请刷新一次。文字步骤可以照常看。";
}

fetch("steps.json?v=6").then((r) => { if (!r.ok) throw new Error(`steps.json: ${r.status}`); return r.json(); })
  .then((plan) => {
    const ready = start(plan);
    return Promise.all([load("../model.bin?v=3", (share) => { bar.firstElementChild.style.transform = `scaleX(${share})`; }), load("props.bin?v=5", () => {})]).then(([robot, props]) => { ready(robot, props); bar.classList.add("done"); });
  })
  .catch(failed);

const fs = require("node:fs"),
  vm = require("node:vm"),
  assert = require("node:assert/strict");
const source = fs.readFileSync("js/nebula.uc.js", "utf8");
const code =
  source.slice(
    source.indexOf("  class NebulaGradientSliderModule"),
    source.indexOf("  // ========== NebulaTitlebarBackgroundModule"),
  ) + "\nthis.Module=NebulaGradientSliderModule;";
let slider,
  next = 0;
const timers = new Map(),
  properties = new Map();
const makeSlider = (value = "0") => ({
  value,
  max: "0.9",
  attrs: new Map([["min", "0.1"]]),
  listeners: new Set(),
  get min() {
    return this.attrs.get("min");
  },
  set min(v) {
    this.attrs.set("min", String(v));
  },
  getAttribute(k) {
    return this.attrs.get(k) ?? null;
  },
  setAttribute(k, v) {
    this.attrs.set(k, v);
  },
  removeAttribute(k) {
    this.attrs.delete(k);
  },
  addEventListener(k, f) {
    this.listeners.add(f);
  },
  removeEventListener(k, f) {
    this.listeners.delete(f);
  },
});
// Mirrors Zen 1.25's nsZenThemePicker: alphas derive from layerIntensity.
const proto = {
  get layerIntensity() {
    return Math.min(1, Math.max(0, (this.currentOpacity - 0) / 0.9));
  },
  get layerAlpha() {
    return 0.2 + 0.68 * this.layerIntensity ** 2;
  },
  get translucentLayerAlpha() {
    return 0.85 + 0.03 * this.layerIntensity ** 2;
  },
  get windowAlpha() {
    return 0.35 + 0.65 * this.layerIntensity ** 2;
  },
  onWorkspaceChange(space) {
    assert.equal(space.uuid, "active", "repaints the saved active space");
    this.repaints++;
  },
  updateCurrentWorkspace() {
    throw new Error("must not rebuild the theme from the picker panel");
  },
};
const makePicker = (name, currentOpacity) =>
  Object.assign(Object.create(proto), { name, currentOpacity, repaints: 0 });
const picker = makePicker("first", 0),
  second = makePicker("second", 0);
const workspaces = { getActiveWorkspace: () => ({ uuid: "active" }) };
const context = {
  window: { gZenThemePicker: picker, gZenWorkspaces: workspaces },
  document: {
    documentElement: {
      style: {
        setProperty(k, v) {
          properties.set(k, v);
        },
        removeProperty(k) {
          properties.delete(k);
        },
      },
    },
    querySelector() {
      return slider;
    },
  },
  Nebula: { logger: { log() {}, error() {}, debug() {} } },
  setTimeout(fn) {
    timers.set(++next, fn);
    return next;
  },
  clearTimeout(id) {
    timers.delete(id);
  },
};
vm.createContext(context);
vm.runInContext(code, context);
const PATCHED = [
  "layerIntensity",
  "layerAlpha",
  "translucentLayerAlpha",
  "windowAlpha",
];
slider = makeSlider();
const firstSlider = slider,
  one = new context.Module();
one.init();
assert.equal(one._patched, true, "current picker instance must be patched");
assert.equal(picker.repaints, 1, "patching repaints the current theme");
assert.equal(picker.layerAlpha, 0, "opacity 0 removes the opaque tint");
assert.equal(picker.translucentLayerAlpha, 0);
assert.equal(picker.windowAlpha, 0, "opacity 0 is fully transparent on Mica");
assert.equal(second.windowAlpha, 0.35, "another window stays unaffected");
picker.currentOpacity = 0.5;
assert.equal(picker.layerIntensity, 0.5, "intensity keeps the native min 0.1");
assert.equal(picker.layerAlpha, 0.2 + 0.68 * 0.25);
picker.currentOpacity = 0.05;
assert.equal(picker.layerIntensity, 0, "below the native min clamps to 0");
assert.equal(picker.layerAlpha, 0.2, "only exactly 0 is transparent");
picker.currentOpacity = 0;
context.window = { gZenThemePicker: second, gZenWorkspaces: workspaces };
slider = makeSlider(".5");
const two = new context.Module();
two.init();
assert.equal(second.windowAlpha, 0);
assert.equal(picker.windowAlpha, 0);
one.destroy();
for (const name of PATCHED) assert.equal(Object.hasOwn(picker, name), false);
assert.equal(picker.repaints, 2, "destroy repaints with native alphas");
assert.equal(picker.windowAlpha, 0.35);
assert.equal(firstSlider.min, "0.1");
assert.equal(firstSlider.listeners.size, 0);
two.destroy();
context.window = { gZenWorkspaces: workspaces };
slider = null;
const waiting = new context.Module();
waiting.init();
const queued = [...timers.values()][0];
waiting.destroy();
queued();
assert.equal(timers.size, 0);
assert.equal(waiting._patched, false);
slider = makeSlider();
const delayed = new context.Module();
delayed.init();
assert.equal(timers.size, 1);
context.window.gZenThemePicker = picker;
const [id, fn] = timers.entries().next().value;
timers.delete(id);
fn();
assert.equal(delayed._patched, true);
delayed.destroy();
slider = makeSlider();
const chained = new context.Module();
chained.init();
const external = { get: () => 0.42, configurable: true };
Object.defineProperty(picker, "windowAlpha", external);
chained.destroy();
assert.equal(picker.windowAlpha, 0.42, "a getter replaced by others is kept");
assert.equal(Object.hasOwn(picker, "layerAlpha"), false);
console.log(
  "PASS gradient picker: layered alpha API, native intensity range, per-window isolation, delayed initialization, cancellation and getter restoration",
);

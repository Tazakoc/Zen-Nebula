const fs = require("node:fs"),
  vm = require("node:vm"),
  assert = require("node:assert/strict");
const source = fs.readFileSync(
  require("node:path").join(__dirname, "../js/nebula.uc.js"),
  "utf8",
);
const start = source.indexOf("  class NebulaSettingsBackgroundModule");
const end = source.indexOf("  // Register Nebula Modules", start);
const PROPERTY = "--nebula-workspace-background";

const makeStyle = (props = {}) => ({
  props: new Map(Object.entries(props)),
  getPropertyValue(k) {
    return this.props.get(k) ?? "";
  },
  setProperty(k, v) {
    this.props.set(k, v);
  },
  removeProperty(k) {
    this.props.delete(k);
  },
});
const makeTarget = () => ({
  listeners: new Map(),
  addEventListener(type, fn) {
    this.listeners.set(type, fn);
  },
  removeEventListener(type, fn) {
    if (this.listeners.get(type) === fn) this.listeners.delete(type);
  },
});

const source_el = {
  style: makeStyle({ "--zen-main-browser-background": "rgba(0, 0, 0, 0.4)" }),
};
const settings = { document: { documentElement: { style: makeStyle() } } };
const browserWindow = makeTarget();
let recentBrowser = browserWindow,
  recentSettings = settings,
  mutation = null,
  disconnected = 0;
const observers = new Set();
const context = {
  window: browserWindow,
  document: {
    getElementById: (id) =>
      id === "zen-browser-background" ? source_el : null,
  },
  MutationObserver: class {
    constructor(fn) {
      mutation = fn;
    }
    observe(target, options) {
      assert.equal(target, source_el);
      assert.deepEqual([...options.attributeFilter], ["style"]);
    }
    disconnect() {
      disconnected++;
    }
  },
  Services: {
    wm: {
      getMostRecentWindow: (type) =>
        type === "navigator:browser" ? recentBrowser : recentSettings,
    },
    obs: {
      addObserver: (o, topic) => observers.add(`${topic}`) && o,
      removeObserver: (o, topic) => observers.delete(`${topic}`),
    },
  },
};
vm.createContext(context);
vm.runInContext(
  source.slice(start, end) + "\nthis.Module = NebulaSettingsBackgroundModule;",
  context,
);
const value = () =>
  settings.document.documentElement.style.getPropertyValue(PROPERTY);

const mod = new context.Module();
mod.init();
assert.equal(value(), "rgba(0, 0, 0, 0.4)", "init mirrors the current theme");
assert.ok(observers.has("domwindowopened"));
assert.equal(typeof browserWindow.listeners.get("activate"), "function");

source_el.style.setProperty("--zen-main-browser-background", "red");
mutation();
assert.equal(value(), "red", "a workspace switch updates the settings window");

recentBrowser = {};
source_el.style.setProperty("--zen-main-browser-background", "blue");
mutation();
assert.equal(value(), "red", "only the most recent browser window writes");
recentBrowser = browserWindow;

source_el.style.removeProperty("--zen-main-browser-background");
browserWindow.listeners.get("activate")();
assert.equal(value(), "", "no theme falls back to the CSS default");

recentSettings = null;
source_el.style.setProperty("--zen-main-browser-background", "green");
mutation();
const opened = makeTarget();
mod.observe(opened, "domwindowopened");
recentSettings = settings;
opened.listeners.get("load")();
assert.equal(value(), "green", "a newly opened settings window gets the theme");

mod.destroy();
mod.destroy();
assert.equal(disconnected, 1, "repeated cleanup is harmless");
assert.equal(observers.size, 0);
assert.equal(browserWindow.listeners.has("activate"), false);
source_el.style.setProperty("--zen-main-browser-background", "black");
opened.listeners.get("load")();
assert.equal(value(), "green", "a destroyed module stops writing");

context.document.getElementById = () => null;
const missing = new context.Module();
missing.init();
missing.destroy();
assert.equal(observers.size, 0, "no background element means no listeners");

console.log(
  "PASS settings background: mirror on init, theme switches, most-recent ownership, fallback, new windows and cleanup",
);

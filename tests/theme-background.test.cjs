const fs = require("node:fs"),
  vm = require("node:vm"),
  assert = require("node:assert/strict");
const source = fs.readFileSync(
  require("node:path").join(__dirname, "../js/nebula.uc.js"),
  "utf8",
);
const start = source.indexOf("  class NebulaThemeBackgroundModule");
const end = source.indexOf("  // Register Nebula Modules", start);
const SOURCE = "--zen-main-browser-background-toolbar";
const PROPERTY = "--nebula-theme-background";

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

const toolbar = { style: makeStyle({ [SOURCE]: "rgb(15, 15, 15)" }) };
const root = { style: makeStyle() };
let mutation = null,
  disconnected = 0;
const context = {
  document: {
    documentElement: root,
    getElementById: (id) => (id === "zen-toolbar-background" ? toolbar : null),
  },
  MutationObserver: class {
    constructor(fn) {
      mutation = fn;
    }
    observe(target) {
      assert.equal(target, toolbar);
    }
    disconnect() {
      disconnected++;
    }
  },
};
vm.createContext(context);
vm.runInContext(
  source.slice(start, end) + "\nthis.Module = NebulaThemeBackgroundModule;",
  context,
);
const value = () => root.style.getPropertyValue(PROPERTY);

const mod = new context.Module();
mod.init();
assert.equal(value(), "rgb(15, 15, 15)", "init mirrors the sidebar colour");

toolbar.style.setProperty(SOURCE, "rgb(21, 17, 25)");
mutation();
assert.equal(value(), "rgb(21, 17, 25)", "a workspace switch updates it");

toolbar.style.removeProperty(SOURCE);
mutation();
assert.equal(value(), "", "no Zen colour falls back to the CSS default");

toolbar.style.setProperty(SOURCE, "red");
mutation();
mod.destroy();
mod.destroy();
assert.equal(disconnected, 1, "repeated cleanup is harmless");
assert.equal(value(), "", "destroy removes the mirrored colour");

console.log(
  "PASS theme background: mirror on init, workspace switches, fallback and cleanup",
);

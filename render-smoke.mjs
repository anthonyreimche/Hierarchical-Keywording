// Render smoke test against the built bundle: run `npm run smoke` (builds first).
// A recording React expands the panel's component tree once, with hooks held
// at their initial values and kit components left as named markers, so the
// assertions read which kit pieces the panel uses and how they're configured.
import assert from "node:assert";
import { readFileSync } from "node:fs";
import en from "./locales/en.json" with { type: "json" };

globalThis.window ??= globalThis;

function makeStore(init) {
  let state;
  const set = (partial) => {
    const patch = typeof partial === "function" ? partial(state) : partial;
    state = { ...state, ...patch };
  };
  const get = () => state;
  state = typeof init === "function" ? init(set, get) : init;
  const hook = (selector) => (selector ? selector(state) : state);
  hook.getState = get;
  hook.setState = set;
  hook.subscribe = () => () => {};
  return hook;
}

const Fragment = Symbol("Fragment");
const react = {
  Fragment,
  createElement(type, props, ...children) {
    return { type, props: { ...props, children: children.length <= 1 ? children[0] : children } };
  },
  useState: (init) => [typeof init === "function" ? init() : init, () => {}],
  useMemo: (fn) => fn(),
  useCallback: (fn) => fn,
  useRef: (current) => ({ current }),
  useEffect: () => {},
};

function expand(node) {
  if (Array.isArray(node)) return node.map(expand);
  if (!node || typeof node !== "object") return node;
  if (typeof node.type === "function") return expand(node.type(node.props));
  return { type: node.type, props: { ...node.props, children: expand(node.props.children) } };
}

function elements(node, out = []) {
  if (Array.isArray(node)) node.forEach((n) => elements(n, out));
  else if (node && typeof node === "object") {
    out.push(node);
    elements(node.props.children, out);
    for (const value of Object.values(node.props)) {
      if (value && typeof value === "object" && "type" in value && "props" in value) elements(value, out);
    }
  }
  return out;
}

function textOf(node) {
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (!node || typeof node !== "object") return "";
  return textOf(node.props.children);
}

const notices = [];
const notify = (notice) => {
  notices.push(notice);
  return { update() {}, close() {} };
};
const ui = new Proxy(
  {},
  { get: (_, key) => (key === "tokens" ? {} : key === "notify" ? notify : `ui.${String(key)}`) },
);

// api.i18n as Safelight words it: the language's file, then en.json's plural
// forms, then the English key; placeholders filled, a count picking the form.
let messages = {};
const t = (key, values) => {
  const message = messages[key] ?? en[key] ?? key;
  const text = typeof message === "string" ? message : values?.count === 1 ? message.one : message.other;
  return text.replace(/\{(\w+)\}/g, (token, name) => (values?.[name] === undefined ? token : String(values[name])));
};
const i18n = { t, useT: () => t, language: () => "en", useLanguage: () => "en", onChange: () => () => {} };

const settingsMap = new Map();
const stores = [];
const photos = [];
const api = {
  version: 1,
  extensionId: "com.safelight.hierarchical-keywording",
  react,
  ui,
  components: { ContextMenu: "ContextMenu" },
  stores: {
    useCatalogStore: makeStore({ photos, selectedIds: new Set(), activePhotoId: null }),
    create(init) {
      const store = makeStore(init);
      stores.push(store);
      return store;
    },
  },
  dock: { togglePanel() {} },
  settings: {
    get: (k, fb) => (settingsMap.has(k) ? settingsMap.get(k) : fb),
    set: (k, v) => settingsMap.set(k, v),
    onChange: () => () => {},
  },
  registerPanel: (c) => (registered.panel = c),
  registerGridFilter() {},
  registerGridMenuItem() {},
  registerCatalogHooks() {},
  registerSettings: (c) => (registered.settings = c),
  registerKeybinding() {},
  i18n,
};
const registered = {};

const mod = await import("./index.js");
mod.activate(api);
const kw = stores.find((s) => "editingKey" in s.getState());
assert.ok(kw, "keyword store created");
const render = () => elements(expand(react.createElement(registered.panel.component, {})));

// Empty tree: a short empty state, with the entry guidance in a tooltip.
{
  const all = render();
  const text = all.map((el) => textOf(el)).join("\n");
  assert.ok(text.includes("No keywords yet"), "empty state shown");
  assert.ok(!text.includes("Type above"), "no help paragraph in the panel");
  const entry = all.find((el) => el.type === "ui.TextInput" && /^Add keywords/.test(el.props.placeholder));
  assert.ok(entry, "entry field rendered");
  assert.match(entry.props.title ?? "", /Nature > Birds > Eagle/, "entry field carries the hierarchy tooltip");
  assert.ok(Array.isArray(entry.props.suggestions), "the entry field lists suggestions through the kit");
  assert.equal(typeof entry.props.onAccept, "function", "taking a suggestion goes through onAccept");
  assert.deepEqual(
    all.filter((el) => el.props.style?.position === "absolute").map((el) => el.type),
    [],
    "no hand-rolled suggestion popover",
  );
}

// Taking a suggestion applies it unless the preference says only to fill it in.
{
  const field = registered.settings.fields.find((f) => f.key === "applyTakenSuggestion");
  assert.ok(field, "the suggestion preference is registered");
  assert.equal(field.type, "boolean");
  assert.equal(field.default, true, "applying a taken suggestion stays the default");
}

// A tree with recent keywords, an unfiled keyword on a photo and the details
// editor open.
{
  kw.setState({
    roots: [
      {
        name: "Animals",
        synonyms: [],
        includeOnExport: true,
        exportParents: true,
        exportSynonyms: true,
        children: [],
      },
    ],
    recent: ["Animals", "Eag"],
    editingKey: "animals",
    revision: 1,
  });
  photos.push({ id: "p1", filename: "a.jpg", relPath: "a.jpg", keywords: ["trip"] });
  const all = render();

  const chip = all.find((el) => el.props.title === 'Apply "Animals"');
  assert.ok(!all.some((el) => el.props.title === 'Apply "Eag"'), "no chip for a keyword no longer in the tree");
  assert.equal(chip?.type, "ui.Button", "recent keyword chips are kit buttons");
  assert.equal(chip.props.style, undefined, "recent chips carry no inline chrome");

  const unfiled = all.find((el) => el.type === "ui.Section");
  assert.ok(unfiled, "unfiled keywords sit in a kit section");
  assert.equal(textOf(unfiled.props.title), "Unfiled");

  const synonyms = all.find((el) => el.type === "ui.Field" && el.props.label === "Synonyms");
  assert.ok(synonyms, "synonyms field rendered");
  assert.equal(synonyms.props.hint, undefined, "no hint line under the synonyms field");
  const synInput = elements(synonyms.props.children).find((el) => el.type === "ui.TextInput");
  assert.match(synInput?.props.title ?? "", /Comma-separated/, "synonyms input carries the tooltip");
  assert.equal(synInput.props.placeholder, undefined, "no example text inside the synonyms field");
  assert.ok(all.some((el) => el.type === "ui.Card"), "details editor sits in a kit card");

  const menuButtons = all.filter((el) => el.props.title === "Keyword menu");
  assert.ok(menuButtons.length > 0 && menuButtons.every((el) => el.type === "ui.Button"), "row menu is a kit button");
  const checks = all.filter((el) => el.type === "ui.Checkbox");
  assert.ok(checks.length >= 2, "tree and unfiled rows use the kit checkbox");
  assert.ok(checks.every((el) => [true, false, "mixed"].includes(el.props.checked)), "checkbox states are kit states");
  assert.ok(checks.every((el) => typeof el.props.ariaLabel === "string"), "each checkbox is named");
  assert.equal(all.filter((el) => el.props.role === "checkbox").length, 0, "no hand-drawn checkbox");

  const parent = all.find((el) => el.type === "ui.Select" && el.props.ariaLabel === "Parent keyword");
  parent.props.onChange("animals");
  assert.deepEqual(
    notices,
    [{ message: "Can't move a keyword into its own branch", tone: "warning" }],
    "a refused move is a warning notice",
  );

  // With no photo selected, applying a keyword warns, so a notice shows
  // whether taking a suggestion went on to apply it.
  const entry = all.find((el) => el.type === "ui.TextInput" && typeof el.props.onAccept === "function");
  notices.length = 0;
  settingsMap.set("applyTakenSuggestion", false);
  entry.props.onAccept("Animals");
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(notices, [], "with the preference off, taking a suggestion only fills it in");
  settingsMap.set("applyTakenSuggestion", true);
  entry.props.onAccept("Animals");
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(
    notices,
    [{ message: "No photo selected", tone: "warning" }],
    "with the preference on, taking a suggestion applies it",
  );
  settingsMap.delete("applyTakenSuggestion");

  const countButtons = all.filter((el) => /click to filter/.test(el.props.title ?? ""));
  assert.ok(countButtons.length > 0 && countButtons.every((el) => el.type === "ui.Button"), "row count is a kit button");

  // The dock panel body sets no font size, so bare text keeps its own; only
  // kit components must leave type to the kit.
  const kitTyped = all.filter(
    (el) => typeof el.type === "string" && el.type.startsWith("ui.") && el.props.style?.fontSize !== undefined,
  );
  assert.deepEqual(
    kitTyped.map((el) => el.type),
    [],
    "kit components take their type from the kit",
  );
  const sized = all.filter((el) => typeof el.props.style?.fontSize === "number");
  assert.deepEqual(
    sized.map((el) => `${el.type}: ${textOf(el)}`),
    [],
    "no fixed pixel font sizes, so text follows core's sizes and Larger text",
  );
  const families = all.filter((el) => el.props.style?.fontFamily !== undefined);
  assert.deepEqual(
    families.map((el) => textOf(el)),
    [],
    "no inline font families in the panel",
  );
}

// In French the panel's own words are French; keyword names stay as they are.
{
  messages = JSON.parse(readFileSync(new URL("./locales/fr.json", import.meta.url), "utf8"));
  const all = render();
  const buttons = all.filter((el) => el.type === "ui.Button").map((el) => textOf(el));
  assert.ok(buttons.includes(messages.Export) && !buttons.includes("Export"), "the footer's buttons are in French");
  const entry = all.find((el) => el.type === "ui.TextInput" && el.props.title === messages["Comma-separate keywords; type Nature > Birds > Eagle to create a hierarchy"]);
  assert.ok(entry, "the entry field's tooltip is in French");
  const counts = all.filter((el) => el.type === "ui.Button" && /cliquez pour filtrer/.test(el.props.title ?? ""));
  assert.ok(counts.length > 0, "the row counts' tooltips are in French");
  messages = {};
}

mod.deactivate();

console.log("OK — all Hierarchical Keywording render assertions passed");

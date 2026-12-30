const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");

const ROOT = path.join(__dirname, "..");
const LOCALES_DIR = path.join(ROOT, "gui", "locales");
const HOUR = 3600000;

const catalogs = {};
for (const file of fs.readdirSync(LOCALES_DIR).sort()) {
  if (!file.endsWith(".json")) continue;
  catalogs[file.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, file), "utf8"));
}
const LOCALE_TAGS = {
  en: "en-US", es: "es-ES", fr: "fr-FR", de: "de-DE", it: "it-IT",
  nl: "nl-NL", ja: "ja-JP", zh: "zh-CN", zht: "zh-TW",
};

function createSignal() {
  const listeners = [];
  let version = 0;
  return {
    Connect(callback) {
      listeners.push(callback);
      return { disconnect() {} };
    },
    Once() {},
    Wait() {},
    Fire(...args) {
      version++;
      for (const listener of [...listeners]) listener(...args);
    },
    Version() {
      return version;
    },
  };
}

function makeUi() {
  const node = (type, props, children) => ({ type, props: props || {}, children: children || [] });
  return {
    text: (text, props) => node("text", props, [text]),
    row: (props, children) => node("row", props, children || []),
    col: (props, children) => node("col", props, children || []),
    box: (props, children) => node("box", props, children || []),
    button: (props) => node("button", props, []),
    switch: (props) => node("switch", props, []),
    segmented: (props) => node("segmented", props, []),
    collapsible: (props, children) => node("collapsible", props, [props.title, props.badge, ...children]),
    canvas: (props) => node("canvas", props, []),
    progressCircle: (props) => node("progressCircle", props, []),
    icon: (name, props) => node("icon", { name, ...(props || {}) }, []),
    dialogHeader: (props) => node("dialogHeader", props, [props.title, props.description]),
    settingsRow: (props, control) => node("settingsRow", props, [control].filter(Boolean)),
    settingsList: (props, rows) => node("settingsList", props, rows || []),
  };
}

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "@opencode/plugin") {
    return { defineWindow: (setup) => ({ setup }) };
  }
  if (request === "@opencode/ui") return makeUi();
  return originalLoad.call(this, request, parent, isMain);
};
const plugin = require(path.join(ROOT, "gui", "init.js"));
Module._load = originalLoad;

function makeStore(initial) {
  const changed = createSignal();
  let value = initial;
  let version = 0;
  return {
    Get: () => value,
    Set: (next) => {
      value = next;
      version++;
      changed.Fire(next);
    },
    Version: () => version,
    Changed: changed,
  };
}

function createI18n(initial = "en") {
  let locale = initial;
  const changed = createSignal();
  const info = (id) => ({
    id,
    tag: LOCALE_TAGS[id] || "en-US",
    name: id,
    direction: "ltr",
  });
  const lookup = (key, args) => {
    const cat = catalogs[locale] || catalogs.en;
    const en = catalogs.en;
    let name = key;
    if (args && typeof args.count === "number") {
      const plural = args.count === 1 ? "one" : "other";
      if (Object.prototype.hasOwnProperty.call(cat, `${key}.${plural}`)) name = `${key}.${plural}`;
      else if (Object.prototype.hasOwnProperty.call(cat, `${key}.other`)) name = `${key}.other`;
      else if (Object.prototype.hasOwnProperty.call(cat, key)) name = key;
      else if (Object.prototype.hasOwnProperty.call(en, `${key}.${plural}`)) name = `${key}.${plural}`;
      else if (Object.prototype.hasOwnProperty.call(en, `${key}.other`)) name = `${key}.other`;
    }
    const message = Object.prototype.hasOwnProperty.call(cat, name)
      ? cat[name]
      : Object.prototype.hasOwnProperty.call(en, name) ? en[name] : key;
    return String(message).replace(/\{\{(\w+)\}\}/g, (_, arg) =>
      args && args[arg] != null ? String(args[arg]) : "",
    );
  };
  return {
    T: lookup,
    Has: (key) => Object.prototype.hasOwnProperty.call(catalogs[locale] || catalogs.en, key),
    Locale: () => info(locale),
    Direction: () => "ltr",
    Number: (value, format = {}) => {
      const digits = format && Number.isInteger(format.maxFraction) ? format.maxFraction : 0;
      return new Intl.NumberFormat(LOCALE_TAGS[locale] || "en-US", {
        maximumFractionDigits: digits,
        minimumFractionDigits: 0,
      }).format(value);
    },
    Date: (ms, style) => {
      const d = new Date(ms);
      if (style === "monthDay") {
        return new Intl.DateTimeFormat(LOCALE_TAGS[locale] || "en-US", { month: "short", day: "numeric" }).format(d);
      }
      return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    },
    RelativeTime: () => "",
    RelativeDay: () => null,
    List: (items) => items.join(", "),
    Changed: changed,
    setLocale(next) {
      locale = next;
      changed.Fire(info(locale));
    },
  };
}

function createView() {
  const cache = new Map();
  const renders = new Map();
  return {
    renders,
    Memo(key, version, render) {
      const prev = cache.get(key);
      if (prev && prev.version === version) return prev.node;
      const node = render();
      cache.set(key, { version, node });
      renders.set(key, (renders.get(key) || 0) + 1);
      return node;
    },
    Handler: (handler) => handler,
  };
}

function createHarness(shared = {}) {
  const stores = shared.stores || (shared.stores = new Map());
  const memories = shared.memories || (shared.memories = new Map());
  const sessions = shared.sessions || (shared.sessions = { list: [], changed: createSignal() });
  const subs = [];
  const opened = [];
  const toggled = [];
  const popoverCalls = [];
  const signals = [];
  const slots = [];
  const pills = [];
  const popovers = [];
  const dialogs = [];
  const panels = [];
  const commands = [];
  const settingsPages = [];
  const menuItems = [];
  const withdrawing = [];
  const disposing = createSignal();
  const i18n = shared.i18n || createI18n();
  const view = createView();
  let activeServer = "local";
  const serversChanged = createSignal();
  let dialogAnswer = true;
  const dialogCalls = [];

  function store(map, key, fallback) {
    if (!map.has(key)) map.set(key, makeStore(fallback));
    return map.get(key);
  }

  function contribution(list, item) {
    list.push(item);
    return {
      Withdraw() {
        withdrawing.push(item.id);
        const index = list.indexOf(item);
        if (index >= 0) list.splice(index, 1);
      },
    };
  }

  const ctx = {
    GetService(name) {
      if (name === "Server") {
        return {
          OnEvent(prefix, options) {
            if (shared.rejectWildcard && options && options.server === "*") {
              throw new Error("wildcard event subscription is not allowed for remote plugins");
            }
            const signal = createSignal();
            const connect = signal.Connect;
            signal.Connect = (callback) => {
              subs.push({ prefix, options, callback });
              return connect.call(signal, callback);
            };
            return signal;
          },
          EncodeUri: (text) => encodeURIComponent(text),
          IsLive: () => true,
          Resource: shared.resource,
        };
      }
      if (name === "Servers") {
        return { Current: () => activeServer, Changed: serversChanged };
      }
      if (name === "Composer") return { Model: () => shared.model, PickerChanged: shared.picker, Directory: () => "/demo project" };
      if (name === "Sessions") {
        return {
          List: (options) => {
            if (shared.rejectWildcard && options && options.server === "*") return [];
            return sessions.list;
          },
          Get: (id, server) => {
            if (typeof server !== "string" || !server) return null;
            return sessions.list.find((session) => session.id === id && (session.serverId || "local") === server) || null;
          },
          Changed: sessions.changed,
        };
      }
      if (name === "Models") {
        return {
          Get: () => typeof shared.modelInfo === "function" ? shared.modelInfo() : (shared.modelInfo || null),
        };
      }
      if (name === "I18n") return i18n;
      if (name === "Store") {
        return {
          Value: (key, fallback) => store(stores, key, fallback),
          Memory: (key, fallback) => store(memories, key, fallback),
        };
      }
      if (name === "Http") throw Error("GUI does not declare network access");
      if (name === "Layout") {
        return {
          OpenPanel: (id) => opened.push(id),
          TogglePanel: (id) => toggled.push(id),
          Narrow: () => false,
        };
      }
      if (name === "Dialog") {
        return {
          Open: (id, data) => dialogCalls.push({ id, data }),
          ConfirmAsync: async (options) => {
            dialogCalls.push(options);
            return dialogAnswer;
          },
        };
      }
      if (name === "Popover") {
        return {
          Toggle: (spec) => popoverCalls.push({ action: "toggle", ...spec }),
          Open: (spec) => popoverCalls.push({ action: "open", ...spec }),
          Close: () => popoverCalls.push({ action: "close" }),
          IsOpen: () => false,
        };
      }
      throw new Error(`unexpected service: ${name}`);
    },
    CreateSignal() {
      const signal = createSignal();
      signals.push(signal);
      return signal;
    },
    AddSlot: (spec) => contribution(slots, spec),
    AddComposerPill: (spec) => contribution(pills, spec),
    AddPopover: (spec) => contribution(popovers, spec),
    AddDialog: (spec) => contribution(dialogs, spec),
    AddPanel: (spec) => contribution(panels, spec),
    AddCommand: (spec) => contribution(commands, spec),
    AddSettingsPage: (spec) => contribution(settingsPages, spec),
    AddMenuItem: (spec) => contribution(menuItems, spec),
    Disposing: disposing,
  };

  const cleanup = plugin.setup(ctx);

  function emit(type, data, meta = {}) {
    const event = {
      type,
      data,
      serverId: meta.serverId || "local",
    };
    for (const sub of subs) {
      if (!type.startsWith(sub.prefix)) continue;
      sub.callback(event);
    }
  }

  return {
    stores,
    memories,
    subs,
    slots,
    pills,
    popovers,
    popoverCalls,
    dialogs,
    panels,
    commands,
    settingsPages,
    menuItems,
    opened,
    toggled,
    signals,
    dialogCalls,
    view,
    i18n,
    sessions,
    setActiveServer(server) {
      activeServer = server;
      serversChanged.Fire();
    },
    addSession(session) {
      sessions.list.push(session);
      sessions.changed.Fire();
    },
    setDialogAnswer(answer) {
      dialogAnswer = answer;
    },
    withdrawing,
    emit,
    dispose() {
      disposing.Fire();
      if (typeof cleanup === "function") cleanup();
      subs.length = 0;
    },
  };
}

function withInline(h) {
  const settings = h.stores.get("settings");
  settings.Set({ ...settings.Get(), inline: true, pill: false });
  return h;
}

function classic(h) {
  const settings = h.stores.get("settings");
  settings.Set({ ...settings.Get(), inline: true, pill: true });
  return h;
}

function collectText(node, out = []) {
  if (node == null) return out;
  if (Array.isArray(node)) {
    for (const item of node) collectText(item, out);
    return out;
  }
  if (typeof node === "string" || typeof node === "number") {
    out.push(String(node));
    return out;
  }
  for (const child of node.children || []) collectText(child, out);
  return out;
}

function findNodes(node, predicate, out = []) {
  if (node == null) return out;
  if (Array.isArray(node)) {
    for (const item of node) findNodes(item, predicate, out);
    return out;
  }
  if (typeof node !== "object") return out;
  if (predicate(node)) out.push(node);
  for (const child of node.children || []) findNodes(child, predicate, out);
  return out;
}

const norm = (text) =>
  String(text)
    .replace(/\u200b/g, "")
    .replace(/[\u00a0\u2000-\u200a]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function menuText(h, pillIndex, sessionId) {
  const pill = h.pills[pillIndex];
  return collectText(pill.renderMenu(h.view, { sessionId })).join("\n");
}

function menuTree(h, pillIndex, sessionId) {
  return h.pills[pillIndex].renderMenu(h.view, { sessionId });
}

function toolbarSlot(h) {
  return h.slots.find((entry) => entry.at === "composer.toolbar");
}

function capsuleTree(h, sessionId, props = {}) {
  const slot = h.slots.find((entry) => entry.at === "composer.before");
  return slot ? slot.render(h.view, { sessionId, ...props }) : null;
}

function capsuleNode(h, sessionId, props = {}) {
  const tree = capsuleTree(h, sessionId, props);
  return tree ? findNodes(tree, (node) => node.props && node.props.key === "tps-pill-capsule")[0] || null : null;
}

function pillTexts(node) {
  return node ? collectText(node).filter((part) => part !== " · ") : [];
}

function pillPopover(h) {
  return h.popovers.find((entry) => entry.id === "pill-details");
}

function pillPopoverTree(h, sessionId) {
  return pillPopover(h).render(h.view, { data: { sessionId } });
}

function pillPopoverText(h, sessionId) {
  return collectText(pillPopoverTree(h, sessionId)).join("\n");
}

function subagentPopoverTree(h, sessionId) {
  const popover = h.popovers.find((entry) => entry.id === "subagent-details");
  return popover.render(h.view, { data: { sessionId } });
}

function subagentPopoverText(h, sessionId) {
  return collectText(subagentPopoverTree(h, sessionId)).join("\n");
}

function subagentCapsuleNode(h, sessionId) {
  const tree = capsuleTree(h, sessionId);
  return tree ? findNodes(tree, (node) => node.props?.key === "tps-subagent-capsule")[0] || null : null;
}

const makeT0 = () => new Date(2026, 11, 30, 10, 5, 0).getTime();
const hourLabel = (ms) => `${String(new Date(ms).getHours()).padStart(2, "0")}:00`;

function startStep(h, opts = {}) {
  const now = Date.now();
  h.emit("session.step.started", {
    sessionID: opts.sessionID || "ses_1",
    assistantMessageID: opts.msg || "msg_1",
    model: opts.model || { providerID: "openai", id: "gpt-6.3-astra" },
    started: opts.started ?? now,
  }, { serverId: opts.serverId });
}

function firstToken(h, opts = {}) {
  const ts = opts.ts ?? Date.now();
  h.emit("session.step.first-token", {
    sessionID: opts.sessionID || "ses_1",
    assistantMessageID: opts.msg || "msg_1",
    eventCreated: opts.eventCreated === undefined ? ts : opts.eventCreated,
  }, { serverId: opts.serverId });
}

function streamed(h, opts = {}) {
  const ts = opts.ts ?? Date.now();
  h.emit("session.step.streamed", {
    sessionID: opts.sessionID || "ses_1",
    assistantMessageID: opts.msg || "msg_1",
    eventCreated: opts.eventCreated === undefined ? ts : opts.eventCreated,
  }, { serverId: opts.serverId });
}

function ended(h, tokens, opts = {}) {
  h.emit("session.step.ended", {
    sessionID: opts.sessionID || "ses_1",
    assistantMessageID: opts.msg || "msg_1",
    tokens,
  }, { serverId: opts.serverId });
}

test("metadata, manifest and locale catalogs are consistent", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const toml = fs.readFileSync(path.join(ROOT, "gui", "plugin.toml"), "utf8");
  assert.equal(pkg.exports["."], "./server/index.mjs");
  assert.ok(pkg.files.includes("server"));
  assert.doesNotMatch(toml, /^capabilities\s*=/m);
  assert.equal(pkg.exports["./gui-experimental"], "./gui/plugin.toml");
  assert.match(toml, /^id = "tps-history"$/m);
  assert.match(toml, new RegExp(`^version = "${pkg.version.replace(/\./g, "\\.")}"$`, "m"));
  assert.match(toml, /^contract = "1\.22"$/m);
  assert.match(toml, /name = "samples"/);
  assert.match(toml, /name = "settings"/);
  assert.match(toml, /name = "compactions"/);

  const en = catalogs.en;
  const used = [...fs.readFileSync(path.join(ROOT, "gui", "init.js"), "utf8")
    .matchAll(/I18n\.T\("([^"]+)"/g)].map((m) => m[1]);
  for (const key of new Set(used)) {
    assert.ok(Object.prototype.hasOwnProperty.call(en, key) || Object.prototype.hasOwnProperty.call(en, `${key}.other`), `missing en key: ${key}`);
  }
  const noOne = new Set(["ja", "zh", "zht"]);
  for (const [id, cat] of Object.entries(catalogs)) {
    if (id === "en") continue;
    for (const key of Object.keys(en)) {
      if (noOne.has(id) && key.endsWith(".one")) continue;
      assert.ok(Object.prototype.hasOwnProperty.call(cat, key), `${id} missing ${key}`);
      const placeholders = (s) => [...String(s).matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort().join(",");
      assert.equal(placeholders(cat[key]), placeholders(en[key]), `${id}.${key} placeholders differ`);
    }
    for (const key of Object.keys(cat)) {
      assert.ok(Object.prototype.hasOwnProperty.call(en, key), `${id} has unknown key ${key}`);
    }
  }
});

test("registers slot, pill, panel, command, settings page and keyboard shortcut", () => {
  const h = createHarness();
  assert.equal(h.slots.length, 3);
  assert.deepEqual(h.slots.map((slot) => slot.at), ["session.message.footer", "composer.toolbar", "composer.before"]);
  assert.equal(h.pills.length, 1);
  assert.deepEqual(h.pills.map((pill) => pill.id), ["subagents"]);
  assert.ok(h.pills.every((pill) => typeof pill.renderMenu === "function"));
  assert.equal(h.popovers.length, 2);
  assert.deepEqual(h.popovers.map((popover) => popover.id), ["pill-details", "subagent-details"]);
  assert.equal(h.panels.length, 1);
  assert.equal(h.panels[0].id, "main");
  assert.equal(h.panels[0].title, "Token stats");
  assert.equal(h.panels[0].launcher, false);
  assert.deepEqual(h.panels[0].mobile, { title: "Token stats", order: 60, kind: "menu", icon: "clock" });
  assert.equal(h.menuItems.length, 1);
  assert.equal(h.menuItems[0].menu, "session.panel");
  assert.equal(h.menuItems[0].id, "panel-launcher");
  assert.equal(h.menuItems[0].title, "Token stats");
  assert.equal(h.menuItems[0].keybind, "tps-history.toggle");
  assert.deepEqual(h.menuItems[0].run(), undefined);
  assert.deepEqual(h.opened, ["main"]);
  assert.equal(h.commands.length, 1);
  const command = h.commands[0];
  assert.equal(command.id, "toggle");
  assert.equal(command.bind, "mod+alt+s");
  assert.equal(command.section, "session");
  assert.equal(command.requiresSession, true);
  assert.deepEqual(command.slash, { name: "speed" });
  assert.equal(typeof command.run, "function");
  command.run();
  assert.deepEqual(h.toggled, ["main"]);
  assert.equal(h.settingsPages.length, 1);
  assert.equal(h.settingsPages[0].id, "settings");
  assert.equal(h.settingsPages[0].entries.length, 8);
  assert.ok(h.subs.every((sub) => sub.options && sub.options.server === "*"));
  h.dispose();
});

test("re-registers localized titles and formats numbers per locale", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = classic(createHarness());
  h.i18n.setLocale("es");
  assert.equal(h.panels[0].title, "Estadísticas");
  assert.equal(h.commands[0].title, "Mostrar u ocultar el panel Estadísticas");
  assert.equal(h.settingsPages[0].title, "TPS Stats");

  startStep(h);
  t.mock.timers.tick(1000);
  firstToken(h);
  t.mock.timers.tick(500);
  h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: "msg_1", delta: "123456789" });
  const inline = h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "msg_1", completed: false });
  assert.deepEqual(collectText(inline), ["~4,5 tok/s"]);
  assert.match(inline.props.help, /Estimado/);

  h.i18n.setLocale("ja");
  assert.equal(h.panels[0].title, "統計");
  const jp = h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "msg_1", completed: false });
  assert.deepEqual(collectText(jp), ["~4.5 tok/s"]);
  h.dispose();
});

test("shows a live estimate, throttles redraws, expires when stale and falls back", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = classic(createHarness());
  const slot = h.slots[0];
  const sessions = { sessionId: "ses_1", messageId: "msg_1" };

  assert.equal(capsuleNode(h, "ses_other"), null);
  assert.equal(slot.render(h.view, { ...sessions, completed: false }), null);

  startStep(h);
  t.mock.timers.tick(1000);
  firstToken(h);
  t.mock.timers.tick(500);
  h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: "msg_1", delta: "12345678" });

  const inline = slot.render(h.view, { ...sessions, completed: false });
  assert.deepEqual(collectText(inline), ["~4 tok/s"]);
  assert.equal(inline.props.mono, true);
  assert.equal(slot.render(h.view, { ...sessions, completed: true }), null);

  // Unchanged memo versions reuse the cached tree.
  const before = h.view.renders.get("tps-history-inline");
  slot.render(h.view, { ...sessions, completed: false });
  assert.equal(h.view.renders.get("tps-history-inline"), before);

  t.mock.timers.tick(100);
  h.emit("session.reasoning.delta", { sessionID: "ses_1", assistantMessageID: "msg_1", delta: "6789" });
  const inline2 = slot.render(h.view, { ...sessions, completed: false });
  assert.deepEqual(collectText(inline2), ["~5 tok/s"]);
  assert.ok(h.view.renders.get("tps-history-inline") > before);

  // Two sessions streaming in the same tick coalesce into one active redraw.
  const signal = h.signals[0];
  const versionBefore = signal.Version();
  h.emit("session.step.started", {
    sessionID: "ses_2", assistantMessageID: "msg_2", model: { providerID: "openai", id: "gpt-6.3-astra" }, started: Date.now(),
  });
  t.mock.timers.tick(400);
  firstToken(h, { sessionID: "ses_2", msg: "msg_2" });
  const baseVersion = signal.Version();
  t.mock.timers.tick(200);
  h.emit("session.text.delta", { sessionID: "ses_2", assistantMessageID: "msg_2", delta: "12345678" });
  const afterA = signal.Version();
  h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: "msg_1", delta: "abcdefgh" });
  assert.ok(afterA > baseVersion, "first delta fires immediately");
  assert.equal(signal.Version(), afterA, "second delta in the same tick is coalesced");
  t.mock.timers.tick(100);
  assert.ok(signal.Version() > afterA, "coalesced redraw runs on the trailing timer");

  const liveNode = capsuleNode(h, "ses_1");
  const liveParts = pillTexts(liveNode);
  assert.equal(liveParts.length, 1);
  assert.match(norm(liveParts[0]), /^~\d+\.\d tok\/s$/);
  assert.ok(!liveParts[0].includes("\u200b"));
  assert.match(liveNode.props.label, /^Live estimate: /);
  const liveMenu = pillPopoverText(h, "ses_1");
  assert.match(liveMenu, /openai\/gpt-6\.3-astra/);
  const openRow = findNodes(pillPopoverTree(h, "ses_1"), (node) => node.type === "row" && node.props.label === "Open stats")[0];
  assert.ok(openRow);
  openRow.props.onPress();
  assert.deepEqual(h.opened, ["main"]);

  // Stale after LIVE_STALE_MS without deltas: the estimate disappears and no history exists.
  t.mock.timers.tick(5000);
  assert.equal(slot.render(h.view, { ...sessions, completed: false }), null);
  assert.equal(capsuleNode(h, "ses_1"), null);
  h.dispose();
});

test("uses a rolling two-second window so slowdowns show up immediately", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = withInline(createHarness());
  startStep(h, { started: T0 });
  t.mock.timers.tick(1000);
  firstToken(h, { ts: T0 + 1000 });
  // 40 chars every 100 ms = 10 tokens / 0.1 s = 100 tok/s for 3 seconds.
  for (let i = 0; i < 30; i++) {
    t.mock.timers.tick(100);
    h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: "msg_1", delta: "x".repeat(40) });
  }
  let inline = h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "msg_1", completed: false });
  assert.deepEqual(collectText(inline), ["~100 tok/s"]);

  // 4 chars every 100 ms = 10 tok/s for 3 seconds: the old running average would still read ~87.
  for (let i = 0; i < 30; i++) {
    t.mock.timers.tick(100);
    h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: "msg_1", delta: "x".repeat(4) });
  }
  inline = h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "msg_1", completed: false });
  assert.deepEqual(collectText(inline), ["~10 tok/s"]);
  h.dispose();
});

test("records exact weighted samples and uses hidden-reasoning / burst rules", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = classic(createHarness());
  const slot = h.slots[0];
  const panel = h.panels[0];
  const samples = h.stores.get("samples");

  // Normal step: reasoning is visible, so the decode window applies.
  startStep(h, { started: T0, msg: "msg_1" });
  t.mock.timers.tick(1000);
  firstToken(h, { ts: T0 + 1000, msg: "msg_1" });
  t.mock.timers.tick(500);
  h.emit("session.reasoning.delta", { sessionID: "ses_1", assistantMessageID: "msg_1", delta: "r".repeat(60) });
  t.mock.timers.tick(100);
  h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: "msg_1", delta: "hello" });
  t.mock.timers.tick(400);
  streamed(h, { ts: T0 + 2000, msg: "msg_1" });
  assert.equal(slot.render(h.view, { sessionId: "ses_1", messageId: "msg_1", completed: false }), null);
  ended(h, { output: 100, reasoning: 20 }, { msg: "msg_1" });

  assert.equal(samples.Get().length, 1);
  const first = samples.Get()[0];
  assert.equal(first.tokens, 120);
  assert.equal(first.ms, 1000);
  assert.equal(first.tps, 120);
  assert.equal(first.model, "openai/gpt-6.3-astra");
  assert.equal(first.t, T0 + 2000);
  assert.equal(first.id, "local:msg_1");

  // Hidden reasoning: reasoning tokens with almost no visible reasoning text charge the request window.
  startStep(h, { started: T0 + 3000, msg: "msg_2" });
  t.mock.timers.tick(100);
  firstToken(h, { ts: T0 + 3100, msg: "msg_2" });
  t.mock.timers.tick(2900);
  streamed(h, { ts: T0 + 6000, msg: "msg_2" });
  ended(h, { output: 100, reasoning: 2000 }, { msg: "msg_2" });
  const second = samples.Get()[1];
  assert.equal(second.ms, 3000);
  assert.equal(second.tps, 700);
  assert.equal(second.tokens, 2100);

  // Burst: 500 tokens in a 100 ms decode window falls back to the request window.
  startStep(h, { started: T0 + 7000, msg: "msg_3" });
  t.mock.timers.tick(100);
  firstToken(h, { ts: T0 + 7100, msg: "msg_3" });
  t.mock.timers.tick(100);
  streamed(h, { ts: T0 + 7200, msg: "msg_3" });
  ended(h, { output: 500, reasoning: 0 }, { msg: "msg_3" });
  const third = samples.Get()[2];
  assert.equal(third.ms, 200);
  assert.equal(third.tps, 2500);

  // Weighted averages: a 60 s step at 50 tok/s plus a 20 ms burst must average ~50.6, not ~1025.
  const now = Date.now();
  samples.Set([
    { t: now - 30 * 60000, tps: 50, model: "openai/gpt-6.3-astra", tokens: 3000, ms: 60000, id: "local:a" },
    { t: now - 10 * 60000, tps: 2000, model: "openai/gpt-6.3-astra", tokens: 40, ms: 20, id: "local:b" },
    { t: now - 2 * HOUR, tps: 100, model: "opencode-go/deepseek", tokens: 100, ms: 1000, id: "local:c" },
  ]);
  assert.deepEqual(pillTexts(capsuleNode(h, "ses_1")).map(norm), ["~50.6 tok/s"]);
  const avgMenu = pillPopoverText(h, "ses_1");
  assert.match(avgMenu, /50\.6 tok\/s/);
  assert.match(avgMenu, /2 steps/);
  assert.match(avgMenu, /100 tok\/s/);
  assert.match(avgMenu, /openai\/gpt-6\.3-astra/);

  const tree = panel.render(h.view, { sessionId: "ses_1", width: 440, placement: "side" });
  const text = collectText(tree).join("\n");
  assert.match(text, /Recorded history/);
  assert.match(text, /Last 2,000 steps/);
  assert.match(text, /50\.6 tok\/s/);
  assert.match(text, /2 steps · 3,040 tok/);
  assert.match(text, /1 step · 100 tok/);
  assert.match(text, /By model/);
  assert.match(text, /deepseek/);
  assert.doesNotMatch(text, /opencode-go\/deepseek/);
  assert.match(text, /Average by interval/);
  assert.match(text, new RegExp(hourLabel(now - 30 * 60000).replace(":", "\\:")));
  assert.doesNotMatch(text, /1025/);
  assert.ok(text.includes("≥ 250 ms"));
  h.dispose();
});

test("drops partial steps without ordered server timestamps", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
  const samples = h.stores.get("samples");

  // No started event.
  firstToken(h, { ts: T0 + 10, msg: "m1" });
  streamed(h, { ts: T0 + 110, msg: "m1" });
  ended(h, { output: 10, reasoning: 0 }, { msg: "m1" });
  assert.deepEqual(samples.Get(), []);

  // No first-token event (only deltas).
  startStep(h, { started: T0 + 1000, msg: "m2" });
  t.mock.timers.tick(500);
  h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: "m2", delta: "12345678" });
  streamed(h, { ts: T0 + 2000, msg: "m2" });
  ended(h, { output: 10, reasoning: 0 }, { msg: "m2" });
  assert.deepEqual(samples.Get(), []);

  // No streamed event.
  startStep(h, { started: T0 + 3000, msg: "m3" });
  t.mock.timers.tick(100);
  firstToken(h, { ts: T0 + 3100, msg: "m3" });
  t.mock.timers.tick(100);
  ended(h, { output: 10, reasoning: 0 }, { msg: "m3" });
  assert.deepEqual(samples.Get(), []);

  // Server timestamps missing (older server/build).
  startStep(h, { started: T0 + 4000, msg: "m4" });
  t.mock.timers.tick(100);
  h.emit("session.step.first-token", { sessionID: "ses_1", assistantMessageID: "m4" });
  h.emit("session.step.streamed", { sessionID: "ses_1", assistantMessageID: "m4" });
  ended(h, { output: 10, reasoning: 0 }, { msg: "m4" });
  assert.deepEqual(samples.Get(), []);

  // Unordered timestamps.
  startStep(h, { started: T0 + 6000, msg: "m5" });
  firstToken(h, { eventCreated: T0 + 6500, msg: "m5" });
  streamed(h, { eventCreated: T0 + 6400, msg: "m5" });
  ended(h, { output: 10, reasoning: 0 }, { msg: "m5" });
  assert.deepEqual(samples.Get(), []);
  h.dispose();
});

test("two windows sharing a store record a step once", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const shared = {};
  const a = createHarness(shared);
  const b = classic(createHarness(shared));
  assert.equal(a.stores, b.stores);
  assert.equal(a.memories, b.memories);
  for (const h of [a, b]) {
    startStep(h, { started: T0, msg: "msg_shared" });
    t.mock.timers.tick(100);
    firstToken(h, { ts: T0 + 100, msg: "msg_shared" });
    t.mock.timers.tick(400);
    streamed(h, { ts: T0 + 500, msg: "msg_shared" });
    ended(h, { output: 50, reasoning: 0 }, { msg: "msg_shared" });
  }
  const samples = a.stores.get("samples");
  assert.equal(samples.Get().length, 1);
  assert.equal(b.stores.get("samples").Get().length, 1);
  assert.equal(b.stores.get("averages").Get()[0].tokens, 50);
  assert.deepEqual(pillTexts(capsuleNode(b, "ses_1")).map(norm), ["~125.0 tok/s"]);
  const sharedMenu = pillPopoverText(b, "ses_1");
  assert.match(sharedMenu, /125 tok\/s/);
  assert.match(sharedMenu, /1 step/);
  assert.doesNotMatch(sharedMenu, /2 steps/);
  a.dispose();
  b.dispose();
});

test("sanitizes stored data, drops corrupt samples and bounds aggregates", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
  const panel = h.panels[0];
  const samples = h.stores.get("samples");
  samples.Set([
    null,
    "x",
    { t: T0 - 1000, tokens: 10, ms: 100, tps: 100, model: "x", extra: "drop" },
    { t: T0 + 10 * 60000, tokens: 10, ms: 100, model: "x" }, // future
    { t: 123, tokens: 10, ms: 100, model: "x" }, // before 2000
    { t: T0 - 1000, tokens: 10.5, ms: 100, model: "x" },
    { t: T0 - 1000, tokens: 1e308, ms: 100, model: "x" },
    { t: T0 - 1000, tokens: 10, ms: 0, model: "x" },
    { t: T0 - 1000, tokens: 10, ms: 100, model: 5 },
    { t: T0 - 1000, tokens: 10, ms: 100, model: "x", id: 7 },
    { t: T0 - 1000, tokens: 10, ms: 100, tps: 999, model: "openai/gpt-6.3-astra" }, // tps is derived
    { t: T0 - 2000, tokens: 10, ms: 100, tps: 100, model: "openai/gpt-6.3-astra", id: "dup" },
    { t: T0 - 1500, tokens: 30, ms: 100, tps: 300, model: "openai/gpt-6.3-astra", id: "dup" },
  ]);
  const tree = panel.render(h.view, { sessionId: "ses_1", width: 440, placement: "side" });
  const text = collectText(tree).join("\n");
  assert.match(text, /2 steps/);
  assert.match(text, /200 tok\/s/);

  samples.Set({ not: "an array" });
  const empty = panel.render(h.view, { sessionId: "ses_1", width: 440, placement: "side" });
  assert.match(collectText(empty).join("\n"), /No samples yet/);
  h.dispose();
});

test("caps history at 2,000 entries, trimming the oldest", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
  let clock = T0;
  for (let i = 0; i < 2005; i++) {
    t.mock.timers.tick(10);
    clock += 10;
    startStep(h, { started: clock, msg: `msg_${i}` });
    t.mock.timers.tick(10);
    clock += 10;
    firstToken(h, { eventCreated: clock, ts: clock, msg: `msg_${i}` });
    t.mock.timers.tick(100);
    clock += 100;
    streamed(h, { eventCreated: clock, ts: clock, msg: `msg_${i}` });
    ended(h, { output: 10 + (i % 100), reasoning: 0 }, { msg: `msg_${i}` });
  }
  const samples = h.stores.get("samples").Get();
  assert.equal(samples.length, 2000);
  assert.equal(samples[0].id, "local:msg_5");
  assert.equal(samples[0].tokens, 15);
  assert.equal(samples[1999].id, "local:msg_2004");
  h.dispose();
});

test("settings page updates display, quota, interval and chart options", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
  const page = h.settingsPages[0];
  const settings = h.stores.get("settings");

  let tree = page.render(h.view, {});
  const entries = page.entries.map((entry) => entry.id);
  const rowIds = findNodes(tree, (node) => node.type === "settingsRow").map((node) => node.props.id);
  assert.deepEqual(rowIds, entries);

  assert.ok(entries.includes("tps-history-interval"));
  assert.ok(entries.includes("tps-history-quota"));
  assert.ok(!entries.includes("tps-history-minimal"));
  const switches = findNodes(tree, (node) => node.type === "switch");
  assert.equal(switches.length, 4);
  assert.deepEqual(switches.map((n) => n.props.checked), [false, false, true, true]);
  switches[0].props.onChange({ checked: true });
  assert.equal(settings.Get().inline, true);
  switches[0].props.onChange({ checked: false });
  assert.equal(settings.Get().inline, false);
  switches[1].props.onChange({ checked: true });
  assert.equal(settings.Get().pill, true);
  switches[1].props.onChange({ checked: false });
  assert.equal(settings.Get().pill, false);
  switches[2].props.onChange({ checked: false });
  assert.equal(settings.Get().subagents, false);
  switches[2].props.onChange({ checked: true });
  assert.equal(settings.Get().subagents, true);
  switches[3].props.onChange({ checked: false });
  assert.equal(settings.Get().quota, false);
  switches[3].props.onChange({ checked: true });
  assert.equal(settings.Get().quota, true);

  const segmented = findNodes(tree, (node) => node.type === "segmented" && node.props.key === "tps-history-interval-segmented")[0];
  assert.equal(segmented.props.value, "3600");
  segmented.props.onChange({ value: "60" });
  assert.equal(settings.Get().interval, 60);
  segmented.props.onChange({ value: "999" });
  assert.equal(settings.Get().interval, 60);
  assert.equal(settings.Get().minimal, undefined);
  const liveSegmented = findNodes(tree, (node) => node.type === "segmented" && node.props.key === "tps-history-live-segmented")[0];
  assert.equal(liveSegmented.props.value, "2");
  liveSegmented.props.onChange({ value: "1" });
  assert.equal(settings.Get().liveSeconds, 1);
  liveSegmented.props.onChange({ value: "9" });
  assert.equal(settings.Get().liveSeconds, 1);
  const chartSegmented = findNodes(tree, (node) => node.type === "segmented" && node.props.key === "tps-history-chart-segmented")[0];
  assert.equal(chartSegmented.props.value, "bars");
  chartSegmented.props.onChange({ value: "line" });
  assert.equal(settings.Get().chartType, "line");
  chartSegmented.props.onChange({ value: "pie" });
  assert.equal(settings.Get().chartType, "line");

  // Inline line hidden while off.
  startStep(h, { started: T0 });
  t.mock.timers.tick(500);
  firstToken(h, { ts: T0 + 500 });
  t.mock.timers.tick(300);
  h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: "msg_1", delta: "12345678" });
  assert.equal(h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "msg_1", completed: false }), null);
  assert.equal(capsuleNode(h, "ses_1"), null);

  t.mock.timers.tick(200);
  streamed(h, { ts: T0 + 1000 });
  ended(h, { output: 100, reasoning: 0 });
  tree = h.panels[0].render(h.view, { sessionId: "ses_1", width: 440, placement: "side" });
  const chart = findNodes(tree, (node) => node.type === "canvas")[0];
  assert.ok(chart);
  assert.ok(chart.props.shapes.some((s) => s.kind === "circle"));
  h.dispose();
});

test("configures display, quota, interval and windows directly from the Speed panel", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
  const settings = h.stores.get("settings");
  const panel = () => h.panels[0].render(h.view, { sessionId: "ses_1", width: 440, placement: "side" });

  let tree = panel();
  const switches = findNodes(tree, (node) => node.type === "switch");
  assert.equal(switches.length, 4);
  assert.deepEqual(switches.map((n) => n.props.checked), [false, false, true, true]);
  switches[0].props.onChange({ checked: true });
  assert.equal(settings.Get().inline, true);
  switches[0].props.onChange({ checked: false });
  assert.equal(settings.Get().inline, false);
  switches[1].props.onChange({ checked: true });
  assert.equal(settings.Get().pill, true);
  switches[1].props.onChange({ checked: false });
  assert.equal(settings.Get().pill, false);
  switches[2].props.onChange({ checked: false });
  assert.equal(settings.Get().subagents, false);
  switches[2].props.onChange({ checked: true });
  assert.equal(settings.Get().subagents, true);
  switches[3].props.onChange({ checked: false });
  assert.equal(settings.Get().quota, false);
  switches[3].props.onChange({ checked: true });
  assert.equal(settings.Get().quota, true);
  const live = findNodes(tree, (node) => node.type === "segmented" && node.props.key === "tps-history-panel-live")[0];
  live.props.onChange({ value: "3" });
  assert.equal(settings.Get().liveSeconds, 3);
  assert.equal(findNodes(tree, (node) => node.type === "segmented" && node.props.key === "tps-history-panel-chart").length, 0);
  const topInterval = findNodes(tree, (node) => node.type === "segmented" && node.props.key === "tps-history-panel-interval")[0];
  assert.equal(topInterval.props.value, "3600");
  assert.equal(findNodes(tree, (node) => node.type === "segmented" && node.props.key === "tps-history-panel-interval-bottom").length, 0);
  topInterval.props.onChange({ value: "60" });
  assert.equal(settings.Get().interval, 60);
  tree = panel();
  assert.equal(findNodes(tree, (node) => node.type === "segmented" && node.props.key === "tps-history-panel-interval")[0].props.value, "60");
  assert.equal(findNodes(tree, (node) => node.type === "segmented" && node.props.key === "tps-history-panel-interval-bottom").length, 0);
  findNodes(tree, (node) => node.type === "segmented" && node.props.key === "tps-history-panel-interval")[0].props.onChange({ value: "86400" });
  assert.equal(settings.Get().interval, 86400);
  findNodes(tree, (node) => node.type === "segmented" && node.props.key === "tps-history-panel-interval")[0].props.onChange({ value: "99" });
  assert.equal(settings.Get().interval, 86400);

  tree = panel();
  const again = findNodes(tree, (node) => node.type === "switch");
  assert.deepEqual(again.map((node) => node.props.checked), [false, false, true, true]);
  assert.equal(findNodes(tree, (node) => node.type === "segmented" && node.props.key === "tps-history-panel-live")[0].props.value, "3");
  assert.equal(findNodes(tree, (node) => node.type === "segmented" && node.props.key === "tps-history-panel-interval")[0].props.value, "86400");
  assert.match(collectText(tree).join("\n"), /Panel settings/);

  // Toggling inline back on from the panel restores the chat line and keeps it reactive.
  again[0].props.onChange({ checked: true });
  startStep(h, { started: T0 });
  t.mock.timers.tick(500);
  firstToken(h, { ts: T0 + 500 });
  t.mock.timers.tick(300);
  h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: "msg_1", delta: "12345678" });
  assert.ok(h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "msg_1", completed: false }));
  h.dispose();
});

test("clear history asks for confirmation before deleting samples", async (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
  const samples = h.stores.get("samples");
  samples.Set([{ t: T0 - 1000, tps: 100, model: "openai/gpt-6.3-astra", tokens: 100, ms: 1000 }]);
  let tree = h.panels[0].render(h.view, { sessionId: "ses_1", width: 440, placement: "side" });
  const button = findNodes(tree, (node) => node.type === "button" && node.props.text === "Clear history")[0];
  assert.ok(button);

  h.setDialogAnswer(false);
  button.props.onPress();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(h.dialogCalls.length, 1);
  assert.equal(h.dialogCalls[0].destructive, true);
  assert.equal(h.dialogCalls[0].title, "Clear speed history?");
  assert.equal(samples.Get().length, 1);

  h.setDialogAnswer(true);
  button.props.onPress();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(samples.Get().length, 0);
  tree = h.panels[0].render(h.view, { sessionId: "ses_1", width: 440, placement: "side" });
  assert.match(collectText(tree).join("\n"), /No samples yet/);
  h.dispose();
});

test("keeps trackers for different servers apart and records while another server is active", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
  const samples = h.stores.get("samples");

  startStep(h, { started: T0, msg: "m_a", serverId: "srvA" });
  t.mock.timers.tick(100);
  firstToken(h, { ts: T0 + 100, msg: "m_a", serverId: "srvA" });
  t.mock.timers.tick(400);
  h.setActiveServer("srvB");
  startStep(h, { started: T0 + 500, msg: "m_b", serverId: "srvB" });
  streamed(h, { ts: T0 + 500, msg: "m_a", serverId: "srvA" });
  ended(h, { output: 50, reasoning: 0 }, { msg: "m_a", serverId: "srvA" });
  assert.equal(samples.Get().length, 1);
  assert.match(samples.Get()[0].id, /^s[0-9a-f]{8}:m_a$/);
  assert.ok(!samples.Get()[0].id.includes("srvA"));

  t.mock.timers.tick(100);
  firstToken(h, { ts: T0 + 600, msg: "m_b", serverId: "srvB" });
  t.mock.timers.tick(300);
  streamed(h, { ts: T0 + 900, msg: "m_b", serverId: "srvB" });
  ended(h, { output: 50, reasoning: 0 }, { msg: "m_b", serverId: "srvB" });
  assert.equal(samples.Get().length, 2);
  assert.match(samples.Get()[1].id, /^s[0-9a-f]{8}:m_b$/);
  assert.notEqual(samples.Get()[0].id.split(":")[0], samples.Get()[1].id.split(":")[0]);
  h.dispose();
});

test("bounds concurrent active-session trackers and drops only the evicted step", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = withInline(createHarness());
  // Give ses_0 a complete, valid prologue so it would record if it survived eviction.
  startStep(h, { started: T0, sessionID: "ses_0", msg: "msg_0" });
  t.mock.timers.tick(500);
  firstToken(h, { sessionID: "ses_0", msg: "msg_0", ts: T0 + 500 });
  t.mock.timers.tick(100);
  h.emit("session.text.delta", { sessionID: "ses_0", assistantMessageID: "msg_0", delta: "12345678" });
  for (let i = 1; i <= 70; i++) {
    startStep(h, { started: T0 + 600, sessionID: `ses_${i}`, msg: `msg_${i}` });
  }
  assert.equal(h.slots[0].render(h.view, { sessionId: "ses_0", messageId: "msg_0", completed: false }), null);

  // ses_0 was evicted: completing it cannot record a sample.
  t.mock.timers.tick(100);
  streamed(h, { sessionID: "ses_0", msg: "msg_0", ts: T0 + 700 });
  ended(h, { output: 100, reasoning: 0 }, { sessionID: "ses_0", msg: "msg_0" });
  assert.deepEqual(h.stores.get("samples").Get(), []);

  // ses_70 is still tracked: live value and completed step both work.
  firstToken(h, { sessionID: "ses_70", msg: "msg_70", ts: T0 + 700 });
  t.mock.timers.tick(300);
  h.emit("session.text.delta", { sessionID: "ses_70", assistantMessageID: "msg_70", delta: "12345678" });
  const inline = h.slots[0].render(h.view, { sessionId: "ses_70", messageId: "msg_70", completed: false });
  assert.deepEqual(collectText(inline), ["~6.7 tok/s"]);
  streamed(h, { sessionID: "ses_70", msg: "msg_70", ts: T0 + 1000 });
  ended(h, { output: 100, reasoning: 0 }, { sessionID: "ses_70", msg: "msg_70" });
  assert.equal(h.stores.get("samples").Get().length, 1);
  assert.equal(h.stores.get("samples").Get()[0].id, "local:msg_70");
  h.dispose();
});

test("disambiguates repeated local hours across DST fall-back", (t) => {
  const hadTz = Object.prototype.hasOwnProperty.call(process.env, "TZ");
  const previousTz = process.env.TZ;
  process.env.TZ = "Europe/Madrid";
  try {
    const T0 = new Date(2026, 9, 25, 3, 30, 0).getTime();
    t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
    const h = createHarness();
    const samples = h.stores.get("samples");
    const hourStart = T0 - (T0 % HOUR);
    const seeded = [];
    for (let i = 0; i < 12; i++) {
      const at = hourStart - i * HOUR + 60000;
      seeded.push({ t: at, tokens: 100 + i, ms: 1000, model: "openai/gpt-6.3-astra", id: `s${i}` });
    }
    samples.Set(seeded);
    const tree = h.panels[0].render(h.view, { sessionId: "ses_1", width: 440, placement: "side", height: 600 });
    const hourly = findNodes(tree, (n) => n.props?.key === "tps-section-hourly")[0];
    const labels = findNodes(hourly, (node) =>
      node.type === "text" && node.props.noWrap !== true &&
      /^(?:\S+ \d{1,2} )?\d{2}:00( UTC[+-]\d{2}:\d{2})?$/.test(String(node.children[0])))
      .map((node) => String(node.children[0]));
    assert.equal(labels.length, 12);
    assert.equal(new Set(labels).size, 12, `duplicate hour labels: ${labels.join(", ")}`);
    assert.ok(labels.some((label) => label.includes("UTC+")), `expected disambiguated labels, got ${labels.join(", ")}`);
    h.dispose();
  } finally {
    if (hadTz) process.env.TZ = previousTz;
    else delete process.env.TZ;
  }
});

test("ignores malformed events and strips unsafe model text", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = withInline(createHarness());
  const slot = h.slots[0];

  h.emit("session.step.started", { sessionID: 42, assistantMessageID: "msg_1" });
  h.emit("session.step.started", { sessionID: "ses_1", assistantMessageID: { id: 1 } });
  h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: "msg_1", delta: "12345678" });
  assert.equal(slot.render(h.view, { sessionId: "ses_1", messageId: "msg_1", completed: false }), null);

  h.emit("session.text.deltaX", { sessionID: "ses_1", assistantMessageID: "msg_1", delta: "12345678" });
  const longModel = `openai/\n${"x".repeat(500)}`;
  startStep(h, { started: T0, model: { providerID: "openai", id: longModel } });
  t.mock.timers.tick(200);
  firstToken(h, { ts: T0 + 200 });
  t.mock.timers.tick(400);
  h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: "msg_1", delta: "12345678" });
  assert.deepEqual(collectText(slot.render(h.view, { sessionId: "ses_1", messageId: "msg_1", completed: false })), ["~5 tok/s"]);
  t.mock.timers.tick(100);
  streamed(h, { ts: T0 + 700 });
  ended(h, { output: 50, reasoning: 0 });
  const sample = h.stores.get("samples").Get()[0];
  assert.ok(sample.model.length <= 120);
  assert.ok(!/[\u0000-\u001f\u007f]/.test(sample.model));
  assert.ok(sample.model.startsWith("openai/"));
  h.dispose();
});

test("includes subagent live speed and history by default", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = classic(createHarness({ modelInfo: { contextLimit: 1000000 } }));
  const settings = h.stores.get("settings");
  const rootSlot = h.slots[0];
  const panel = h.panels[0];

  h.emit("session.created", { sessionID: "sub_1", parentID: "ses_1" });
  // Grandchild discovered through Sessions.List rather than session.created.
  h.addSession({
    id: "sub_1", parentId: "ses_1", serverId: "local", title: "Researcher",
    usage: { input: 700000, cacheRead: 20000, cacheWrite: 3000, output: 0, reasoning: 0 },
    usageProviderId: "anthropic", usageModelId: "claude-opus-5",
  });
  h.addSession({ id: "sub_2", parentId: "sub_1", serverId: "local", title: "Coder" });

  const subModel = { providerID: "opencode-go", id: "deepseek-v4.1-flash" };
  startStep(h, { sessionID: "sub_1", msg: "submsg_1", started: T0, model: subModel });
  t.mock.timers.tick(1000);
  firstToken(h, { sessionID: "sub_1", msg: "submsg_1", ts: T0 + 1000 });
  t.mock.timers.tick(500);
  h.emit("session.text.delta", { sessionID: "sub_1", assistantMessageID: "submsg_1", delta: "12345678" });

  const inline = rootSlot.render(h.view, { sessionId: "ses_1", messageId: "root_msg", completed: false });
  assert.deepEqual(collectText(inline), ["~4 tok/s · 1 subagent"]);
  assert.deepEqual(pillTexts(capsuleNode(h, "ses_1")).map(norm), ["~4.0 tok/s"]);
  const rootMenu = pillPopoverText(h, "ses_1");
  assert.match(rootMenu, /4 tok\/s/);
  assert.match(rootMenu, /opencode-go\/deepseek-v4\.1-flash/);
  assert.match(rootMenu, /Active subagents/);

  const single = subagentCapsuleNode(h, "ses_1");
  assert.ok(single);
  assert.deepEqual(pillTexts(single).map(norm), ["1 subagent · ~4.0 tok/s"]);
  assert.ok(findNodes(single, (n) => n.type === "icon" && n.props.name === "branch-out").length);
  const singleMenu = subagentPopoverText(h, "ses_1");
  assert.match(singleMenu, /Researcher/);
  assert.match(singleMenu, /~4 tok\/s/);
  assert.match(singleMenu, /723k\/1M/);
  const singleTree = subagentPopoverTree(h, "ses_1");
  const ring = findNodes(singleTree, (n) => n.type === "progressCircle")[0];
  assert.ok(ring);
  assert.equal(ring.props.percentage, 72);
  const contextRow = findNodes(singleTree, (n) => n.props?.key === "tps-subagent-context-sub_1")[0];
  assert.ok(contextRow);
  assert.match(contextRow.props.help, /Context used: 72% · 723,000 \/ 1,000,000 tokens/);
  assert.equal(subagentCapsuleNode(h, "ses_other"), null);
  // The host subagent pill takes over when the custom speed pill is off.
  settings.Set({ ...settings.Get(), pill: false });
  assert.equal(subagentCapsuleNode(h, "ses_1"), null);
  assert.equal(norm(h.pills[0].show({ sessionId: "ses_1" }).label), "1 subagent · ~ 4.0 tok/s");
  settings.Set({ ...settings.Get(), pill: true });

  const tree = panel.render(h.view, { sessionId: "ses_1", width: 440, placement: "side" });
  const text = collectText(tree).join("\n");
  assert.match(text, /~4 tok\/s/);
  assert.match(text, /1 subagent active/);

  // Two live streams in the family add up (sub_1 and its child sub_2). The subagent pill
  // shows the token-weighted average: (4 * 8 + 12 * 24) / 32 = 10 tok/s.
  startStep(h, { sessionID: "sub_2", msg: "submsg_2", started: T0 + 1500, model: subModel });
  t.mock.timers.tick(1000);
  firstToken(h, { sessionID: "sub_2", msg: "submsg_2", ts: T0 + 2500 });
  t.mock.timers.tick(500);
  h.emit("session.text.delta", { sessionID: "sub_2", assistantMessageID: "submsg_2", delta: "1".repeat(24) });
  assert.deepEqual(
    collectText(rootSlot.render(h.view, { sessionId: "ses_1", messageId: "root_msg", completed: false })),
    ["~16 tok/s · 2 subagents"],
  );
  const both = subagentCapsuleNode(h, "ses_1");
  assert.ok(both);
  assert.deepEqual(pillTexts(both).map(norm), ["2 subagents · ~10.0 tok/s"]);
  const bothMenu = subagentPopoverText(h, "ses_1");
  assert.match(bothMenu, /Researcher[\s\S]*~4 tok\/s/);
  assert.match(bothMenu, /Coder[\s\S]*~12 tok\/s/);

  // Completing the first subagent step records it in shared history.
  streamed(h, { sessionID: "sub_1", msg: "submsg_1", ts: T0 + 2000 });
  ended(h, { output: 100, reasoning: 0 }, { sessionID: "sub_1", msg: "submsg_1" });
  assert.equal(h.stores.get("samples").Get().length, 1);
  assert.equal(h.stores.get("samples").Get()[0].id, "local:submsg_1");
  assert.equal(h.stores.get("samples").Get()[0].model, "opencode-go/deepseek-v4.1-flash");
  h.dispose();
});

test("excludes subagents from live speed and history when the setting is off", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = classic(createHarness());
  const settings = h.stores.get("settings");
  const subModel = { providerID: "opencode-go", id: "deepseek-v4.1-flash" };
  h.emit("session.created", { sessionID: "sub_off", parentID: "ses_1" });

  let tree = h.settingsPages[0].render(h.view, {});
  const switches = findNodes(tree, (node) => node.type === "switch");
  switches[2].props.onChange({ checked: false });
  assert.equal(settings.Get().subagents, false);

  startStep(h, { sessionID: "sub_off", msg: "submsg_off", started: T0, model: subModel });
  t.mock.timers.tick(1000);
  firstToken(h, { sessionID: "sub_off", msg: "submsg_off", ts: T0 + 1000 });
  t.mock.timers.tick(500);
  h.emit("session.text.delta", { sessionID: "sub_off", assistantMessageID: "submsg_off", delta: "12345678" });

  assert.equal(h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "root_msg", completed: false }), null);
  assert.equal(capsuleNode(h, "ses_1"), null);
  assert.equal(subagentCapsuleNode(h, "ses_1"), null);
  assert.equal(h.pills[0].show({ sessionId: "ses_1" }), null);
  assert.ok(h.slots[0].render(h.view, { sessionId: "sub_off", messageId: "submsg_off", completed: false }));

  streamed(h, { sessionID: "sub_off", msg: "submsg_off", ts: T0 + 2000 });
  ended(h, { output: 100, reasoning: 0 }, { sessionID: "sub_off", msg: "submsg_off" });
  assert.deepEqual(h.stores.get("samples").Get(), []);

  // The main session itself still records history with subagents disabled.
  startStep(h, { sessionID: "ses_1", msg: "main_msg", started: T0 + 2000 });
  t.mock.timers.tick(100);
  firstToken(h, { sessionID: "ses_1", msg: "main_msg", ts: T0 + 2100 });
  t.mock.timers.tick(400);
  streamed(h, { sessionID: "ses_1", msg: "main_msg", ts: T0 + 2500 });
  ended(h, { output: 50, reasoning: 0 }, { sessionID: "ses_1", msg: "main_msg" });
  assert.equal(h.stores.get("samples").Get().length, 1);
  assert.equal(h.stores.get("samples").Get()[0].id, "local:main_msg");

  // Re-enabling it via events restores subagent live aggregation and recording.
  tree = h.settingsPages[0].render(h.view, {});
  findNodes(tree, (node) => node.type === "switch")[2].props.onChange({ checked: true });
  assert.equal(settings.Get().subagents, true);
  startStep(h, { sessionID: "sub_off", msg: "submsg_on", started: T0 + 3000, model: subModel });
  t.mock.timers.tick(100);
  firstToken(h, { sessionID: "sub_off", msg: "submsg_on", ts: T0 + 3100 });
  t.mock.timers.tick(400);
  h.emit("session.text.delta", { sessionID: "sub_off", assistantMessageID: "submsg_on", delta: "12345678" });
  assert.ok(subagentCapsuleNode(h, "ses_1"));
  assert.ok(capsuleNode(h, "ses_1"));
  streamed(h, { sessionID: "sub_off", msg: "submsg_on", ts: T0 + 3500 });
  ended(h, { output: 25, reasoning: 0 }, { sessionID: "sub_off", msg: "submsg_on" });
  assert.equal(h.stores.get("samples").Get().length, 2);
  h.dispose();
});

test("re-arms stale expiry after a slow first token and resumed streaming", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = withInline(createHarness());
  const slot = h.slots[0];
  startStep(h, { started: T0 });
  t.mock.timers.tick(6000);
  firstToken(h, { ts: T0 + 6000 });
  t.mock.timers.tick(300);
  h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: "msg_1", delta: "12345678" });
  assert.deepEqual(collectText(slot.render(h.view, { sessionId: "ses_1", messageId: "msg_1", completed: false })), ["~6.7 tok/s"]);

  t.mock.timers.tick(5000);
  assert.equal(slot.render(h.view, { sessionId: "ses_1", messageId: "msg_1", completed: false }), null);

  t.mock.timers.tick(1000);
  h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: "msg_1", delta: "12345678" });
  assert.ok(slot.render(h.view, { sessionId: "ses_1", messageId: "msg_1", completed: false }));
  t.mock.timers.tick(5000);
  assert.equal(slot.render(h.view, { sessionId: "ses_1", messageId: "msg_1", completed: false }), null);

  // A streamed step awaiting a tool for over an hour must still be completed and recorded.
  streamed(h, { ts: T0 + 12300 });
  t.mock.timers.tick(HOUR + 5000);
  ended(h, { output: 100, reasoning: 0 });
  assert.equal(h.stores.get("samples").Get().length, 1);
  h.dispose();
});

test("sums multipart reasoning by ordinal when choosing the timing window", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
  startStep(h, { started: T0 });
  t.mock.timers.tick(1000);
  firstToken(h, { ts: T0 + 1000 });
  t.mock.timers.tick(1000);
  streamed(h, { ts: T0 + 2000 });
  h.emit("session.reasoning.ended", { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 0, text: "a".repeat(60) });
  h.emit("session.reasoning.ended", { sessionID: "ses_1", assistantMessageID: "msg_1", ordinal: 1, text: "b".repeat(60) });
  ended(h, { output: 100, reasoning: 100 });
  const sample = h.stores.get("samples").Get()[0];
  assert.equal(sample.ms, 1000);
  assert.equal(sample.tps, 200);
  h.dispose();
});

test("labels 48 hourly buckets with the date and keeps all 48 buckets distinct", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
  const tree = h.settingsPages[0].render(h.view, {});
  findNodes(tree, (node) => node.type === "segmented" && node.props.key === "tps-history-interval-segmented")[0].props.onChange({ value: "3600" });
  assert.equal(h.stores.get("settings").Get().interval, 3600);
  const offset = new Date(T0).getTimezoneOffset() * 60000;
  const local = T0 - offset;
  const hourStart = local - (((local % HOUR) + HOUR) % HOUR) + offset;
  const seeded = [];
  for (let i = 0; i < 48; i++) {
    seeded.push({ t: hourStart - i * HOUR + 60000, tokens: 100 + i, ms: 1000, model: "openai/gpt-6.3-astra", id: `h${i}` });
  }
  h.stores.get("samples").Set(seeded);
  const panel = h.panels[0].render(h.view, { sessionId: "ses_1", width: 440, placement: "side", height: 600 });
  const hourly = findNodes(panel, (n) => n.props?.key === "tps-section-hourly")[0];
  const labels = findNodes(hourly, (node) =>
    node.type === "text" && node.props.noWrap !== true &&
    /^(?:\S+ \d{1,2} )?\d{2}:00( UTC[+-]\d{2}:\d{2})?$/.test(String(node.children[0])))
    .map((node) => String(node.children[0]));
  assert.equal(labels.length, 48);
  assert.equal(new Set(labels).size, 48, `duplicate hour labels: ${labels.slice(0, 8).join(", ")}`);
  h.dispose();
});

test("aligns hourly buckets to fractional-offset local time zones", async (t) => {
  const hadTz = Object.prototype.hasOwnProperty.call(process.env, "TZ");
  const previousTz = process.env.TZ;
  for (const tz of ["Asia/Kolkata", "Asia/Kathmandu"]) {
    await t.test(tz, (st) => {
      process.env.TZ = tz;
      try {
        const T0 = new Date(2026, 11, 30, 10, 15, 0).getTime();
        st.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
        const h = createHarness();
        h.stores.get("settings").Set({ ...h.stores.get("settings").Get(), interval: 1800 });
        h.stores.get("samples").Set([
          { t: T0, tokens: 100, ms: 1000, model: "openai/gpt-6.3-astra", id: "tz1" },
        ]);
        const tree = h.panels[0].render(h.view, { sessionId: "ses_1", width: 440, placement: "side", height: 600 });
        const hourly = findNodes(tree, (n) => n.props?.key === "tps-section-hourly")[0];
        const labels = findNodes(hourly, (node) =>
          node.type === "text" && node.props.noWrap !== true &&
          /^\d{2}:00( UTC[+-]\d{2}:\d{2})?$/.test(String(node.children[0])))
          .map((node) => String(node.children[0]));
        assert.deepEqual(labels, ["10:00"]);
        h.dispose();
      } finally {
        if (hadTz) process.env.TZ = previousTz;
        else delete process.env.TZ;
      }
    });
  }
});

test("falls back to origin-scoped subscriptions when wildcard access is rejected", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = withInline(createHarness({ rejectWildcard: true }));
  assert.equal(h.slots.length, 3);
  assert.equal(h.panels.length, 1);
  assert.ok(h.subs.length > 0);
  assert.ok(h.subs.every((sub) => sub.options === undefined));
  startStep(h, { started: T0 });
  t.mock.timers.tick(1000);
  firstToken(h, { ts: T0 + 1000 });
  t.mock.timers.tick(500);
  h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: "msg_1", delta: "12345678" });
  assert.deepEqual(
    collectText(h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "msg_1", completed: false })),
    ["~4 tok/s"],
  );
  h.dispose();
});

test("does not show live state from another server with the same session id", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = withInline(createHarness());
  h.setActiveServer("srvA");
  h.emit("session.created", { sessionID: "ses_same", parentID: "parent_1" }, { serverId: "srvB" });
  startStep(h, { started: T0, sessionID: "ses_same", msg: "msg_b", serverId: "srvB" });
  t.mock.timers.tick(1000);
  firstToken(h, { sessionID: "ses_same", msg: "msg_b", ts: T0 + 1000, serverId: "srvB" });
  t.mock.timers.tick(500);
  h.emit("session.text.delta", { sessionID: "ses_same", assistantMessageID: "msg_b", delta: "12345678" }, { serverId: "srvB" });
  assert.equal(h.slots[0].render(h.view, { sessionId: "ses_same", messageId: "msg_b", completed: false }), null);
  assert.equal(capsuleNode(h, "ses_same"), null);
  assert.equal(h.pills[0].show({ sessionId: "ses_same" }), null);
  h.dispose();
});

test("withdraws every contribution and stops timers on dispose", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = withInline(createHarness());
  startStep(h, { started: T0 });
  t.mock.timers.tick(500);
  firstToken(h, { ts: T0 + 500 });
  t.mock.timers.tick(300);
  h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: "msg_1", delta: "12345678" });
  assert.ok(h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "msg_1", completed: false }));
  h.dispose();
  assert.equal(h.slots.length, 0);
  assert.equal(h.pills.length, 0);
  assert.equal(h.panels.length, 0);
  assert.equal(h.commands.length, 0);
  assert.equal(h.settingsPages.length, 0);
  assert.deepEqual(new Set(h.withdrawing), new Set(["live-tps", "session-average", "interval", "pill-details", "subagent-details", "speed-capsule", "subagents", "main", "toggle", "panel-launcher", "settings"]));
  t.mock.timers.tick(2 * HOUR);
  assert.equal(h.subs.length, 0);
});

test("remote-origin fallback lists existing descendants without session.created", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = classic(createHarness({ rejectWildcard: true }));
  h.addSession({ id: "existing_child", parentId: "ses_root", serverId: "local", title: "Existing" });
  startStep(h, { started: T0, sessionID: "existing_child", msg: "existing_msg", model: { providerID: "openai", id: "gpt-6.3-astra" } });
  t.mock.timers.tick(1000);
  firstToken(h, { sessionID: "existing_child", msg: "existing_msg", ts: T0 + 1000 });
  t.mock.timers.tick(500);
  h.emit("session.text.delta", { sessionID: "existing_child", assistantMessageID: "existing_msg", delta: "12345678" });
  assert.deepEqual(
    collectText(h.slots[0].render(h.view, { sessionId: "ses_root", messageId: "root_msg", completed: false })),
    ["~4 tok/s · 1 subagent"],
  );
  assert.deepEqual(pillTexts(subagentCapsuleNode(h, "ses_root")).map(norm), ["1 subagent · ~4.0 tok/s"]);
  assert.match(subagentPopoverText(h, "ses_root"), /Existing/);
  h.dispose();
});

test("streaming descendants win over 128 inactive siblings in large families", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = classic(createHarness());
  for (let i = 0; i < 130; i++) {
    h.addSession({ id: `child_${i}`, parentId: "ses_root", serverId: "local" });
  }
  // Build and cache the family index while nothing is streaming; a new step must invalidate it.
  assert.equal(h.slots[0].render(h.view, { sessionId: "ses_root", messageId: "root_msg", completed: false }), null);
  startStep(h, { started: T0, sessionID: "child_129", msg: "msg_last" });
  t.mock.timers.tick(1000);
  firstToken(h, { sessionID: "child_129", msg: "msg_last", ts: T0 + 1000 });
  t.mock.timers.tick(500);
  h.emit("session.text.delta", { sessionID: "child_129", assistantMessageID: "msg_last", delta: "12345678" });
  assert.deepEqual(
    collectText(h.slots[0].render(h.view, { sessionId: "ses_root", messageId: "root_msg", completed: false })),
    ["~4 tok/s · 1 subagent"],
  );
  assert.deepEqual(pillTexts(subagentCapsuleNode(h, "ses_root")).map(norm), ["1 subagent · ~4.0 tok/s"]);
  h.dispose();
});

test("invalidates memoized inline and panel views when the active server changes", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = withInline(createHarness());
  h.setActiveServer("srvA");
  startStep(h, { started: T0, sessionID: "ses_1", msg: "msg_a", serverId: "srvA" });
  t.mock.timers.tick(1000);
  firstToken(h, { sessionID: "ses_1", msg: "msg_a", ts: T0 + 1000, serverId: "srvA" });
  t.mock.timers.tick(500);
  h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: "msg_a", delta: "12345678" }, { serverId: "srvA" });
  assert.deepEqual(
    collectText(h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "msg_a", completed: false })),
    ["~4 tok/s"],
  );
  const panelA = h.panels[0].render(h.view, { sessionId: "ses_1", width: 440, placement: "side" });
  assert.match(collectText(panelA).join("\n"), /~4 tok\/s/);

  h.setActiveServer("srvB");
  assert.equal(h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "msg_a", completed: false }), null);
  const panelB = h.panels[0].render(h.view, { sessionId: "ses_1", width: 440, placement: "side" });
  assert.doesNotMatch(collectText(panelB).join("\n"), /~4 tok\/s/);

  startStep(h, { started: T0 + 1500, sessionID: "ses_1", msg: "msg_b", serverId: "srvB" });
  t.mock.timers.tick(1000);
  firstToken(h, { sessionID: "ses_1", msg: "msg_b", ts: T0 + 2500, serverId: "srvB" });
  t.mock.timers.tick(500);
  h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: "msg_b", delta: "1".repeat(24) }, { serverId: "srvB" });
  assert.deepEqual(
    collectText(h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "msg_b", completed: false })),
    ["~12 tok/s"],
  );
  h.dispose();
});

test("pill capsule formats speed with one decimal and locale separator", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = classic(createHarness());
  const samples = h.stores.get("samples");
  const cases = [
    [40, 10000, "~4.0 tok/s"],
    [1234, 10000, "~123.4 tok/s"],
    [9999, 10000, "~999.9 tok/s"],
  ];
  for (const [tokens, ms, expected] of cases) {
    samples.Set([{ t: T0 - 60000, tokens, ms, model: "openai/gpt-6.3-astra", id: "x" + tokens }]);
    const parts = pillTexts(capsuleNode(h, "ses_1"));
    assert.equal(parts.length, 1);
    assert.ok(!parts[0].includes("\u200b"), "speed text is not padded with zero-width separators");
    assert.equal(norm(parts[0]), expected);
  }
  h.i18n.setLocale("es");
  samples.Set([{ t: T0 - 60000, tokens: 1234, ms: 10000, model: "openai/gpt-6.3-astra", id: "es1" }]);
  assert.equal(norm(pillTexts(capsuleNode(h, "ses_1"))[0]), "~123,4 tok/s");
  h.dispose();
});

test("pill menu shows the full model and last-hour average on wrapped lines", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
  const longModel = "openai/gpt-6.3-astra-" + "very-long-model-variant-".repeat(3);
  h.stores.get("samples").Set([
    { t: T0 - 10 * 60000, tokens: 3000, ms: 60000, model: longModel, id: "long" },
  ]);
  const tree = pillPopoverTree(h, "ses_1");
  const text = collectText(tree).join("\n");
  assert.ok(text.includes(longModel), "full model name must be present");
  assert.match(text, /50 tok\/s/);
  assert.match(text, /1 step/);
  assert.match(text, /Last hour average/);
  const texts = findNodes(tree, (node) => node.type === "text");
  const modelNode = texts.find((node) => node.children[0] === longModel);
  assert.ok(modelNode);
  assert.equal(modelNode.props.wrap, true);
  assert.notEqual(modelNode.props.truncate, true);
  assert.notEqual(modelNode.props.noWrap, true);
  const hourValue = texts.find((node) => String(node.children[0]).includes("50 tok/s"));
  assert.ok(hourValue);
  assert.equal(hourValue.props.wrap, true);
  const open = findNodes(tree, (node) => node.type === "row" && node.props.label === "Open stats")[0];
  open.props.onPress();
  assert.deepEqual(h.opened, ["main"]);
  h.dispose();
});

test("inline tok/s shows below the message and clears the prompt speed", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = withInline(createHarness());
  const settings = h.stores.get("settings");
  assert.equal(settings.Get().minimal, undefined);
  assert.equal(settings.Get().pill, false);
  assert.equal(settings.Get().inline, true);
  const subModel = { providerID: "opencode-go", id: "deepseek-v4.1-flash" };
  h.emit("session.created", { sessionID: "sub_m", parentID: "ses_1" });

  startStep(h, { sessionID: "sub_m", msg: "sub_m1", started: T0, model: subModel });
  t.mock.timers.tick(1000);
  firstToken(h, { sessionID: "sub_m", msg: "sub_m1", ts: T0 + 1000 });
  t.mock.timers.tick(500);
  h.emit("session.text.delta", { sessionID: "sub_m", assistantMessageID: "sub_m1", delta: "12345678" });

  assert.equal(capsuleNode(h, "ses_1"), null);
  assert.equal(norm(h.pills[0].show({ sessionId: "ses_1" }).label), "1 subagent · ~ 4.0 tok/s");
  assert.equal(toolbarSlot(h).render(h.view, { sessionId: "ses_1", server: "local" }), null);
  const node = h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "root_msg", completed: false });
  assert.equal(node.type, "text");
  assert.equal(node.props.pin, undefined);
  assert.equal(node.props.mono, true);
  assert.deepEqual(collectText(node), ["~4 tok/s · 1 subagent"]);

  settings.Set({ ...settings.Get(), inline: false });
  assert.equal(h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "root_msg", completed: false }), null);
  assert.ok(toolbarSlot(h).render(h.view, { sessionId: "ses_1", server: "local" }));
  h.dispose();
});

test("switches the history chart between bars, line, candles, sparkline and token volume", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
  const settings = h.stores.get("settings");
  h.stores.get("samples").Set([
    { t: T0 - 30 * 60000, tokens: 1200, ms: 60000, model: "openai/gpt-6.3-astra", id: "c1" },
    { t: T0 - 90 * 60000, tokens: 600, ms: 60000, model: "openai/gpt-6.3-astra", id: "c2" },
  ]);
  for (const type of ["bars", "line", "candles", "sparkline", "volume"]) {
    settings.Set({ ...settings.Get(), chartType: type });
    const tree = h.panels[0].render(h.view, { sessionId: "ses_1", width: 440, placement: "side" });
    const chart = findNodes(tree, (node) => node.type === "canvas")[0];
    assert.ok(chart, `chart missing for ${type}`);
    assert.equal(chart.props.h, type === "sparkline" ? 60 : 156);
    const marks = chart.props.shapes.filter((s) => s.kind === "rect" || s.kind === "circle");
    assert.equal(marks.length, 2);
    if (type === "line" || type === "sparkline") {
      assert.ok(chart.props.shapes.some((s) => s.kind === "polyline"));
    } else {
      assert.ok(marks.every((s) => s.kind === "rect"));
    }
    if (type === "volume") assert.ok(collectText(tree).includes("1,800 tokens"));
  }
  h.dispose();
});

test("places the chart controls above the chart and panel settings at the bottom", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
  h.stores.get("samples").Set([
    { t: T0 - 30 * 60000, tokens: 1200, ms: 60000, model: "openai/gpt-6.3-astra", id: "o1" },
  ]);
  const tree = h.panels[0].render(h.view, { sessionId: "ses_1", width: 440, placement: "side" });
  const texts = collectText(tree);
  const joined = texts.join("\n");
  const chartHeaderIndex = texts.findIndex((text) => /^Bars$/.test(text));
  const historyIndex = texts.indexOf("Recorded history");
  const settingsIndex = texts.indexOf("Panel settings");
  assert.ok(chartHeaderIndex >= 0, "chart mode line missing");
  assert.ok(historyIndex > chartHeaderIndex, "history summary must be below the chart header");
  assert.ok(settingsIndex > historyIndex, "panel settings must be at the bottom");
  assert.match(joined, /Panel settings/);
  const nodes = findNodes(tree, (node) => node.type === "canvas");
  assert.equal(nodes.length, 1);
  const modeRow = findNodes(tree, (node) => node.type === "row" && node.props.key === "tps-chart-bars")[0];
  assert.ok(modeRow);
  // The line above the chart switches the chart/data type, like Context's Added | Total | Cache line.
  findNodes(tree, (node) => node.type === "row" && node.props.key === "tps-chart-line")[0].props.onPress();
  assert.equal(h.stores.get("settings").Get().chartType, "line");
  const nextTree = h.panels[0].render(h.view, { sessionId: "ses_1", width: 440, placement: "side" });
  assert.ok(findNodes(nextTree, (node) => node.type === "canvas")[0].props.shapes.some((s) => s.kind === "circle"));
  findNodes(nextTree, (node) => node.type === "row" && node.props.key === "tps-chart-volume")[0].props.onPress();
  assert.equal(h.stores.get("settings").Get().chartType, "volume");
  const volumeTree = h.panels[0].render(h.view, { sessionId: "ses_1", width: 440, placement: "side" });
  assert.ok(collectText(volumeTree).includes("1,200 tokens"));
  h.dispose();
});

test("failed steps clear live state and do not enter history", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = withInline(createHarness());
  startStep(h, { started: T0, msg: "msg_fail" });
  t.mock.timers.tick(200);
  firstToken(h, { ts: T0 + 200, msg: "msg_fail" });
  t.mock.timers.tick(300);
  h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: "msg_fail", delta: "12345678" });
  assert.ok(h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "msg_fail", completed: false }));
  h.emit("session.step.failed", { sessionID: "ses_1", assistantMessageID: "msg_fail" });
  assert.equal(h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "msg_fail", completed: false }), null);
  assert.deepEqual(h.stores.get("samples").Get(), []);
  h.dispose();
});


function finishStep(h, t, opts, output, ms) {
  startStep(h, opts);
  t.mock.timers.tick(100);
  firstToken(h, opts);
  t.mock.timers.tick(ms);
  streamed(h, opts);
  ended(h, { output, reasoning: 0 }, opts);
}

test("toolbar keeps a weighted session average through idle time, rotation and reload", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: makeT0() });
  const shared = {};
  const h = createHarness(shared);
  const slot = toolbarSlot(h);
  assert.equal(slot.at, "composer.toolbar");
  const show = (sessionId = "ses_1", server) => slot.render(h.view, { sessionId, server });
  assert.equal(slot.render(h.view, {}), null);
  assert.equal(show(), null);
  finishStep(h, t, {}, 100, 1000);
  const first = show();
  assert.deepEqual(collectText(first), ["100 tok/s"]);
  assert.equal(show("ses_1", "sidecar"), first);
  first.props.onPress();
  assert.deepEqual(h.opened, ["main"]);
  t.mock.timers.tick(72 * 3600000);
  h.stores.get("samples").Set([]);
  assert.equal(show(), first);
  h.emit("session.created", { sessionID: "child", parentID: "ses_1" });
  finishStep(h, t, { sessionID: "child", msg: "other" }, 80, 1000);
  finishStep(h, t, { serverId: "remote", msg: "msg_1" }, 20, 1000);
  assert.deepEqual(collectText(show("child")), ["80 tok/s"]);
  assert.deepEqual(collectText(show("ses_1", "remote")), ["20 tok/s"]);
  assert.deepEqual(collectText(show()), ["100 tok/s"]);
  finishStep(h, t, { msg: "new" }, 60, 3000);
  assert.deepEqual(collectText(show()), ["40 tok/s"]);
  h.dispose();
  const next = createHarness(shared);
  assert.deepEqual(collectText(toolbarSlot(next).render(next.view, { sessionId: "ses_1" })), ["40 tok/s"]);
  next.dispose();
});

test("old defaults migrate and the panel can swap the toolbar for pills independently", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: makeT0() });
  const h = createHarness();
  h.stores.get("settings").Set({ pill: true, minimal: false, windowHours: 24 });
  const props = { sessionId: "ses_1" };
  const show = () => toolbarSlot(h).render(h.view, props);
  h.stores.get("averages").Set([{ key: "local:local", ms: 0, tokens: 10 }, null]);
  assert.equal(show(), null);
  finishStep(h, t, {}, 50, 1000);
  assert.deepEqual(collectText(show()), ["50 tok/s"]);
  assert.equal(capsuleNode(h, "ses_1"), null);
  const panel = h.panels[0].render(h.view, { ...props, width: 440, placement: "side" });
  const toggle = findNodes(panel, (n) => n.props?.key === "tps-history-panel-pill")[0];
  assert.equal(toggle.props.checked, false);
  toggle.props.onChange({ checked: true });
  assert.equal(show(), null);
  assert.ok(capsuleNode(h, "ses_1"));
  assert.equal(h.stores.get("settings").Get().minimal, undefined);
  assert.equal(h.stores.get("settings").Get().interval, 3600);
  assert.equal(h.stores.get("settings").Get().quota, true);
  toggle.props.onChange({ checked: false });
  assert.deepEqual(collectText(show()), ["50 tok/s"]);
  h.setDialogAnswer(true);
  await findNodes(panel, (n) => n.props?.text === "Clear history")[0].props.onPress();
  assert.equal(show(), null);
  h.dispose();
});

test("chart interval, weighted summary, hover and volume use the selected buckets", (t) => {
  const now = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now });
  const h = createHarness();
  h.stores.get("samples").Set([
    { t: now - 25 * 3600000, tokens: 900, ms: 1000, model: "excluded" },
    { t: now - 10 * 60000, tokens: 20, ms: 1000, model: "one" },
    { t: now, tokens: 120, ms: 3000, model: "two" },
  ]);
  const render = () => h.panels[0].render(h.view, { width: 340 });
  const get = (key) => findNodes(render(), (n) => n.props?.key === key)[0]?.props;
  get("tps-history-panel-interval").onChange({ value: "1800" });
  const chart = () => get("tps-history-chart");
  assert.equal(chart().shapes.filter((s) => s.kind === "rect").length, 2);
  const text = () => collectText(render());
  assert.ok(text().includes("35 tok/s"));
  assert.ok(text().includes("+100%"));
  assert.ok(!text().includes("excluded"));
  chart().onPointerMove({ nx: 0.5 });
  assert.ok(!text().includes("+100%"));
  chart().onPointerMove({ nx: 0.96875 });
  assert.ok(text().includes("20 tok/s"));
  chart().onHover({ entered: false });
  assert.ok(text().includes("+100%"));
  get("tps-chart-volume").onPress();
  assert.ok(text().includes("140 tokens"));
  assert.ok(!text().includes("+100%"));
  h.dispose();
});

test("folding all secondary sections uses hover headers and persists without hiding controls", () => {
  const shared = {};
  const h = createHarness(shared);
  h.stores.get("samples").Set([{ t: Date.now(), tokens: 30, ms: 1000, model: "example" }]);
  const render = (host) => host.panels[0].render(host.view, { width: 440 });
  const headers = (host) => findNodes(render(host), (n) =>
    n.type === "row" && typeof n.props.key === "string" && n.props.key.startsWith("tps-section-") && n.props.key.endsWith("-head"));
  const list = headers(h);
  assert.equal(list.length, 4);
  assert.equal(list[0].props.hover, "surface-hover");
  assert.equal(findNodes(list[0], (n) => n.type === "icon").length, 0);
  for (const header of list) header.props.onPress();
  assert.deepEqual(new Set(h.stores.get("settings").Get().collapsed), new Set(["history", "models", "hourly", "config"]));
  h.dispose();
  const next = createHarness(shared);
  const again = headers(next);
  assert.equal(again.length, 4);
  assert.equal(findNodes(render(next), (n) => n.type === "canvas").length, 1);
  assert.equal(findNodes(render(next), (n) => n.type === "segmented").length, 1);
  assert.equal(findNodes(render(next), (n) => n.type === "switch").length, 0);
  again[3].props.onPress();
  assert.equal(findNodes(render(next), (n) => n.type === "switch").length, 4);
  assert.deepEqual(headers(next).map((n) => n.props.key), [
    "tps-section-history-head", "tps-section-models-head", "tps-section-hourly-head", "tps-section-config-head",
  ]);
  next.dispose();
});

test("prompt switches between live and measured speeds, including tool pauses and failures", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: makeT0() });
  const h = createHarness();
  const show = () => collectText(toolbarSlot(h).render(h.view, { sessionId: "ses_1", server: "sidecar" }));
  const stream = (msg) => {
    startStep(h, { msg });
    firstToken(h, { msg });
    t.mock.timers.tick(500);
    h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: msg, delta: "abcdefgh" });
  };
  assert.deepEqual(show(), []);
  stream("first");
  assert.ok(h.withdrawing.includes("session-average"));
  assert.equal(h.slots.length, 3);
  const inline = () => h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "first" });
  assert.equal(inline(), null);
  const page = h.settingsPages[0].render(h.view, {});
  const toggle = findNodes(page, (n) => n.props?.key === "tps-history-inline-switch")[0];
  assert.equal(toggle.props.checked, false);
  toggle.props.onChange({ checked: true });
  assert.deepEqual(collectText(inline()), ["~4 tok/s"]);
  assert.equal(toolbarSlot(h).render(h.view, { sessionId: "ses_1", server: "sidecar" }), null);
  toggle.props.onChange({ checked: false });
  assert.equal(inline(), null);
  assert.deepEqual(show(), ["~4 tok/s"]);
  streamed(h, { msg: "first" });
  assert.deepEqual(show(), []);
  ended(h, { output: 10, reasoning: 0 }, { msg: "first" });
  assert.deepEqual(show(), ["20 tok/s"]);
  stream("second");
  assert.deepEqual(show(), ["~4 tok/s"]);
  streamed(h, { msg: "second" });
  t.mock.timers.tick(60000);
  assert.deepEqual(show(), ["20 tok/s"]);
  ended(h, { output: 30, reasoning: 0 }, { msg: "second" });
  assert.deepEqual(show(), ["40 tok/s"]);
  stream("third");
  h.emit("session.step.failed", { sessionID: "ses_1", assistantMessageID: "third" });
  assert.deepEqual(show(), ["40 tok/s"]);
  h.dispose();
});

test("Go quota follows speed in the prompt toolbar with warning/danger colors, pulse and opt-out", (t) => {
  const now = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now });
  const go = {
    rolling: { percent: 40, limited: false, resetsAt: now + 60000 },
    weekly: { percent: 60, limited: false, resetsAt: now + 86400000 },
    monthly: { percent: 50, limited: false, resetsAt: now + 31 * 86400000 },
  };
  let reads = 0;
  const shared = {
    model: { providerId: "openai" },
    resource(path, version, items, options) {
      assert.equal(path, "/api/experimental/usage/limits?location%5Bdirectory%5D=%2Fdemo%20project");
      assert.equal(options.server, "local");
      reads++;
      return { status: "ready", json: { data: { go } } };
    },
  };
  const h = createHarness(shared);
  const tree = () => toolbarSlot(h).render(h.view, { sessionId: "ses_1" });
  const show = () => collectText(tree());
  const nodes = () => findNodes(tree(), (n) => n.type === "text");
  finishStep(h, t, {}, 20, 1000);
  assert.deepEqual(show(), ["20 tok/s"]);
  assert.equal(reads, 0);
  shared.model.providerId = "opencode-go";
  assert.deepEqual(show(), ["20 tok/s", "40% 5h", "·", "60% 7d", "·", "50% 30d"]);
  const quotaNormal = nodes().find((n) => n.children[0] === "40% 5h");
  assert.equal(quotaNormal.props.color, "text-weaker");
  assert.equal(quotaNormal.props.lineHeight, 16);
  assert.equal(quotaNormal.props.size, 12);
  const speedNode = nodes().find((n) => n.children[0] === "20 tok/s");
  assert.equal(speedNode.props.lineHeight, quotaNormal.props.lineHeight);
  assert.equal(speedNode.props.size, quotaNormal.props.size);
  assert.equal(tree().props.align, "center");
  const speedSlotNode = findNodes(tree(), (n) => n.props?.key === "tps-toolbar-speed")[0];
  assert.ok(speedSlotNode);
  assert.equal(speedSlotNode.props.w, 76);
  const quotaRowNode = findNodes(tree(), (n) => n.props?.key === "tps-toolbar-quota")[0];
  assert.ok(quotaRowNode);
  assert.equal(quotaRowNode.props.gap, 3);
  const tightDots = findNodes(quotaRowNode, (n) => n.type === "text" && n.children[0] === "·");
  assert.equal(tightDots.length, 2);
  assert.ok(tightDots.every((n) => n.props.color === "text-faint"));
  go.weekly.percent = 81;
  tree();
  assert.equal(nodes().find((n) => n.children[0] === "81% 7d").props.color, "status-warning");
  t.mock.timers.tick(170);
  assert.ok(nodes().find((n) => n.children[0] === "81% 7d").props.opacity < 1);
  t.mock.timers.tick(6 * 170);
  assert.equal(nodes().find((n) => n.children[0] === "81% 7d").props.opacity, 1);
  go.weekly.percent = 100;
  tree();
  assert.equal(nodes().find((n) => n.children[0] === "100% 7d").props.color, "status-danger");
  t.mock.timers.tick(7 * 170);
  go.weekly.percent = 80;
  go.weekly.limited = true;
  assert.deepEqual(show(), ["20 tok/s", "40% 5h", "·", "80% 7d", "·", "50% 30d"]);
  assert.equal(nodes().find((n) => n.children[0] === "80% 7d").props.color, "status-danger");
  t.mock.timers.tick(7 * 170);
  go.weekly.percent = 10;
  go.weekly.limited = false;
  go.rolling.resetsAt = Date.now() + 600000;
  go.weekly.resetsAt = Date.now() + 86400000;
  t.mock.timers.tick(60001);
  assert.deepEqual(show(), ["20 tok/s", "40% 5h", "·", "10% 7d", "·", "50% 30d"]);
  go.monthly.percent = 80;
  tree();
  assert.equal(nodes().find((n) => n.children[0] === "80% 30d").props.color, "status-warning");
  t.mock.timers.tick(6 * 170);
  go.monthly.percent = 50;
  // Quota can be switched off from settings.
  assert.deepEqual(show(), ["20 tok/s", "40% 5h", "·", "10% 7d", "·", "50% 30d"]);
  h.stores.get("settings").Set({ ...h.stores.get("settings").Get(), quota: false });
  assert.deepEqual(show(), ["20 tok/s"]);
  shared.model.providerId = "anthropic";
  assert.deepEqual(show(), ["20 tok/s"]);
  h.dispose();
});

test("chart clicks select hourly intervals and show chronological step statistics", (t) => {
  const now = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now });
  const h = createHarness();
  h.stores.get("samples").Set([20, 30, 10, 40].map((tokens, i) => ({
    t: now - [2000, 1000, 3000, 4000][i], tokens, ms: 1000, model: "test-model",
  })));
  const panel = h.panels[0].render(h.view, { width: 440 });
  const chart = findNodes(panel, (n) => n.type === "canvas")[0].props;
  chart.onPointerDown({ nx: NaN });
  assert.equal(h.dialogCalls.length, 0);
  chart.onPointerDown({ nx: 1 });
  const call = h.dialogCalls[0];
  assert.equal(call.id, "interval");
  assert.equal(call.data.end - call.data.start, 3600000);
  const details = collectText(h.dialogs[0].render(h.view, call));
  assert.ok(details.includes("40 / 30 tok/s"));
  assert.ok(details.includes("10 / 40 tok/s"));
  assert.ok(details.includes("25 tok/s"));
  assert.ok(details.includes("40 tok/s"));
  assert.ok(details.includes("test-model"));
  chart.onPointerDown({ nx: 0 });
  assert.ok(collectText(h.dialogs[0].render(h.view, h.dialogCalls[1])).includes("No samples in this chart range."));
  findNodes(panel, (n) => n.props?.key === "tps-interval-details")[0].props.onPress();
  assert.equal(h.dialogCalls[2].data.end - h.dialogCalls[2].data.start, 48 * 3600000);
  h.dispose();
});

test("details dialog supports 5h and 24h chart ranges with a bounded maximum", (t) => {
  const hadTz = Object.prototype.hasOwnProperty.call(process.env, "TZ");
  const previousTz = process.env.TZ;
  process.env.TZ = "Europe/Madrid";
  let h = null;
  try {
    const T0 = new Date(2026, 11, 30, 10, 5, 0).getTime();
    t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: T0 });
    h = createHarness();
    const settings = h.stores.get("settings");
    h.stores.get("samples").Set([
      { t: T0 - 1000, tokens: 120, ms: 1000, model: "openai/gpt-6.3-astra", id: "r1" },
      { t: T0 - 2 * HOUR, tokens: 60, ms: 1000, model: "openai/gpt-6.3-astra", id: "r2" },
    ]);
    const panel = () => h.panels[0].render(h.view, { sessionId: "ses_1", width: 440, placement: "side", height: 600 });
    const dialog = h.dialogs.find((d) => d.id === "interval");
    const openDetails = () => {
      findNodes(panel(), (n) => n.props?.key === "tps-interval-details")[0].props.onPress();
      return h.dialogCalls[h.dialogCalls.length - 1];
    };

    settings.Set({ ...settings.Get(), interval: 18000 });
    let call = openDetails();
    assert.equal(call.data.end - call.data.start, 48 * 5 * HOUR);
    let tree = dialog.render(h.view, call);
    assert.ok(tree);
    let text = collectText(tree).join("\n");
    assert.ok(text.includes("gpt-6.3-astra"));
    assert.ok(text.includes("90 tok/s"));

    settings.Set({ ...settings.Get(), interval: 86400 });
    call = openDetails();
    assert.equal(call.data.end - call.data.start, 48 * 24 * HOUR);
    tree = dialog.render(h.view, call);
    assert.ok(tree);
    text = collectText(tree).join("\n");
    assert.ok(text.includes("gpt-6.3-astra"));
    assert.ok(text.includes("90 tok/s"));

    const day = 86400000;
    const end = T0 - 1000;
    assert.ok(dialog.render(h.view, { data: { start: end - 49 * day, end } }));
    assert.equal(dialog.render(h.view, { data: { start: end - 49 * day - 1, end } }), null);
    assert.equal(dialog.render(h.view, { data: { start: end - 60 * day, end } }), null);
    assert.equal(dialog.render(h.view, { data: { start: end, end } }), null);
    assert.equal(dialog.render(h.view, { data: { start: end, end: end - 1 } }), null);
    assert.equal(dialog.render(h.view, { data: { start: "bad", end } }), null);
  } finally {
    if (h) h.dispose();
    if (hadTz) process.env.TZ = previousTz;
    else delete process.env.TZ;
  }
});

test("24h details dialog accepts the extra hour of a DST fall-back range", (t) => {
  const hadTz = Object.prototype.hasOwnProperty.call(process.env, "TZ");
  const previousTz = process.env.TZ;
  process.env.TZ = "Europe/Madrid";
  let h = null;
  try {
    const T0 = new Date(2026, 9, 25, 0, 30, 0).getTime();
    t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: T0 });
    h = createHarness();
    const settings = h.stores.get("settings");
    settings.Set({ ...settings.Get(), interval: 86400 });
    h.stores.get("samples").Set([
      { t: T0 - 1000, tokens: 90, ms: 1000, model: "openai/gpt-6.3-astra", id: "dst" },
    ]);
    const panel = h.panels[0].render(h.view, { sessionId: "ses_1", width: 440, placement: "side", height: 600 });
    findNodes(panel, (n) => n.props?.key === "tps-interval-details")[0].props.onPress();
    const call = h.dialogCalls[h.dialogCalls.length - 1];
    assert.equal(call.data.end - call.data.start, 48 * 24 * HOUR + HOUR);
    const dialog = h.dialogs.find((d) => d.id === "interval");
    const text = collectText(dialog.render(h.view, call)).join("\n");
    assert.ok(text.includes("gpt-6.3-astra"));
    assert.ok(text.includes("90 tok/s"));
  } finally {
    if (h) h.dispose();
    if (hadTz) process.env.TZ = previousTz;
    else delete process.env.TZ;
  }
});

test("inline mode moves quota beside live tok/s and clears the prompt", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const go = {
    rolling: { percent: 40, limited: false, resetsAt: T0 + 60000 },
    weekly: { percent: 82, limited: false, resetsAt: T0 + 86400000 },
    monthly: { percent: 50, limited: false, resetsAt: T0 + 2592000000 },
  };
  let reads = 0;
  const shared = {
    model: { providerId: "opencode-go" },
    resource() { reads++; return { status: "ready", json: { data: { go } } }; },
  };
  const h = withInline(createHarness(shared));
  startStep(h, { started: T0 });
  t.mock.timers.tick(1000);
  firstToken(h, { ts: T0 + 1000 });
  t.mock.timers.tick(500);
  h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: "msg_1", delta: "12345678" });
  assert.equal(toolbarSlot(h).render(h.view, { sessionId: "ses_1", server: "local" }), null);
  const node = h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "msg_1", completed: false });
  assert.ok(reads > 0);
  assert.equal(node.type, "row");
  assert.deepEqual(collectText(node), ["40% 5h", " · ", "82% 7d", " · ", "50% 30d", " · ", "~4 tok/s"]);
  const weekly = findNodes(node, (n) => n.type === "text" && n.children[0] === "82% 7d")[0];
  assert.equal(weekly.props.color, "status-warning");
  // Inline line clicks no longer pin; disabling quota leaves just the live line.
  h.stores.get("settings").Set({ ...h.stores.get("settings").Get(), quota: false });
  const plain = h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "msg_1", completed: false });
  assert.equal(plain.type, "text");
  assert.deepEqual(collectText(plain), ["~4 tok/s"]);
  h.dispose();
});

test("pill capsule uses prompt quota colors, faint separators and opens the detail popover", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const go = {
    rolling: { percent: 40, limited: false, resetsAt: T0 + 60000 },
    weekly: { percent: 82, limited: false, resetsAt: T0 + 86400000 },
    monthly: { percent: 50, limited: false, resetsAt: T0 + 2592000000 },
  };
  const shared = {
    model: { providerId: "opencode-go" },
    resource() { return { status: "ready", json: { data: { go } } }; },
  };
  const h = createHarness(shared);
  const settings = h.stores.get("settings");
  settings.Set({ ...settings.Get(), inline: false, pill: true });
  finishStep(h, t, {}, 50, 1000);
  const slotTree = capsuleTree(h, "ses_1");
  assert.equal(slotTree.props.key, "tps-pill-slot");
  assert.equal(slotTree.props.h, 0);
  const pillRow = findNodes(slotTree, (n) => n.props?.key === "tps-pill-row")[0];
  assert.ok(pillRow);
  assert.deepEqual(pillRow.props.pin, { left: 0, bottom: 2 });
  const capsule = capsuleNode(h, "ses_1");
  assert.ok(capsule);
  assert.equal(capsule.props.role, "button");
  assert.equal(capsule.props.fill, "surface-1");
  assert.equal(capsule.props.radius, 16);
  assert.equal(capsule.props.border, "border-weak");
  assert.equal(capsule.props.gap, 10);
  assert.deepEqual(pillTexts(capsule).map(norm), ["~50.0 tok/s", "40% 5h", "82% 7d", "50% 30d"]);
  const allText = collectText(capsule);
  assert.deepEqual(allText, ["~50.0 tok/s", "40% 5h", " · ", "82% 7d", " · ", "50% 30d"]);
  assert.ok(!norm(allText[1]).startsWith("·"), "quota has no leading separator");
  const quotaRow = findNodes(capsule, (n) => n.type === "row" && n.props.gap === 0)[0];
  assert.ok(quotaRow);
  assert.equal(quotaRow.children.length, 5);
  const texts = findNodes(capsule, (n) => n.type === "text");
  const short = texts.find((n) => n.children[0] === "40% 5h");
  const week = texts.find((n) => n.children[0] === "82% 7d");
  const month = texts.find((n) => n.children[0] === "50% 30d");
  const separators = texts.filter((n) => n.children[0] === " · ");
  assert.equal(short.props.color, "text-weaker");
  assert.equal(week.props.color, "status-warning");
  assert.equal(month.props.color, "text-weaker");
  assert.equal(separators.length, 2);
  assert.ok(separators.every((n) => n.props.color === "text-faint"));
  // The capsule opens the detail popover anchored to itself.
  capsule.props.onPress();
  assert.equal(h.popoverCalls.length, 1);
  assert.equal(h.popoverCalls[0].id, "pill-details");
  assert.equal(h.popoverCalls[0].anchorKey, "tps-pill-capsule");
  assert.equal(h.popoverCalls[0].data.sessionId, "ses_1");
  const menu = pillPopoverTree(h, "ses_1");
  assert.equal(menu.props.fill, "surface-1");
  assert.equal(menu.props.radius, 10);
  assert.equal(menu.props.shadow, "floating");
  const menuTextValue = collectText(menu).join("\n");
  assert.match(menuTextValue, /Subscription quota/);
  assert.match(menuTextValue, /40% 5h/);
  assert.match(menuTextValue, /82% 7d/);
  assert.match(menuTextValue, /50% 30d/);
  assert.ok(findNodes(menu, (n) => n.type === "text" && n.children[0] === "82% 7d" && n.props.color === "status-warning").length);
  // Exhausted turns red; the toggle removes quota from capsule and popover.
  go.weekly.percent = 100;
  const redCapsule = capsuleNode(h, "ses_1");
  const redWeek = findNodes(redCapsule, (n) => n.type === "text" && n.children[0] === "100% 7d")[0];
  assert.equal(redWeek.props.color, "status-danger");
  settings.Set({ ...settings.Get(), quota: false });
  assert.deepEqual(pillTexts(capsuleNode(h, "ses_1")).map(norm), ["~50.0 tok/s"]);
  assert.doesNotMatch(pillPopoverText(h, "ses_1"), /Subscription quota/);
  h.dispose();
});

test("pill slot stays zero-height when hidden so live speed does not shift the composer", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
  h.stores.get("settings").Set({ ...h.stores.get("settings").Get(), pill: true });
  const hiddenSlot = capsuleTree(h, "ses_1");
  assert.ok(hiddenSlot);
  assert.equal(hiddenSlot.props.key, "tps-pill-slot");
  assert.equal(hiddenSlot.props.h, 0);
  assert.equal(capsuleNode(h, "ses_1"), null);
  finishStep(h, t, {}, 50, 1000);
  const visibleSlot = capsuleTree(h, "ses_1");
  assert.equal(visibleSlot.props.key, "tps-pill-slot");
  assert.equal(visibleSlot.props.h, 0);
  const pillRow = findNodes(visibleSlot, (n) => n.props?.key === "tps-pill-row")[0];
  assert.ok(pillRow);
  assert.deepEqual(pillRow.props.pin, { left: 0, bottom: 2 });
  const capsule = capsuleNode(h, "ses_1");
  assert.ok(capsule);
  assert.deepEqual(pillTexts(capsule).map(norm), ["~50.0 tok/s"]);
  h.dispose();
});

test("model and interval rows expand provider and range details with an L connector", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: T0 });
  const h = createHarness();
  h.stores.get("samples").Set([
    { t: T0 - 1000, tokens: 20, ms: 1000, model: "anthropic/claude-opus-5.5", id: "a" },
    { t: T0 - 2000, tokens: 40, ms: 1000, model: "openai/gpt-5", id: "b" },
  ]);
  const render = () => h.panels[0].render(h.view, { sessionId: "ses_1", width: 440, placement: "side" });
  let tree = render();
  let text = collectText(tree);
  assert.ok(text.includes("claude-opus-5.5"));
  assert.ok(text.includes("gpt-5"));
  assert.ok(!text.includes("anthropic/claude-opus-5.5"));
  assert.ok(!text.includes("openai/gpt-5"));
  const modelRow = findNodes(tree, (n) => n.type === "row" && n.props.role === "button" && /claude-opus-5\.5/.test(n.props.label || ""))[0];
  assert.ok(modelRow);
  assert.equal(findNodes(modelRow, (n) => n.type === "icon").length, 0);
  modelRow.props.onPress();
  tree = render();
  text = collectText(tree);
  assert.ok(text.includes("Provider: anthropic"));
  assert.ok(!text.includes("Provider: openai"));
  assert.equal(findNodes(tree, (n) => n.type === "canvas" && n.props.key === "tps-detail-branch").length, 1);
  const branch = findNodes(tree, (n) => n.type === "canvas" && n.props.key === "tps-detail-branch")[0];
  assert.match(branch.props.shapes[0].d, /^M /);
  assert.equal(branch.props.shapes[0].kind, "path");
  // Expand an interval item to show its range details.
  const intervalRow = findNodes(tree, (n) => n.type === "row" && n.props.role === "button" && /Show details/.test(n.props.label || "") && !/claude|gpt|Compactions/.test(n.props.label || ""))[0];
  assert.ok(intervalRow);
  intervalRow.props.onPress();
  tree = render();
  text = collectText(tree);
  assert.ok(text.some((line) => line.startsWith("First / last:")));
  assert.ok(text.some((line) => line.startsWith("Low / high:")));
  assert.equal(findNodes(tree, (n) => n.type === "canvas" && n.props.key === "tps-detail-branch").length, 2);
  // Collapsing the model hides its provider again.
  findNodes(tree, (n) => n.type === "row" && n.props.role === "button" && /claude-opus-5\.5/.test(n.props.label || ""))[0].props.onPress();
  assert.ok(!collectText(render()).includes("Provider: anthropic"));
  h.dispose();
});

test("exposes all six chart intervals and applies each bucket size", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
  const settings = h.stores.get("settings");
  const page = h.settingsPages[0].render(h.view, {});
  const seg = findNodes(page, (n) => n.type === "segmented" && n.props.key === "tps-history-interval-segmented")[0];
  assert.deepEqual(seg.props.items.map((i) => i.id), ["60", "300", "1800", "3600", "18000", "86400"]);
  assert.deepEqual(seg.props.items.map((i) => i.label), ["1min", "5min", "30min", "1h", "5h", "24h"]);
  h.stores.get("samples").Set([
    { t: T0 - 50 * 60000, tokens: 10, ms: 1000, model: "m", id: "old" },
    { t: T0, tokens: 20, ms: 1000, model: "m", id: "now" },
  ]);
  const render = () => h.panels[0].render(h.view, { width: 440 });
  for (const seconds of ["60", "300", "1800", "3600", "18000", "86400"]) {
    const panel = render();
    findNodes(panel, (n) => n.type === "segmented" && n.props.key === "tps-history-panel-interval")[0].props.onChange({ value: seconds });
    assert.equal(String(settings.Get().interval), seconds);
    const next = render();
    const chart = findNodes(next, (n) => n.type === "canvas" && n.props.key === "tps-history-chart")[0];
    assert.ok(chart, `missing chart for ${seconds}`);
    assert.ok(chart.props.shapes.length < 2048);
    assert.equal(findNodes(next, (n) => n.type === "segmented" && n.props.key === "tps-history-panel-interval").length, 1);
    assert.equal(findNodes(next, (n) => n.type === "segmented" && n.props.key === "tps-history-panel-interval-bottom").length, 0);
    assert.equal(findNodes(next, (n) => n.type === "text" && n.children[0] === "Chart interval").length, 1);
  }
  // At 1min the 50-minute-old sample falls outside the 48-bucket view; at 5min it is included.
  settings.Set({ ...settings.Get(), interval: 60 });
  const one = render();
  const chart = findNodes(one, (n) => n.type === "canvas" && n.props.key === "tps-history-chart")[0].props;
  chart.onPointerDown({ nx: 0.9999 });
  assert.equal(h.dialogCalls.at(-1).data.end - h.dialogCalls.at(-1).data.start, 60000);
  const details = collectText(h.dialogs[0].render(h.view, h.dialogCalls.at(-1)));
  assert.ok(details.includes("1 step"));
  assert.ok(details.includes("20 tok/s"));
  assert.ok(!details.includes("10 tok/s"));
  h.dispose();
});

test("records completed compactions with expandable history details", async (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const shared = {};
  const h = createHarness(shared);
  const h2 = createHarness(shared);
  finishStep(h, t, {}, 50, 1000);
  const event = {
    sessionID: "ses_1", reason: "auto",
    tokens: { input: 1200, output: 150, reasoning: 30, cache: { read: 100, write: 0 } },
    cost: 0.0123, model: { providerID: "opencode-go", id: "deepseek-v4.1-flash" },
  };
  h.emit("session.compaction.ended", event);
  h2.emit("session.compaction.ended", event);
  h.emit("session.compaction.failed", { ...event, reason: "auto" });
  let panel = h.panels[0].render(h.view, { width: 440 });
  let text = collectText(panel);
  assert.ok(text.includes("Compactions"));
  assert.equal(h.stores.get("compactions").Get().count, 1);
  assert.equal(h.stores.get("compactions").Get().auto, 1);
  const row = findNodes(panel, (n) => n.type === "row" && n.props.role === "button" && n.props.label === "Show details for Compactions")[0];
  assert.ok(row);
  row.props.onPress();
  panel = h.panels[0].render(h.view, { width: 440 });
  text = collectText(panel);
  assert.ok(text.includes("1 automatic · 0 manual"));
  assert.ok(text.some((line) => line.startsWith("Last compaction:")));
  assert.ok(text.some((line) => line.includes("deepseek-v4.1-flash")));
  assert.ok(text.includes("Tokens used: 1,380"));
  assert.ok(text.includes("Cost: $0.0123"));
  // A second distinct manual compaction accumulates counts and details.
  h.emit("session.compaction.ended", {
    sessionID: "ses_1", reason: "manual",
    tokens: { input: 500, output: 50, reasoning: 0, cache: { read: 0, write: 0 } },
    cost: 0.005, model: { providerID: "openai", id: "gpt-5" },
  });
  panel = h.panels[0].render(h.view, { width: 440 });
  text = collectText(panel);
  assert.ok(text.includes("1 automatic · 1 manual"));
  assert.ok(text.includes("Tokens used: 1,930"));
  // Clear history resets samples, averages and compaction totals.
  h.setDialogAnswer(true);
  const clear = findNodes(panel, (n) => n.type === "button" && n.props.text === "Clear history")[0];
  await clear.props.onPress();
  assert.equal(h.stores.get("compactions").Get().count, 0);
  panel = h.panels[0].render(h.view, { width: 440 });
  assert.match(collectText(panel).join("\n"), /No samples yet/);
  h.dispose();
  h2.dispose();
});

test("Go without Console meters never requests provider settings or external HTTP", (t) => {
  const calls = [];
  const h = createHarness({
    model: { providerId: "opencode-go" },
    resource(path) {
      calls.push(path);
      return { status: "ready", json: { data: null } };
    },
  });
  t.after(() => h.dispose());
  assert.equal(toolbarSlot(h).render(h.view, { sessionId: "ses_1" }), null);
  assert.deepEqual(calls, ["/api/experimental/usage/limits?location%5Bdirectory%5D=%2Fdemo%20project"]);
});

async function quotaHooks(emit) {
  const server = (await import("../server/index.mjs")).default;
  const hooks = new Map();
  await server.setup({
    rpc: { register: async (rpc) => {
      assert.deepEqual(rpc.methods, {});
      return { events: { emit: (name, data) => emit(`rpc.${rpc.id}.${name}`, data) } };
    } },
    session: { hook: async (name, fn, options) => hooks.set(`${options.providerID}:${name}`, fn) },
  });
  return async (providerID, payload) => {
    const transport = "frame" in payload ? "experimental.ws.receive" : "http.response";
    const hook = hooks.get(`${providerID}:${transport}`);
    assert.ok(hook, `${providerID} ${transport}`);
    await hook({ sessionID: "ses_1", model: { providerID }, ...payload });
  };
}

test("ChatGPT headers and Claude Agent step metadata reach the selected session without keys, bodies or persistence", async (t) => {
  const now = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now });
  const model = { providerId: "openai" };
  const h = createHarness({ model });
  t.after(() => h.dispose());
  const emitted = [];
  const observe = await quotaHooks((type, data) => {
    emitted.push(data);
    h.emit(type, data);
  });
  const show = (sessionId = "ses_1") => collectText(toolbarSlot(h).render(h.view, { sessionId }));
  const reset = (now + 60000) / 1000;
  const response = new Response("private response", { headers: {
    "x-codex-primary-used-percent": "0",
    "x-codex-primary-window-minutes": "300",
    "x-codex-primary-reset-at": String(reset),
    "x-codex-secondary-used-percent": "81",
    "x-codex-secondary-window-minutes": "10080",
    "x-codex-secondary-reset-at": String(reset + 3600),
    "x-private": "not for events",
  } });
  await observe("openai", { response });
  assert.equal(response.bodyUsed, false);
  assert.deepEqual(emitted, [{
    sessionID: "ses_1", providerID: "openai",
    short: { percent: 0, resetsAt: reset * 1000 }, week: { percent: 81, resetsAt: (reset + 3600) * 1000 },
  }]);
  assert.deepEqual(show(), ["0% 5h", "·", "81% 7d"]);
  assert.deepEqual(show("ses_2"), []);
  h.setActiveServer("other");
  assert.deepEqual(show(), []);
  h.setActiveServer("local");
  model.providerId = "claude-agent";
  assert.deepEqual(show(), []);
  h.emit("session.step.ended", {
    sessionID: "ses_1", assistantMessageID: "msg_claude",
    native: { "claude-agent": { rateLimit: {
      rateLimitType: "five_hour", status: "allowed", overageStatus: "rejected",
      unifiedWindows: {
        five_hour: { utilization: 0.35, resetsAt: reset },
        seven_day: { utilization: 1, resetsAt: reset + 3600 },
      },
    } } },
  });
  assert.deepEqual(show(), ["35% 5h", "·", "100% 7d"]);
  const settings = h.stores.get("settings");
  settings.Set({ ...settings.Get(), pill: true });
  assert.match(pillPopoverText(h, "ses_1"), /35% 5h/);
  assert.deepEqual(collectText(capsuleNode(h, "ses_1")), ["35% 5h", " · ", "100% 7d"]);
  settings.Set({ ...settings.Get(), pill: false });
  t.mock.timers.tick(60001);
  assert.deepEqual(show(), ["100% 7d"]);
  model.providerId = "openai";
  assert.deepEqual(show(), ["81% 7d"]);
  h.emit("credential.switched", {});
  assert.deepEqual(show(), []);
  for (const store of h.stores.values()) assert.doesNotMatch(JSON.stringify(store.Get()), /resetsAt|providerID/);
});

test("Claude Agent accepts zero and single windows, rejecting missing or invalid utilization", (t) => {
  const now = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now });
  const h = createHarness({ model: { providerId: "claude-agent" } });
  t.after(() => h.dispose());
  const resetsAt = now / 1000 + 300;
  const report = (rateLimit) => h.emit("session.step.ended", {
    sessionID: "ses_1", assistantMessageID: "msg_c", native: { "claude-agent": { rateLimit } },
  });
  const show = () => collectText(toolbarSlot(h).render(h.view, { sessionId: "ses_1" }));
  report({ rateLimitType: "five_hour", resetsAt, status: "allowed" });
  report({ unifiedWindows: { five_hour: { utilization: "0.7", resetsAt }, seven_day: { utilization: 2, resetsAt } } });
  assert.deepEqual(show(), []);
  report({ rateLimitType: "five_hour", status: "allowed", unifiedWindows: { five_hour: { utilization: 0, resetsAt } } });
  assert.deepEqual(show(), ["0% 5h"]);
  report({ rateLimitType: "seven_day", utilization: 0.52, resetsAt });
  assert.deepEqual(show(), ["0% 5h", "·", "52% 7d"]);
  h.emit("credential.switched", {});
  assert.deepEqual(show(), []);
});

test("Codex WebSocket reads only quota frames and labels a weekly-only primary by duration", async (t) => {
  const now = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now });
  const h = createHarness({ model: { providerId: "openai" } });
  t.after(() => h.dispose());
  const observe = await quotaHooks(h.emit);
  const primary = { used_percent: 67, window_minutes: 10080, reset_at: now / 1000 + 500 };
  const frame = JSON.stringify({ type: "codex.rate_limits", rate_limits: { primary } });
  await observe("openai", { frame });
  const show = () => collectText(toolbarSlot(h).render(h.view, { sessionId: "ses_1" }));
  assert.deepEqual(show(), ["67% 7d"]);
  withInline(h);
  startStep(h, { started: now });
  firstToken(h, { ts: now });
  t.mock.timers.tick(500);
  h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: "msg_1", delta: "abcdefgh" });
  const inline = () => collectText(h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "msg_1" }));
  assert.deepEqual(inline(), ["67% 7d", " · ", "~4 tok/s"]);
  h.stores.get("settings").Set({ ...h.stores.get("settings").Get(), quota: false });
  assert.deepEqual(inline(), ["~4 tok/s"]);
});

test("provider changes invalidate the cached toolbar and keep quota windows separate", (t) => {
  const now = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now });
  const picker = createSignal();
  const model = { providerId: "openai" };
  const h = createHarness({ model, picker });
  t.after(() => h.dispose());
  const emit = (fields) => h.emit("rpc.tps-stats.quota", { sessionID: "ses_1", providerID: "openai", ...fields });
  const show = () => collectText(toolbarSlot(h).render(h.view, { sessionId: "ses_1" }));
  emit({ short: { percent: 99.8, resetsAt: now + 60000 } });
  assert.deepEqual(show(), ["99% 5h"]);
  const before = toolbarSlot(h);
  model.providerId = "anthropic";
  picker.Fire();
  assert.notEqual(toolbarSlot(h), before);
  assert.deepEqual(show(), []);
  model.providerId = "openai";
  picker.Fire();
  assert.deepEqual(show(), ["99% 5h"]);
  h.emit("credential.updated", {});
  assert.deepEqual(show(), []);
});

test("bad windows, unrelated limits and broken event consumers cannot affect a response", async (t) => {
  const now = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now });
  const calls = [];
  const observe = await quotaHooks((...args) => { calls.push(args); throw Error("closed"); });
  const primary = { used_percent: 40, window_minutes: 300, reset_at: now / 1000 + 600 };
  const send = (window, extra) => observe("openai", { frame: JSON.stringify({
    type: "codex.rate_limits", rate_limits: { primary: window }, ...extra,
  }) });
  await observe("openai", { frame: '{"type":"codex.rate_limits"' });
  await send(primary, { type: "response.output_text.delta" });
  await send(primary, { metered_limit_name: "other" });
  for (const patch of [{ used_percent: null }, { used_percent: "" }, { used_percent: -1 }, { used_percent: 101 },
    { reset_at: now / 1000 }, { reset_at: now }, { window_minutes: 60 }]) {
    await send({ ...primary, ...patch });
  }
  await observe("openai", { response: { headers: new Headers({ "x-ratelimit-limit-requests": "1000" }) } });
  // Ordinary API rate limits do not represent subscription windows.
  assert.equal(calls.length, 0);
  await send(primary);
  assert.equal(calls.length, 1);
  const h = createHarness({ model: { providerId: "openai" } });
  t.after(() => h.dispose());
  const bad = { providerID: "openai", sessionID: "ses_1", short: { percent: 500, resetsAt: now + 1000 } };
  h.emit("rpc.tps-stats.quota", bad);
  h.emit("rpc.tps-stats.quota", { ...bad, short: { percent: 50, resetsAt: now - 1 } });
  assert.equal(toolbarSlot(h).render(h.view, { sessionId: "ses_1" }), null);
});

test("panel header shows context cache usage percent and used / model total", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const shared = { modelInfo: { contextLimit: 200000 } };
  const h = createHarness(shared);
  h.addSession({
    id: "ses_1", serverId: "local", version: 1, usageCreated: T0,
    usage: { input: 20000, cacheRead: 30000, cacheWrite: 5000, output: 0, reasoning: 0 },
    usageProviderId: "opencode-go", usageModelId: "deepseek-v4.1-flash",
  });
  h.stores.get("samples").Set([
    { t: T0 - 1000, tokens: 100, ms: 1000, model: "opencode-go/deepseek-v4.1-flash", id: "ctx" },
  ]);
  const render = () => h.panels[0].render(h.view, { sessionId: "ses_1", width: 440, placement: "side" });
  let tree = render();
  let text = collectText(tree);
  assert.ok(text.includes("Current session"));
  assert.ok(text.includes("28%"));
  assert.ok(text.includes("55k / 200k"));
  let row = findNodes(tree, (n) => n.type === "row" && n.props.key === "tps-context-usage")[0];
  assert.ok(row);
  assert.match(row.props.help, /Context used: 28% · 55,000 \/ 200,000 tokens/);
  assert.equal(findNodes(row, (n) => n.type === "progressCircle")[0].props.percentage, 28);
  // Session usage refreshes the percent and compact detail.
  const session = h.sessions.list[0];
  session.version = 2;
  session.usage = { input: 80000, cacheRead: 20000, cacheWrite: 0, output: 0, reasoning: 0 };
  session.usageCreated = T0 + 60000;
  h.sessions.changed.Fire();
  tree = render();
  text = collectText(tree);
  assert.ok(text.includes("50%"));
  assert.ok(text.includes("100k / 200k"));
  // Missing usage hides the indicator.
  session.version = 3;
  session.usage = undefined;
  h.sessions.changed.Fire();
  tree = render();
  assert.equal(findNodes(tree, (n) => n.props?.key === "tps-context-usage").length, 0);
  h.dispose();
});

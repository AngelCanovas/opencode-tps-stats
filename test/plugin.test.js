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
  const signals = [];
  const slots = [];
  const pills = [];
  const panels = [];
  const commands = [];
  const settingsPages = [];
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
        };
      }
      if (name === "Servers") {
        return { Current: () => activeServer, Changed: serversChanged };
      }
      if (name === "Sessions") {
        return {
          List: (options) => {
            if (shared.rejectWildcard && options && options.server === "*") return [];
            return sessions.list;
          },
          Get: (id) => sessions.list.find((session) => session.id === id && (!session.serverId || session.serverId === activeServer)) || null,
          Changed: sessions.changed,
        };
      }
      if (name === "I18n") return i18n;
      if (name === "Store") {
        return {
          Value: (key, fallback) => store(stores, key, fallback),
          Memory: (key, fallback) => store(memories, key, fallback),
        };
      }
      if (name === "Layout") {
        return {
          OpenPanel: (id) => opened.push(id),
          TogglePanel: (id) => toggled.push(id),
          Narrow: () => false,
        };
      }
      if (name === "Dialog") {
        return {
          ConfirmAsync: async (options) => {
            dialogCalls.push(options);
            return dialogAnswer;
          },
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
    AddPanel: (spec) => contribution(panels, spec),
    AddCommand: (spec) => contribution(commands, spec),
    AddSettingsPage: (spec) => contribution(settingsPages, spec),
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
    panels,
    commands,
    settingsPages,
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
  assert.equal(pkg.exports["./gui-experimental"], "./gui/plugin.toml");
  assert.match(toml, /^id = "tps-history"$/m);
  assert.match(toml, new RegExp(`^version = "${pkg.version.replace(/\./g, "\\.")}"$`, "m"));
  assert.match(toml, /^contract = "1\.22"$/m);
  assert.match(toml, /name = "samples"/);
  assert.match(toml, /name = "settings"/);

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
  assert.equal(h.slots.length, 1);
  assert.equal(h.slots[0].at, "session.message.footer");
  assert.equal(h.pills.length, 2);
  assert.deepEqual(h.pills.map((pill) => pill.id), ["speed", "subagents"]);
  assert.equal(h.panels.length, 1);
  assert.equal(h.panels[0].id, "main");
  assert.equal(h.panels[0].title, "Speed");
  assert.equal(h.panels[0].launcher, true);
  assert.deepEqual(h.panels[0].mobile, { title: "Speed", order: 60, kind: "menu", icon: "clock" });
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
  assert.equal(h.settingsPages[0].entries.length, 6);
  assert.ok(h.subs.every((sub) => sub.options && sub.options.server === "*"));
  h.dispose();
});

test("re-registers localized titles and formats numbers per locale", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
  h.i18n.setLocale("es");
  assert.equal(h.panels[0].title, "Velocidad");
  assert.equal(h.commands[0].title, "Mostrar u ocultar el panel Velocidad");
  assert.equal(h.settingsPages[0].title, "TPS History");

  startStep(h);
  t.mock.timers.tick(1000);
  firstToken(h);
  t.mock.timers.tick(500);
  h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: "msg_1", delta: "123456789" });
  const inline = h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "msg_1", completed: false });
  assert.deepEqual(collectText(inline), ["~4,5 tok/s"]);
  assert.match(inline.props.help, /Estimado/);

  h.i18n.setLocale("ja");
  assert.equal(h.panels[0].title, "速度");
  const jp = h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "msg_1", completed: false });
  assert.deepEqual(collectText(jp), ["~4.5 tok/s"]);
  h.dispose();
});

test("shows a live estimate, throttles redraws, expires when stale and falls back", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
  const slot = h.slots[0];
  const pill = h.pills[0];
  const sessions = { sessionId: "ses_1", messageId: "msg_1" };

  assert.equal(pill.show({ sessionId: "ses_other" }), null);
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

  const livePill = pill.show({ sessionId: "ses_1" });
  assert.match(livePill.label, /^~[\d.,]+ tok\/s$/);
  assert.equal(livePill.rows.find((row) => row.id === "model").detail, "openai/gpt-6.3-astra");
  livePill.rows.find((row) => row.id === "panel").run();
  assert.deepEqual(h.opened, ["main"]);

  // Stale after LIVE_STALE_MS without deltas: the estimate disappears and no history exists.
  t.mock.timers.tick(5000);
  assert.equal(slot.render(h.view, { ...sessions, completed: false }), null);
  assert.equal(pill.show({ sessionId: "ses_1" }), null);
  h.dispose();
});

test("uses a rolling two-second window so slowdowns show up immediately", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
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
  const h = createHarness();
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
  const pill = h.pills[0];
  const avgPill = pill.show({ sessionId: "ses_1" });
  assert.equal(avgPill.label, "50.6 tok/s avg");
  assert.equal(avgPill.rows.find((row) => row.id === "hour").detail, "50.6 tok/s (2 steps)");
  assert.equal(avgPill.rows.find((row) => row.id === "peak").detail, "100 tok/s");

  const tree = panel.render(h.view, { sessionId: "ses_1", width: 440, placement: "side" });
  const text = collectText(tree).join("\n");
  assert.match(text, /Recorded history/);
  assert.match(text, /Last 2,000 steps/);
  assert.match(text, /50\.6 tok\/s/);
  assert.match(text, /2 steps · 3,040 tok/);
  assert.match(text, /1 step · 100 tok/);
  assert.match(text, /By model/);
  assert.match(text, /opencode-go\/deepseek/);
  assert.match(text, /Hourly average/);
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
  const b = createHarness(shared);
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
  const pill = b.pills[0].show({ sessionId: "ses_1" });
  assert.doesNotMatch(pill.label, /2 steps/);
  assert.equal(pill.rows.find((row) => row.id === "hour").detail, "125 tok/s (1 step)");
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

test("settings page updates inline, pill and window options", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
  const page = h.settingsPages[0];
  const settings = h.stores.get("settings");

  let tree = page.render(h.view, {});
  const entries = page.entries.map((entry) => entry.id);
  const rowIds = findNodes(tree, (node) => node.type === "settingsRow").map((node) => node.props.id);
  assert.deepEqual(rowIds, entries);

  const switches = findNodes(tree, (node) => node.type === "switch");
  assert.equal(switches.length, 3);
  switches[0].props.onChange({ checked: false });
  assert.equal(settings.Get().inline, false);
  switches[1].props.onChange({ checked: false });
  assert.equal(settings.Get().pill, false);
  switches[2].props.onChange({ checked: false });
  assert.equal(settings.Get().subagents, false);
  switches[2].props.onChange({ checked: true });
  assert.equal(settings.Get().subagents, true);

  const segmented = findNodes(tree, (node) => node.type === "segmented" && node.props.key === "tps-history-window-segmented")[0];
  assert.equal(segmented.props.value, "12");
  segmented.props.onChange({ value: "24" });
  assert.equal(settings.Get().windowHours, 24);
  segmented.props.onChange({ value: "999" });
  assert.equal(settings.Get().windowHours, 24);
  const liveSegmented = findNodes(tree, (node) => node.type === "segmented" && node.props.key === "tps-history-live-segmented")[0];
  assert.equal(liveSegmented.props.value, "2");
  liveSegmented.props.onChange({ value: "1" });
  assert.equal(settings.Get().liveSeconds, 1);
  liveSegmented.props.onChange({ value: "9" });
  assert.equal(settings.Get().liveSeconds, 1);

  // Inline line hidden while off.
  startStep(h, { started: T0 });
  t.mock.timers.tick(500);
  firstToken(h, { ts: T0 + 500 });
  t.mock.timers.tick(300);
  h.emit("session.text.delta", { sessionID: "ses_1", assistantMessageID: "msg_1", delta: "12345678" });
  assert.equal(h.slots[0].render(h.view, { sessionId: "ses_1", messageId: "msg_1", completed: false }), null);
  assert.equal(h.pills[0].show({ sessionId: "ses_1" }), null);

  t.mock.timers.tick(200);
  streamed(h, { ts: T0 + 1000 });
  ended(h, { output: 100, reasoning: 0 });
  tree = h.panels[0].render(h.view, { sessionId: "ses_1", width: 440, placement: "side" });
  const bars = findNodes(tree, (node) => node.type === "box" && typeof node.props.help === "string");
  assert.equal(bars.length, 24);
  h.dispose();
});

test("configures inline, pills, subagents and windows directly from the Speed panel", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
  const settings = h.stores.get("settings");
  const panel = () => h.panels[0].render(h.view, { sessionId: "ses_1", width: 440, placement: "side" });

  let tree = panel();
  const switches = findNodes(tree, (node) => node.type === "switch");
  assert.equal(switches.length, 3);
  switches[0].props.onChange({ checked: false });
  assert.equal(settings.Get().inline, false);
  switches[1].props.onChange({ checked: false });
  assert.equal(settings.Get().pill, false);
  switches[2].props.onChange({ checked: false });
  assert.equal(settings.Get().subagents, false);
  const live = findNodes(tree, (node) => node.type === "segmented" && node.props.key === "tps-history-panel-live")[0];
  live.props.onChange({ value: "3" });
  assert.equal(settings.Get().liveSeconds, 3);
  const history = findNodes(tree, (node) => node.type === "segmented" && node.props.key === "tps-history-panel-window")[0];
  history.props.onChange({ value: "48" });
  assert.equal(settings.Get().windowHours, 48);
  history.props.onChange({ value: "99" });
  assert.equal(settings.Get().windowHours, 48);

  tree = panel();
  const again = findNodes(tree, (node) => node.type === "switch");
  assert.deepEqual(again.map((node) => node.props.checked), [false, false, false]);
  assert.equal(findNodes(tree, (node) => node.type === "segmented" && node.props.key === "tps-history-panel-live")[0].props.value, "3");
  assert.equal(findNodes(tree, (node) => node.type === "segmented" && node.props.key === "tps-history-panel-window")[0].props.value, "48");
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
  const h = createHarness();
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
    const labels = findNodes(tree, (node) =>
      node.type === "row" &&
      node.children.length === 3 &&
      node.children[0].type === "text" &&
      /^\d{2}:00( UTC[+-]\d{2}:\d{2})?$/.test(String(node.children[0].children[0])))
      .map((node) => String(node.children[0].children[0]));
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
  const h = createHarness();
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
  assert.equal(slot.render(h.view, { sessionId: "ses_1", messageId: "msg_1", completed: false }).children[0], "~5 tok/s");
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
  const h = createHarness();
  const rootSlot = h.slots[0];
  const rootPill = h.pills[0];
  const panel = h.panels[0];

  h.emit("session.created", { sessionID: "sub_1", parentID: "ses_1" });
  // Grandchild discovered through Sessions.List rather than session.created.
  h.addSession({ id: "sub_1", parentId: "ses_1", serverId: "local", title: "Researcher" });
  h.addSession({ id: "sub_2", parentId: "sub_1", serverId: "local", title: "Coder" });

  const subModel = { providerID: "opencode-go", id: "deepseek-v4.1-flash" };
  startStep(h, { sessionID: "sub_1", msg: "submsg_1", started: T0, model: subModel });
  t.mock.timers.tick(1000);
  firstToken(h, { sessionID: "sub_1", msg: "submsg_1", ts: T0 + 1000 });
  t.mock.timers.tick(500);
  h.emit("session.text.delta", { sessionID: "sub_1", assistantMessageID: "submsg_1", delta: "12345678" });

  const inline = rootSlot.render(h.view, { sessionId: "ses_1", messageId: "root_msg", completed: false });
  assert.deepEqual(collectText(inline), ["~4 tok/s · 1 subagent"]);
  const pill = rootPill.show({ sessionId: "ses_1" });
  assert.match(pill.label, /^~4 tok\/s$/);
  assert.equal(pill.rows.find((row) => row.id === "live").detail, "4 tok/s");
  assert.equal(pill.rows.find((row) => row.id === "model").detail, "opencode-go/deepseek-v4.1-flash");
  assert.equal(pill.rows.find((row) => row.id === "subagents").detail, "1");

  const subPill = h.pills[1];
  const single = subPill.show({ sessionId: "ses_1" });
  assert.equal(single.label, "1 subagent · ~4 tok/s");
  assert.equal(single.icon, "branch-out");
  assert.deepEqual(single.rows, [{ id: "sub_1", label: "Researcher", detail: "~4 tok/s" }]);
  assert.equal(subPill.show({ sessionId: "ses_other" }), null);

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
  const both = subPill.show({ sessionId: "ses_1" });
  assert.equal(both.label, "2 subagents · ~10 tok/s");
  assert.deepEqual(both.rows.map((row) => [row.label, row.detail]), [
    ["Researcher", "~4 tok/s"],
    ["Coder", "~12 tok/s"],
  ]);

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
  const h = createHarness();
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
  assert.ok(h.pills[0].show({ sessionId: "ses_1" }));
  streamed(h, { sessionID: "sub_off", msg: "submsg_on", ts: T0 + 3500 });
  ended(h, { output: 25, reasoning: 0 }, { sessionID: "sub_off", msg: "submsg_on" });
  assert.equal(h.stores.get("samples").Get().length, 2);
  h.dispose();
});

test("re-arms stale expiry after a slow first token and resumed streaming", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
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

test("labels 48-hour windows with the date and keeps all 48 buckets distinct", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
  const tree = h.settingsPages[0].render(h.view, {});
  findNodes(tree, (node) => node.type === "segmented" && node.props.key === "tps-history-window-segmented")[0].props.onChange({ value: "48" });
  assert.equal(h.stores.get("settings").Get().windowHours, 48);
  const offset = new Date(T0).getTimezoneOffset() * 60000;
  const local = T0 - offset;
  const hourStart = local - (((local % HOUR) + HOUR) % HOUR) + offset;
  const seeded = [];
  for (let i = 0; i < 48; i++) {
    seeded.push({ t: hourStart - i * HOUR + 60000, tokens: 100 + i, ms: 1000, model: "openai/gpt-6.3-astra", id: `h${i}` });
  }
  h.stores.get("samples").Set(seeded);
  const panel = h.panels[0].render(h.view, { sessionId: "ses_1", width: 440, placement: "side", height: 600 });
  const labels = findNodes(panel, (node) =>
    node.type === "row" &&
    node.children.length === 3 &&
    node.children[0].type === "text" &&
    /^(?:\S+ \d{1,2} )?\d{2}:00( UTC[+-]\d{2}:\d{2})?$/.test(String(node.children[0].children[0])))
    .map((node) => String(node.children[0].children[0]));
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
        h.stores.get("samples").Set([
          { t: T0, tokens: 100, ms: 1000, model: "openai/gpt-6.3-astra", id: "tz1" },
        ]);
        const tree = h.panels[0].render(h.view, { sessionId: "ses_1", width: 440, placement: "side", height: 600 });
        const labels = findNodes(tree, (node) =>
          node.type === "row" &&
          node.children.length === 3 &&
          node.children[0].type === "text" &&
          /^\d{2}:00( UTC[+-]\d{2}:\d{2})?$/.test(String(node.children[0].children[0])))
          .map((node) => String(node.children[0].children[0]));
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
  const h = createHarness({ rejectWildcard: true });
  assert.equal(h.slots.length, 1);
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
  const h = createHarness();
  h.setActiveServer("srvA");
  h.emit("session.created", { sessionID: "ses_same", parentID: "parent_1" }, { serverId: "srvB" });
  startStep(h, { started: T0, sessionID: "ses_same", msg: "msg_b", serverId: "srvB" });
  t.mock.timers.tick(1000);
  firstToken(h, { sessionID: "ses_same", msg: "msg_b", ts: T0 + 1000, serverId: "srvB" });
  t.mock.timers.tick(500);
  h.emit("session.text.delta", { sessionID: "ses_same", assistantMessageID: "msg_b", delta: "12345678" }, { serverId: "srvB" });
  assert.equal(h.slots[0].render(h.view, { sessionId: "ses_same", messageId: "msg_b", completed: false }), null);
  assert.equal(h.pills[0].show({ sessionId: "ses_same" }), null);
  h.dispose();
});

test("withdraws every contribution and stops timers on dispose", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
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
  assert.deepEqual(new Set(h.withdrawing), new Set(["live-tps", "speed", "subagents", "main", "toggle", "settings"]));
  t.mock.timers.tick(2 * HOUR);
  assert.equal(h.subs.length, 0);
});

test("remote-origin fallback lists existing descendants without session.created", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness({ rejectWildcard: true });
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
  const pill = h.pills[1].show({ sessionId: "ses_root" });
  assert.equal(pill.label, "1 subagent · ~4 tok/s");
  assert.equal(pill.rows[0].label, "Existing");
  h.dispose();
});

test("streaming descendants win over 128 inactive siblings in large families", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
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
  assert.equal(h.pills[1].show({ sessionId: "ses_root" }).label, "1 subagent · ~4 tok/s");
  h.dispose();
});

test("invalidates memoized inline and panel views when the active server changes", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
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

test("failed steps clear live state and do not enter history", (t) => {
  const T0 = makeT0();
  t.mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: T0 });
  const h = createHarness();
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

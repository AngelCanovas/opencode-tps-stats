// Token speed for OpenCode Desktop.
// Live estimates use text/reasoning deltas. History uses provider counts and
// server timestamps, following OpenCode's session-turn timing rules.

const plugin = require("@opencode/plugin");
const ui = require("@opencode/ui");

const MAX_SAMPLES = 2000;
const MAX_SESSIONS = 256;
const CHARS_PER_TOKEN = 4;
const LIVE_STALE_MS = 4000;
const MAX_WINDOW_SAMPLES = 256;
const BURST_TPS = 3000;
const MIN_PEAK_MS = 250;
const MAX_TRACKERS = 64;
const MAX_ID_LENGTH = 256;
const MAX_SAMPLE_ID_LENGTH = 512;
const MAX_MODEL_LENGTH = 120;
const MAX_TOKENS_PER_STEP = 100000000;
const MAX_DURATION_MS = 86400000;
const MIN_TIME = 946684800000; // 2000-01-01T00:00:00Z
const MAX_FUTURE_MS = 300000;
const MAX_SERVER_SKEW_MS = 86400000;
const REDRAW_MS = 100;
const HOUR = 3600000;
const WINDOW_OPTIONS = [3, 6, 12, 24, 48];
const SECTIONS = ["history", "models", "hourly", "config"];
const LIVE_OPTIONS = [1, 2, 3];
const CHART_OPTIONS = ["bars", "line", "candles", "sparkline", "volume"];
const MAX_FAMILY = 128;
const MAX_PARENT_LINKS = 256;
const MAX_FAMILY_INDEX = 512;
const MAX_REASONING_PARTS = 64;
const OTHER_MODELS = "\u0000other";
const ZWSP = "\u200b";
const DIGIT_W = [0, -2.94, -0.32, -0.19, 0.17, -0.51, -0.16, -0.9, -0.18, -0.16];
const BLANK_W = -4.69;
const PAD_TARGET = 6.5;
const PAD_SPACES = [
  ["\u200a", 1.122], ["\u2009", 2.278], ["\u2006", 2.12],
  ["\u2005", 3.21], ["\u2000", 7.096], ["\u2007", 8.384],
];
const DEFAULT_SETTINGS = Object.freeze({
  inline: false, pill: false, windowHours: 12, subagents: true, liveSeconds: 2, minimal: true, displayVersion: 3, chartType: "bars",
});

// Match Context's tab_shared.js and tab_ledger.js.
const LINE = { size: 13, weight: "regular", lineHeight: 16, tracking: -0.04, color: "text-chrome" };
const SUB = { size: 12, weight: "regular", lineHeight: 16, tracking: -0.02, color: "text-muted" };
const MICRO = { size: 11, weight: "regular", lineHeight: 14, tracking: 0.02, color: "text-faint", tabular: true };
const CARD = { w: "full", radius: 6, fill: "bg-base", border: "border-base", borderWidth: 0.5 };

module.exports = plugin.defineWindow((ctx) => {
  const Server = ctx.GetService("Server");
  const Servers = ctx.GetService("Servers");
  const Composer = ctx.GetService("Composer");
  const Sessions = ctx.GetService("Sessions");
  const I18n = ctx.GetService("I18n");
  const Store = ctx.GetService("Store");
  const Layout = ctx.GetService("Layout");
  const Dialog = ctx.GetService("Dialog");
  const changed = ctx.CreateSignal();

  const samples = Store.Value("samples", []);
  const settings = Store.Value("settings", { ...DEFAULT_SETTINGS });
  const averages = Store.Value("averages", []);
  const seen = Store.Memory("seen", {});
  const live = new Map();
  let historyVersion;
  let history = [];
  let registrations = [];
  let redrawTimer = null;
  let lastRedraw = 0;
  const trackedParents = new Map();
  let childrenIndex = null;
  let parentIndex = null;
  let originScoped = false;

  let settingsCache = null;
  let settingsVersion = -1;
  function getSettings() {
    const version = settings.Version();
    if (settingsCache && version === settingsVersion) return settingsCache;
    const raw = settings.Get();
    const base = !raw || typeof raw !== "object" || Array.isArray(raw) ? DEFAULT_SETTINGS : raw;
    settingsCache = {
      collapsed: SECTIONS.filter((id) => Array.isArray(base.collapsed) && base.collapsed.includes(id)),
      inline: base.displayVersion === 3 && base.inline === true,
      // Older settings persisted both previous defaults even on unrelated edits.
      displayVersion: 3,
      pill: base.displayVersion === 3 && base.pill === true,
      windowHours: WINDOW_OPTIONS.includes(base.windowHours) ? base.windowHours : DEFAULT_SETTINGS.windowHours,
      subagents: base.subagents !== false,
      liveSeconds: LIVE_OPTIONS.includes(base.liveSeconds) ? base.liveSeconds : DEFAULT_SETTINGS.liveSeconds,
      minimal: base.displayVersion !== 3 || base.minimal !== false,
      chartType: CHART_OPTIONS.includes(base.chartType) ? base.chartType : DEFAULT_SETTINGS.chartType,
    };
    settingsVersion = version;
    return settingsCache;
  }

  function updateSettings(patch) {
    settings.Set({ ...getSettings(), ...patch });
    changed.Fire();
  }

  function cleanText(value, maxLength) {
    if (typeof value !== "string") return "";
    return value
      .replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
      .slice(0, maxLength);
  }

  function isId(value) {
    return typeof value === "string" && value.length > 0 && value.length <= MAX_ID_LENGTH;
  }

  function isServerTime(value) {
    return typeof value === "number" && Number.isFinite(value) && Number.isInteger(value) &&
      value >= MIN_TIME && value <= Date.now() + MAX_SERVER_SKEW_MS;
  }

  function sanitizeSample(x, now) {
    if (!x || typeof x !== "object" || Array.isArray(x)) return null;
    if (typeof x.t !== "number" || !Number.isInteger(x.t) || x.t < MIN_TIME || x.t > now + MAX_FUTURE_MS) return null;
    if (!Number.isSafeInteger(x.tokens) || x.tokens <= 0 || x.tokens > MAX_TOKENS_PER_STEP) return null;
    if (!Number.isFinite(x.ms) || x.ms <= 0 || x.ms > MAX_DURATION_MS) return null;
    if (x.model !== undefined && typeof x.model !== "string") return null;
    if (x.id !== undefined && (typeof x.id !== "string" || x.id.length === 0 || x.id.length > MAX_SAMPLE_ID_LENGTH)) return null;
    const ms = Math.max(1, Math.round(x.ms));
    const tps = x.tokens * 1000 / ms;
    if (!Number.isFinite(tps) || tps <= 0) return null;
    const out = { t: x.t, tps, model: cleanText(x.model || "", MAX_MODEL_LENGTH), tokens: x.tokens, ms };
    if (x.id !== undefined) out.id = cleanText(x.id, MAX_SAMPLE_ID_LENGTH);
    return out;
  }

  function readHistory() {
    const version = samples.Version();
    if (version !== historyVersion) {
      const now = Date.now();
      const data = samples.Get();
      const raw = Array.isArray(data)
        ? data.slice(-MAX_SAMPLES).map((x) => sanitizeSample(x, now)).filter(Boolean)
        : [];
      const ids = new Set();
      const out = [];
      // Deduplicate by step id, keeping the last copy when two windows wrote the same step.
      for (let i = raw.length - 1; i >= 0; i--) {
        const x = raw[i];
        if (x.id !== undefined) {
          if (ids.has(x.id)) continue;
          ids.add(x.id);
        }
        out.push(x);
      }
      out.reverse();
      history = out;
      historyVersion = version;
    }
    return history;
  }

  function pushSample(sample) {
    const now = Date.now();
    const clean = sanitizeSample(sample, now);
    if (!clean) return false;
    const base = readHistory();
    if (clean.id !== undefined && base.some((x) => x.id === clean.id)) return false;
    const next = base.concat([clean]);
    samples.Set(next.length > MAX_SAMPLES ? next.slice(-MAX_SAMPLES) : next);
    return true;
  }

  // Keep independent totals: rotating the global history must not change idle sessions.
  function sessionKey(server, sid) {
    return `${serverScope(server)}:${serverScope(sid)}`;
  }

  function sessionTotals() {
    const data = averages.Get();
    if (!Array.isArray(data)) return [];
    return data.slice(-MAX_SESSIONS).filter((x) => x && typeof x.key === "string" &&
      /^(local|s[0-9a-f]{8}):(local|s[0-9a-f]{8})$/.test(x.key) &&
      Number.isSafeInteger(x.tokens) && x.tokens > 0 && Number.isSafeInteger(x.ms) && x.ms > 0)
      .map(({ key, tokens, ms }) => ({ key, tokens, ms }));
  }

  function addSessionStep(server, sid, tokens, ms) {
    const key = sessionKey(server, sid);
    const rows = sessionTotals();
    const prev = rows.find((x) => x.key === key);
    const next = { key, tokens: tokens + (prev?.tokens || 0), ms: ms + (prev?.ms || 0) };
    averages.Set([...rows.filter((x) => x.key !== key).slice(1 - MAX_SESSIONS), next]);
  }

  // Same read-only route as Desktop's Usage dialog. Only Go exposes these two windows.
  let accountVersion = 0;
  for (const event of ["credential.switched", "credential.updated", "integration.updated"]) {
    subscribe(event, () => {
      accountVersion++;
      changed.Fire();
    });
  }

  function quotaVersion() {
    return `${accountVersion}:${Math.floor(Date.now() / 60000)}`;
  }

  function goQuota(server, version) {
    if (!version) return "";
    const dir = Composer.Directory();
    if (!dir || !Server.IsLive()) return "";
    const path = `/api/experimental/usage/limits?location%5Bdirectory%5D=${Server.EncodeUri(dir)}`;
    const now = Date.now();
    let res;
    try {
      res = Server.Resource(path, version, false, { server });
    } catch {
      return "";
    }
    if (res?.status !== "ready") return "";
    const go = (res.json?.data || res.json)?.go;
    const valid = (w) => Number.isFinite(w?.percent) && w.percent >= 0 && w.percent <= 100 &&
      Number.isFinite(w.resetsAt) && w.resetsAt > now;
    if (!valid(go?.rolling) || !valid(go?.weekly)) return "";
    return I18n.T("toolbar.quota", {
      short: I18n.Number(go.rolling.percent), week: I18n.Number(go.weekly.percent),
    });
  }

  let toolbarSlot;
  let toolbarTarget;
  function mountToolbar() {
    if (toolbarSlot) toolbarSlot.Withdraw();
    toolbarSlot = ctx.AddSlot({ id: "session-average", at: "composer.toolbar", render: toolbar });
  }

  function toolbarRate(server, sid) {
    return isId(sid) && server === activeServerKey() && live.size ? liveSummary(sid).current : null;
  }

  // Rune dev-1640 caches the whole composer region across signal fires and
  // Contribution.Refresh(). Invalidate just this slot when its reading changes.
  changed.Connect(() => {
    const target = toolbarTarget;
    if (!target || !toolbarSlot) return;
    const pill = getSettings().pill;
    if (pill !== target.pill || (!pill && (
      target.version !== averages.Version() || (target.quotaVersion && target.quotaVersion !== quotaVersion()) ||
      target.current !== toolbarRate(target.server, target.sid)
    ))) {
      toolbarTarget = null;
      mountToolbar();
    }
  });

  function toolbar(view, props) {
    if (getSettings().pill) {
      toolbarTarget = { pill: true };
      return null;
    }
    // Desktop calls its built-in server "sidecar" here and "local" on step events.
    const server = props?.server === "sidecar" ? "local" : normalizeServerKey(props?.server) || activeServerKey();
    const key = isId(props?.sessionId) ? sessionKey(server, props.sessionId) : "";
    const version = server === activeServerKey() && Composer.Model()?.providerId === "opencode-go" ? quotaVersion() : null;
    const quota = goQuota(server, version);
    const current = toolbarRate(server, props?.sessionId);
    toolbarTarget = { server, sid: props?.sessionId, current, pill: false, version: averages.Version(), quotaVersion: version };
    return view.Memo("tps-history-average", `${key}:${quota}:${current}:${averages.Version()}:${I18n.Locale().id}`, () => {
      const row = current == null && key && sessionTotals().find((x) => x.key === key);
      if (current == null && !row && !quota) return null;
      const speed = current ?? (row ? row.tokens * 1000 / row.ms : null);
      const formatted = speed == null ? "" : rate(speed);
      const value = current == null ? formatted : I18n.T("inline.estimate", { value: formatted });
      const label = [
        quota && I18n.T("toolbar.used", { quota }),
        value && I18n.T(current == null ? "toolbar.average" : "pill.liveTitle", { value: formatted }),
      ].filter(Boolean).join(" · ");
      return ui.row({
        role: "button", label, help: label, cursor: "pointer", radius: 4, px: 4, py: 2, gap: 8,
        hover: "surface-hover", onPress: view.Handler(() => Layout.OpenPanel("main")),
      }, [
        quota && ui.text(quota, { ...MICRO, color: "text-weaker", tabular: true, noWrap: true }),
        value && ui.text(value, { ...SUB, tabular: true, noWrap: true }),
      ].filter(Boolean));
    });
  }

  function recorded(id) {
    const map = seen.Get();
    return !!(map && typeof map === "object" && !Array.isArray(map) && Object.prototype.hasOwnProperty.call(map, id));
  }

  function markRecorded(id, t) {
    const raw = seen.Get();
    const map = raw && typeof raw === "object" && !Array.isArray(raw) ? { ...raw } : {};
    map[id] = t;
    const entries = Object.entries(map);
    if (entries.length > MAX_SAMPLES * 2) {
      entries.sort((a, b) => Number(b[1]) - Number(a[1]));
      const trimmed = {};
      for (const [key, value] of entries.slice(0, MAX_SAMPLES)) trimmed[key] = value;
      seen.Set(trimmed);
    } else {
      seen.Set(map);
    }
  }

  function modelName(ref) {
    if (!ref || typeof ref !== "object") return "";
    const provider = cleanText(ref.providerID, MAX_MODEL_LENGTH);
    const model = cleanText(ref.id, MAX_MODEL_LENGTH);
    return (provider && model ? `${provider}/${model}` : provider || model).slice(0, MAX_MODEL_LENGTH);
  }

  function serverCreated(d) {
    return d && isServerTime(d.eventCreated) ? d.eventCreated : 0;
  }

  function serverScope(serverKey) {
    if (serverKey === "local") return "local";
    let hash = 2166136261;
    const text = String(serverKey);
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return "s" + (hash >>> 0).toString(16).padStart(8, "0");
  }

  function normalizeServerKey(value) {
    if (typeof value !== "string" || value.length === 0) return "";
    const cleaned = value.replace(/\u0000/g, "");
    if (!cleaned) return "";
    return cleaned.length > 2048 ? `long:${serverScope(cleaned)}` : cleaned;
  }

  function serverKeyOf(event) {
    return normalizeServerKey(event && (event.serverId || event.server)) || "local";
  }

  function activeServerKey() {
    try {
      return normalizeServerKey(Servers && typeof Servers.Current === "function" ? Servers.Current() : "") || "local";
    } catch {
      return "local";
    }
  }

  function listSessions() {
    if (!Sessions || typeof Sessions.List !== "function") return [];
    let all = [];
    if (!originScoped) {
      try {
        all = Sessions.List({ server: "*" }) || [];
      } catch {
        originScoped = true;
      }
    }
    if (!Array.isArray(all) || all.length === 0) {
      try {
        const scoped = Sessions.List() || [];
        if (Array.isArray(scoped)) all = scoped;
      } catch {}
    }
    return Array.isArray(all) ? all : [];
  }

  function liveKey(serverKey, sessionID) {
    return `${serverKey}\u0000${sessionID}`;
  }

  function currentStep(key, d) {
    const s = live.get(key);
    return s && s.stepID === d.assistantMessageID ? s : null;
  }

  function findLive(sessionID) {
    if (!isId(sessionID)) return null;
    let active = "";
    try {
      active = normalizeServerKey(Servers && typeof Servers.Current === "function" ? Servers.Current() : "");
    } catch {}
    if (active) return live.get(liveKey(active, sessionID)) || null;
    let best = null;
    for (const s of live.values()) {
      if (s.sessionID === sessionID && (!best || s.lastAt > best.lastAt)) best = s;
    }
    return best;
  }

  function rememberParent(serverKey, childID, parentID) {
    const key = liveKey(serverKey, childID);
    if (trackedParents.has(key)) trackedParents.delete(key);
    trackedParents.set(key, parentID);
    while (trackedParents.size > MAX_PARENT_LINKS) {
      const oldest = trackedParents.keys().next().value;
      if (oldest === undefined) break;
      trackedParents.delete(oldest);
    }
  }

  function buildFamilyIndexes() {
    if (childrenIndex && parentIndex) return;
    const children = new Map();
    const parents = new Map();
    let count = 0;
    const limit = MAX_FAMILY_INDEX + MAX_PARENT_LINKS;
    const add = (serverKey, parent, child) => {
      if (count >= limit || !isId(parent) || !isId(child)) return;
      const childKey = liveKey(serverKey, child);
      if (parents.has(childKey)) return;
      parents.set(childKey, parent);
      const parentKey = liveKey(serverKey, parent);
      const list = children.get(parentKey) || [];
      if (list.length < MAX_FAMILY) list.push(childKey);
      children.set(parentKey, list);
      count++;
    };
    try {
      const all = listSessions();
      const liveKeys = new Set(live.keys());
      const raw = [];
      for (const s of all) {
        if (!s || !isId(s.id) || !isId(s.parentId)) continue;
        const server = normalizeServerKey(s.serverId) || "local";
        raw.push({ server, parent: s.parentId, child: s.id });
      }
      const parentByChild = new Map();
      for (const c of raw) parentByChild.set(liveKey(c.server, c.child), liveKey(c.server, c.parent));
      const promoted = new Set(liveKeys);
      for (const key of liveKeys) {
        let parentKey = parentByChild.get(key);
        for (let depth = 0; parentKey && depth < 32; depth++) {
          if (promoted.has(parentKey)) break;
          promoted.add(parentKey);
          parentKey = parentByChild.get(parentKey);
        }
      }
      raw.sort((a, b) => {
        const aKey = liveKey(a.server, a.child);
        const bKey = liveKey(b.server, b.child);
        const aRank = promoted.has(aKey) ? 0 : liveKeys.has(liveKey(a.server, a.parent)) ? 1 : 2;
        const bRank = promoted.has(bKey) ? 0 : liveKeys.has(liveKey(b.server, b.parent)) ? 1 : 2;
        return aRank - bRank;
      });
      for (const c of raw) add(c.server, c.parent, c.child);
    } catch {}
    for (const [childKey, parent] of trackedParents) {
      const split = childKey.indexOf("\u0000");
      if (split <= 0) continue;
      add(childKey.slice(0, split), parent, childKey.slice(split + 1));
    }
    childrenIndex = children;
    parentIndex = parents;
  }

  function familyIDs(serverKey, rootID) {
    const ids = new Set([rootID]);
    if (!getSettings().subagents) return ids;
    buildFamilyIndexes();
    const queue = [liveKey(serverKey, rootID)];
    while (queue.length && ids.size < MAX_FAMILY) {
      const parentKey = queue.shift();
      const kids = childrenIndex.get(parentKey) || [];
      for (const childKey of kids) {
        const child = childKey.slice(childKey.indexOf("\u0000") + 1);
        if (ids.has(child)) continue;
        ids.add(child);
        queue.push(childKey);
        if (ids.size >= MAX_FAMILY) break;
      }
    }
    return ids;
  }

  function isSubagent(serverKey, sessionID) {
    if (!isId(sessionID)) return false;
    const key = liveKey(serverKey, sessionID);
    if (trackedParents.has(key)) return true;
    buildFamilyIndexes();
    if (parentIndex.has(key)) return true;
    try {
      const session = Sessions && typeof Sessions.Get === "function" ? Sessions.Get(sessionID, serverKey) : null;
      return !!(session && isId(session.parentId));
    } catch {
      return false;
    }
  }

  function liveSummary(sessionID) {
    const root = findLive(sessionID);
    let serverKey = root ? root.serverKey : "";
    if (!serverKey) {
      try {
        serverKey = normalizeServerKey(Servers && typeof Servers.Current === "function" ? Servers.Current() : "") || "local";
      } catch {
        serverKey = "local";
      }
    }
    const ids = familyIDs(serverKey, sessionID);
    let total = 0;
    let subagents = 0;
    const models = [];
    const states = [];
    for (const s of live.values()) {
      if (s.serverKey !== serverKey || !ids.has(s.sessionID) || !isLive(s)) continue;
      total += s.lastTps;
      states.push(s);
      if (s.sessionID !== sessionID) subagents++;
      if (s.model && !models.includes(s.model)) models.push(s.model);
    }
    if (!states.length) return { current: null, model: "", subagents: 0, states: [] };
    const model = models.length > 2 ? `${models.slice(0, 2).join(", ")} +${models.length - 2}` : models.join(", ");
    return { current: total, model, subagents, states };
  }

  function evictOldest() {
    let oldestKey = null;
    let oldest = Infinity;
    for (const [key, s] of live) {
      if (s.createdAt < oldest) {
        oldest = s.createdAt;
        oldestKey = key;
      }
    }
    if (oldestKey !== null) {
      const old = live.get(oldestKey);
      if (old) clearTimeout(old.timer);
      live.delete(oldestKey);
    }
  }

  function freshState(key, serverKey, d, now, started) {
    const previous = live.get(key);
    if (previous) clearTimeout(previous.timer);
    else {
      if (live.size >= MAX_TRACKERS) evictOldest();
      // A new streaming step changes which descendants must be prioritized.
      childrenIndex = null;
      parentIndex = null;
    }
    const s = {
      key,
      serverKey,
      sessionID: d.sessionID,
      stepID: d.assistantMessageID,
      model: modelName(d.model),
      started: started === true && isServerTime(d.started) ? d.started : 0,
      seenStarted: started === true,
      firstToken: 0,
      seenFirstToken: false,
      localFirstToken: 0,
      streamed: 0,
      seenStreamed: false,
      chars: 0,
      reasoningParts: new Map(),
      window: [],
      createdAt: now,
      lastAt: 0,
      lastTps: null,
      drawn: 0,
      timer: null,
    };
    live.set(key, s);
    // Drop abandoned steps without losing counts while a tool is settling.
    function expire() {
      if (live.get(key) !== s) return;
      const remaining = s.lastAt + LIVE_STALE_MS - Date.now();
      if (remaining > 0) {
        s.timer = setTimeout(expire, remaining);
        return;
      }
      if (s.lastTps != null) {
        s.lastTps = null;
        changed.Fire();
      }
      s.timer = setTimeout(() => {
        if (live.get(key) === s && !s.seenStreamed) live.delete(key);
      }, HOUR);
    }
    s.expire = expire;
    s.timer = setTimeout(expire, LIVE_STALE_MS);
    if (previous && previous.lastTps != null) changed.Fire();
    return s;
  }

  function visibleReasoning(s) {
    let total = 0;
    for (const length of s.reasoningParts.values()) total += length;
    return total;
  }

  function reasoningOrdinal(d) {
    return Number.isSafeInteger(d.ordinal) && d.ordinal >= 0 ? d.ordinal : 0;
  }

  function requestRedraw() {
    const now = Date.now();
    const wait = REDRAW_MS - (now - lastRedraw);
    if (wait <= 0) {
      if (redrawTimer) {
        clearTimeout(redrawTimer);
        redrawTimer = null;
      }
      lastRedraw = now;
      changed.Fire();
      return;
    }
    if (redrawTimer) return;
    redrawTimer = setTimeout(() => {
      redrawTimer = null;
      lastRedraw = Date.now();
      changed.Fire();
    }, wait);
  }

  function subscribe(type, callback) {
    try {
      return Server.OnEvent(type, { server: "*" }).Connect(callback);
    } catch {
      originScoped = true;
      childrenIndex = null;
      parentIndex = null;
      return Server.OnEvent(type).Connect(callback);
    }
  }

  function listen(type, handle) {
    subscribe(type, (event) => {
      if (!event || event.type !== type) return;
      const d = event.data;
      if (!d || !isId(d.sessionID) || !isId(d.assistantMessageID)) return;
      const serverKey = serverKeyOf(event);
      const key = liveKey(serverKey, d.sessionID);
      const s = currentStep(key, d);
      handle(event, d, s, Date.now(), key, serverKey);
    });
  }

  function listenSession(type, handle) {
    subscribe(type, (event) => {
      if (!event || event.type !== type) return;
      const d = event.data;
      if (!d || !isId(d.sessionID)) return;
      handle(d, serverKeyOf(event));
    });
  }
  listenSession("session.created", (d, serverKey) => {
    const key = liveKey(serverKey, d.sessionID);
    if (isId(d.parentID)) rememberParent(serverKey, d.sessionID, d.parentID);
    else trackedParents.delete(key);
    childrenIndex = null;
    parentIndex = null;
    changed.Fire();
  });
  listenSession("session.deleted", (d, serverKey) => {
    trackedParents.delete(liveKey(serverKey, d.sessionID));
    childrenIndex = null;
    parentIndex = null;
    changed.Fire();
  });
  if (Sessions && Sessions.Changed && typeof Sessions.Changed.Connect === "function") {
    Sessions.Changed.Connect(() => {
      childrenIndex = null;
      parentIndex = null;
    });
  }
  if (Servers && Servers.Changed && typeof Servers.Changed.Connect === "function") {
    Servers.Changed.Connect(() => {
      childrenIndex = null;
      parentIndex = null;
      changed.Fire();
    });
  }

  listen("session.step.started", (_event, d, _s, now, key, serverKey) => {
    freshState(key, serverKey, d, now, true);
    changed.Fire();
  });

  listen("session.step.first-token", (_event, d, s, now, key, serverKey) => {
    s = s || freshState(key, serverKey, d, now, false);
    s.seenFirstToken = true;
    const ts = serverCreated(d);
    if (ts) s.firstToken = ts;
    if (!s.localFirstToken) s.localFirstToken = now;
    s.lastAt = now;
    clearTimeout(s.timer);
    s.timer = setTimeout(s.expire, LIVE_STALE_MS);
  });

  function onDelta(event, d, s, now, key, serverKey) {
    if (typeof d.delta !== "string" || !d.delta) return;
    s = s || freshState(key, serverKey, d, now, false);
    if (s.seenStreamed) return;
    if (!s.localFirstToken) s.localFirstToken = now;
    s.chars += d.delta.length;
    if (event.type === "session.reasoning.delta") {
      const ordinal = reasoningOrdinal(d);
      if (s.reasoningParts.has(ordinal) || s.reasoningParts.size < MAX_REASONING_PARTS) {
        s.reasoningParts.set(ordinal, (s.reasoningParts.get(ordinal) || 0) + d.delta.length);
      }
    }
    const cutoff = now - getSettings().liveSeconds * 1000;
    s.window.push({ at: now, chars: d.delta.length });
    while (s.window.length > 0 && s.window[0].at <= cutoff) s.window.shift();
    while (s.window.length > MAX_WINDOW_SAMPLES) s.window.shift();
    const elapsed = (now - s.localFirstToken) / 1000;
    s.lastAt = now;
    if (elapsed >= 0.2 && (!s.drawn || now - s.drawn >= REDRAW_MS)) {
      const start = Math.max(s.localFirstToken, cutoff);
      const span = (now - start) / 1000;
      let windowChars = 0;
      for (const sample of s.window) windowChars += sample.chars;
      if (span > 0 && windowChars > 0) s.lastTps = windowChars / CHARS_PER_TOKEN / span;
      s.drawn = now;
      clearTimeout(s.timer);
      s.timer = setTimeout(s.expire, LIVE_STALE_MS);
      requestRedraw();
    }
  }
  listen("session.text.delta", onDelta);
  listen("session.reasoning.delta", onDelta);

  listen("session.reasoning.ended", (_event, d, s) => {
    if (!s || typeof d.text !== "string") return;
    const ordinal = reasoningOrdinal(d);
    if (s.reasoningParts.has(ordinal) || s.reasoningParts.size < MAX_REASONING_PARTS) {
      s.reasoningParts.set(ordinal, d.text.length);
    }
  });

  listen("session.step.streamed", (_event, d, s) => {
    if (!s || s.seenStreamed) return;
    s.seenStreamed = true;
    s.streamed = serverCreated(d);
    s.lastTps = null;
    changed.Fire();
  });

  listen("session.step.failed", (_event, d, s) => {
    if (!s) return;
    clearTimeout(s.timer);
    live.delete(s.key);
    changed.Fire();
  });

  listen("session.step.ended", (_event, d, s) => {
    if (!s) return;
    clearTimeout(s.timer);
    live.delete(s.key);
    recordStep(d, s);
    changed.Fire();
  });

  function recordStep(d, s) {
    // Only fully observed steps with ordered server timestamps are recorded.
    if (!s.seenStarted || !s.seenFirstToken || !s.seenStreamed) return;
    if (!s.started || !s.firstToken || !s.streamed) return;
    if (s.started > s.firstToken || s.firstToken > s.streamed) return;
    const tokens = d.tokens;
    if (!tokens) return;
    const output = tokens.output;
    const reasoning = tokens.reasoning;
    if (!Number.isSafeInteger(output) || !Number.isSafeInteger(reasoning) || output < 0 || reasoning < 0) return;
    const total = output + reasoning;
    if (total <= 0 || total > MAX_TOKENS_PER_STEP) return;

    const decodeMs = s.streamed - s.firstToken;
    const requestMs = s.streamed - s.started;
    if (requestMs <= 0) return;
    // Match OpenCode's session-turn rule: hidden reasoning or a burst faster than
    // BURST_TPS cannot have been decoded in the first-token window, so charge the request.
    const hiddenReasoning = reasoning > 0 && visibleReasoning(s) < reasoning;
    const tooFast = decodeMs > 0 && total > (decodeMs / 1000) * BURST_TPS;
    const ms = hiddenReasoning || decodeMs <= 0 || tooFast ? requestMs : decodeMs;
    if (ms <= 0 || ms > MAX_DURATION_MS) return;
    if (!getSettings().subagents && isSubagent(s.serverKey, d.sessionID)) return;
    const sampleId = `${serverScope(s.serverKey)}:${d.assistantMessageID}`;
    if (recorded(sampleId)) return;
    const sample = {
      t: Date.now(),
      model: s.model,
      tokens: total,
      ms,
      id: sampleId,
    };
    if (pushSample(sample)) {
      markRecorded(sampleId, sample.t);
      addSessionStep(s.serverKey, d.sessionID, total, ms);
    }
  }

  function isLive(s) {
    return !!s && s.lastTps != null && Date.now() - s.lastAt < LIVE_STALE_MS;
  }

  function stats(since) {
    let tokens = 0;
    let ms = 0;
    let count = 0;
    let peak = 0;
    let model = "";
    for (const x of readHistory()) {
      if (x.t < since) continue;
      tokens += x.tokens;
      ms += x.ms;
      count++;
      model = x.model || model;
      if (x.ms >= MIN_PEAK_MS && x.tps > peak) peak = x.tps;
    }
    return {
      avg: tokens > 0 && ms > 0 ? tokens * 1000 / ms : null,
      peak: peak > 0 ? peak : null,
      count,
      tokens,
      model,
    };
  }

  function byModel(since, until) {
    const groups = new Map();
    for (const x of readHistory()) {
      if (x.t < since || x.t >= until) continue;
      const key = x.model || "";
      const g = groups.get(key) || { model: key, tokens: 0, ms: 0, count: 0 };
      g.tokens += x.tokens;
      g.ms += x.ms;
      g.count++;
      groups.set(key, g);
    }
    const sorted = [...groups.values()]
      .map((g) => ({ ...g, avg: g.tokens > 0 && g.ms > 0 ? g.tokens * 1000 / g.ms : null }))
      .sort((a, b) => b.tokens - a.tokens);
    if (sorted.length <= 6) return sorted;
    const rest = sorted.slice(5);
    const other = rest.reduce(
      (acc, g) => ({ ...acc, tokens: acc.tokens + g.tokens, ms: acc.ms + g.ms, count: acc.count + g.count }),
      { model: OTHER_MODELS, tokens: 0, ms: 0, count: 0 },
    );
    other.avg = other.tokens > 0 && other.ms > 0 ? other.tokens * 1000 / other.ms : null;
    return sorted.slice(0, 5).concat([other]);
  }

  function offsetLabel(ms) {
    const minutes = -new Date(ms).getTimezoneOffset();
    const sign = minutes >= 0 ? "+" : "-";
    const abs = Math.abs(minutes);
    return `UTC${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
  }

  function localHourStart(now) {
    const offset = new Date(now).getTimezoneOffset() * 60000;
    const local = now - offset;
    return local - (((local % HOUR) + HOUR) % HOUR) + offset;
  }

  function hourly(hours) {
    const now = Date.now();
    const hourStart = localHourStart(now);
    const withDay = hours > 24;
    const buckets = [];
    for (let i = hours - 1; i >= 0; i--) {
      const start = hourStart - i * HOUR;
      const time = I18n.Date(start, "time");
      buckets.push({
        hour: withDay ? `${I18n.Date(start, "monthDay")} ${time}` : time,
        start,
        end: start + HOUR,
        tokens: 0,
        ms: 0,
        count: 0,
      });
    }
    const labels = new Map();
    for (const b of buckets) labels.set(b.hour, (labels.get(b.hour) || 0) + 1);
    for (const b of buckets) if (labels.get(b.hour) > 1) b.hour = `${b.hour} ${offsetLabel(b.start)}`;
    for (const x of readHistory()) {
      const b = buckets[Math.floor((x.t - buckets[0].start) / HOUR)];
      if (!b) continue;
      if (!b.count || x.t < b.first) {
        b.first = x.t;
        b.open = x.tps;
      }
      if (!b.count || x.t >= b.last) {
        b.last = x.t;
        b.close = x.tps;
      }
      b.low = b.count ? Math.min(b.low, x.tps) : x.tps;
      b.high = b.count ? Math.max(b.high, x.tps) : x.tps;
      b.tokens += x.tokens;
      b.ms += x.ms;
      b.count++;
    }
    for (const b of buckets) b.avg = b.ms ? b.tokens * 1000 / b.ms : null;
    return buckets;
  }

  let summary;
  function totals() {
    const version = samples.Version();
    const minute = Math.floor(Date.now() / 60000);
    const windowHours = getSettings().windowHours;
    const locale = I18n.Locale().id;
    if (!summary || summary.version !== version || summary.minute !== minute || summary.windowHours !== windowHours || summary.locale !== locale) {
      const now = Date.now();
      const hours = hourly(windowHours);
      const windowStart = hours.length ? hours[0].start : now;
      const windowEnd = hours.length ? hours[hours.length - 1].end : now;
      summary = {
        version,
        minute,
        locale,
        windowHours,
        all: stats(0),
        recent: stats(now - HOUR),
        hours,
        models: byModel(windowStart, windowEnd),
      };
    }
    return summary;
  }

  function rate(n) {
    if (n == null || !Number.isFinite(n)) return I18n.T("value.none");
    return I18n.T("rate", { value: I18n.Number(n, { style: "decimal", maxFraction: 1 }) });
  }

  let decimalCache = { id: "", sep: "." };
  const padCache = new Map();
  function padSpaces(target) {
    const key = Math.round(target * 100);
    if (padCache.has(key)) return padCache.get(key);
    let best = "";
    let bestErr = Infinity;
    const search = (index, left, width, text) => {
      if (index === PAD_SPACES.length) {
        const err = Math.abs(width - target);
        if (err < bestErr) {
          bestErr = err;
          best = text;
        }
        return;
      }
      const [ch, w] = PAD_SPACES[index];
      let run = text;
      let sum = width;
      for (let n = 0; n <= left; n++) {
        search(index + 1, left - n, sum, run);
        run += ch;
        sum += w;
      }
    };
    search(0, 6, 0, "");
    if (padCache.size < 512) padCache.set(key, best);
    return best;
  }

  function fixedRate(n) {
    if (n == null || !Number.isFinite(n)) return rate(n);
    const id = I18n.Locale().id;
    if (decimalCache.id !== id) {
      const sample = I18n.Number(1.5, { maxFraction: 1 });
      const match = String(sample).match(/[^0-9]/);
      decimalCache = { id, sep: match ? match[0] : "." };
    }
    const sep = decimalCache.sep;
    const rounded = Math.round(n * 10) / 10;
    let text = I18n.Number(rounded, { style: "decimal", maxFraction: 1 });
    if (!text.includes(sep)) text += sep + "0";
    const parts = text.split(sep);
    const integer = parts[0];
    const decimal = (parts[1] || "0").slice(0, 1);
    const blanks = Math.max(0, 3 - integer.length);
    const cells = [..."\u00a0".repeat(blanks), ...integer, sep, decimal];
    const digits = [..."\u00a0".repeat(blanks), ...integer, decimal];
    let actual = 0;
    for (const ch of digits) {
      if (ch === "\u00a0") actual += BLANK_W;
      else if (ch >= "0" && ch <= "9") actual += DIGIT_W[ch.charCodeAt(0) - 48];
    }
    const deficit = PAD_TARGET + (Math.max(3, integer.length) + 1) * 0.17 - actual;
    const spaced = ZWSP + cells.join(ZWSP);
    return I18n.T("rate", { value: spaced }) + padSpaces(deficit);
  }

  function steps(n) {
    return I18n.T("steps", { count: n });
  }

  function modelLabel(model) {
    if (model === OTHER_MODELS) return I18n.T("panel.otherModels");
    return model || I18n.T("panel.modelUnknown");
  }

  function subagentLabel(serverKey, sessionID) {
    let session = null;
    try {
      session = Sessions && typeof Sessions.Get === "function" ? Sessions.Get(sessionID, serverKey) : null;
    } catch {}
    if (!session) {
      try {
        session = listSessions().find(
          (x) => x && x.id === sessionID && (normalizeServerKey(x.serverId) || "local") === serverKey,
        ) || null;
      } catch {}
    }
    const title = session ? cleanText(session.title, 48) : "";
    const agent = session ? cleanText(session.agent, 32) : "";
    return (title || agent || sessionID).slice(0, 48);
  }

  function subagentStates(sid) {
    const summary = liveSummary(sid);
    const states = summary.states.filter((s) => s.sessionID !== sid);
    if (!states.length) return null;
    let weighted = 0;
    let weight = 0;
    for (const s of states) {
      const w = s.chars > 0 ? s.chars : 1;
      weighted += s.lastTps * w;
      weight += w;
    }
    if (!(weight > 0)) return null;
    return { states, weighted: weighted / weight };
  }

  function subagentPillView(props) {
    changed.Version();
    settings.Version();
    const cur = getSettings();
    if (!cur.pill || !cur.subagents) return null;
    const sid = props && props.sessionId;
    if (!isId(sid)) return null;
    const data = subagentStates(sid);
    if (!data) return null;
    return {
      label: I18n.T("subagentPill.label", { count: data.states.length, value: I18n.T("pill.liveLabel", { value: fixedRate(data.weighted) }) }),
      title: I18n.T("pill.subagents"),
      icon: "branch-out",
    };
  }

  function subagentPillMenu(view, props) {
    const sid = props && props.sessionId;
    return view.Memo(
      "tps-history-subagent-menu",
      `${activeServerKey()}:${sid}:${changed.Version()}:${settings.Version()}:${I18n.Locale().id}`,
      () => {
        const data = sid ? subagentStates(sid) : null;
        if (!data) return ui.text(I18n.T("value.none"), { ...LINE, color: "text-weaker" });
        const seen = new Map();
        const items = [];
        for (const s of data.states) {
          let label = subagentLabel(s.serverKey, s.sessionID);
          const count = (seen.get(label) || 0) + 1;
          seen.set(label, count);
          if (count > 1) label = `${label} (${s.sessionID.slice(-4)})`;
          if (items.length) items.push(ui.box({ w: "full", h: 0.5, fill: "border-weak" }));
          items.push(ui.row({ w: "full", gap: 10, px: 8, py: 7, align: "center" }, [
            ui.text(label, { ...LINE, grow: 1, shrink: true, minW: 0, wrap: true }),
            ui.text(I18n.T("pill.liveLabel", { value: rate(s.lastTps) }), {
              ...LINE, color: "text-muted", tabular: true, noWrap: true, shrink: false,
            }),
          ]));
        }
        return ui.col({ w: "full", p: 4 }, items);
      },
    );
  }

  function pillBlock(label, value, detail) {
    return ui.col({ w: "full", gap: 1, px: 8, py: 6 }, [
      ui.text(label, { ...MICRO, color: "text-weaker" }),
      ui.text(value, { ...LINE, size: 14, lineHeight: 18, weight: "medium", wrap: true, w: "full" }),
      detail && ui.text(detail, { ...MICRO, color: "text-weaker", wrap: true, w: "full" }),
    ]);
  }

  function pillMenu(view, props) {
    const sid = props && props.sessionId;
    return view.Memo(
      "tps-history-pill-menu",
      `${activeServerKey()}:${sid}:${changed.Version()}:${settings.Version()}:${samples.Version()}:${I18n.Locale().id}`,
      () => {
        const summary = liveSummary(sid);
        const { all, recent } = totals();
        const cur = summary.current;
        const divider = () => ui.box({ w: "full", h: 0.5, fill: "border-weak" });
        const items = [
          pillBlock(I18n.T("pill.live"), cur != null ? rate(cur) : I18n.T("panel.idle")),
          divider(),
          pillBlock(
            I18n.T("pill.hour"),
            recent.avg != null ? rate(recent.avg) : I18n.T("value.none"),
            recent.avg != null ? steps(recent.count) : "",
          ),
          divider(),
          pillBlock(I18n.T("pill.model"), (cur != null && summary.model) || recent.model || I18n.T("panel.modelUnknown")),
          divider(),
          pillBlock(I18n.T("pill.peak"), rate(all.peak)),
        ];
        if (summary.subagents > 0) {
          items.push(divider(), pillBlock(I18n.T("pill.subagents"), I18n.Number(summary.subagents)));
        }
        items.push(
          divider(),
          ui.row({
            w: "full", h: 32, px: 8, gap: 8, align: "center", radius: 4,
            role: "button", label: I18n.T("pill.open"),
            hover: "surface-hover", hoverTransition: "instant",
            onPress: view.Handler(() => Layout.OpenPanel("main")),
          }, [ui.text(I18n.T("pill.open"), { ...LINE })]),
        );
        return ui.col({ w: "full", p: 4 }, items);
      },
    );
  }

  function pillView(props) {
    changed.Version();
    settings.Version();
    const curSettings = getSettings();
    if (!curSettings.pill) return null;
    const sid = props && props.sessionId;
    const summary = liveSummary(sid);
    const { recent } = totals();
    const cur = summary.current;
    const value = cur != null ? cur : recent.avg;
    if (value == null) return null;
    return {
      label: I18n.T("pill.liveLabel", { value: fixedRate(value) }),
      title: cur != null
        ? I18n.T("pill.liveTitle", { value: rate(cur) })
        : I18n.T("pill.avgTitle", { value: rate(recent.avg) }),
    };
  }

  function disclosure(view, id, hint, render) {
    const open = !getSettings().collapsed.includes(id);
    return ui.collapsible({
      key: `tps-section-${id}`, title: I18n.T(`panel.${id}`), badge: hint,
      w: "full", open, arrow: "start", ghost: true, size: "small",
      onToggle: view.Handler(({ open }) => {
        if (typeof open !== "boolean") return;
        const closed = getSettings().collapsed.filter((key) => key !== id);
        if (!open) closed.push(id);
        updateSettings({ collapsed: closed });
      }),
    }, open ? [render()] : []);
  }

  function section(rows) {
    const children = [];
    for (const [label, value, detail] of rows) {
      if (children.length) children.push(ui.box({ w: "full", h: 0.5, fill: "border-weak" }));
      children.push(ui.row({ w: "full", h: 28, px: 12, gap: 8, align: "center" }, [
        ui.text(label, { ...LINE, grow: 1, shrink: true, minW: 0, truncate: true }),
        detail && ui.text(detail, { ...MICRO, noWrap: true, shrink: false }),
        ui.text(value, { ...LINE, weight: "medium", tabular: true, noWrap: true, shrink: false }),
      ].filter(Boolean)));
    }
    return ui.col({ ...CARD, pad: 0.5 }, children);
  }

  const chartChanged = ctx.CreateSignal();
  let hover = null;

  function intervalDialog(_view, props) {
    const { start, end } = props.data || {};
    if (!isServerTime(start) || !isServerTime(end) || end <= start || end - start > 48 * HOUR) return null;
    const rows = readHistory().filter((x) => x.t >= start && x.t < end).sort((a, b) => a.t - b.t);
    const stamp = (t) => `${I18n.Date(t, "monthDay")} ${I18n.Date(t, "time")}`;
    const header = ui.dialogHeader({
      title: I18n.T("panel.title"), description: `${stamp(start)} – ${stamp(end)} · ${offsetLabel(start)}`,
    });
    if (!rows.length) return ui.col({ w: "full", pb: 16 }, [header, ui.text(I18n.T("panel.windowEmpty"), { ...SUB, px: 16 })]);
    const speeds = rows.map((r) => r.tps).sort((a, b) => a - b);
    const n = speeds.length;
    const median = (speeds[Math.floor((n - 1) / 2)] + speeds[Math.floor(n / 2)]) / 2;
    const tokens = rows.reduce((sum, r) => sum + r.tokens, 0);
    const ms = rows.reduce((sum, r) => sum + r.ms, 0);
    const pair = (a, b) => `${I18n.Number(a, { maxFraction: 1 })} / ${rate(b)}`;
    return ui.col({ w: "full", pb: 16, gap: 8 }, [
      header,
      ui.col({ w: "full", px: 16, gap: 8 }, [
        section([
          [I18n.T("chart.average"), rate(tokens * 1000 / ms), steps(n)],
          [I18n.T("chart.ends"), pair(rows[0].tps, rows[n - 1].tps)],
          [I18n.T("chart.range"), pair(speeds[0], speeds[n - 1])],
          [I18n.T("chart.median"), rate(median)],
          ["P95", rate(speeds[Math.ceil(n * 0.95) - 1])],
          [I18n.T("panel.tokens"), I18n.Number(tokens)],
          [I18n.T("chart.duration"), `${I18n.Number(ms / 1000, { maxFraction: 3 })} s`],
        ]),
        ui.text(I18n.T("panel.models"), SUB),
        section(byModel(start, end).map((m) => [
          modelLabel(m.model), rate(m.avg), I18n.T("panel.rowDetail", { steps: steps(m.count), tokens: I18n.Number(m.tokens) }),
        ])),
      ]),
    ]);
  }

  // The host chart has no point-click event. Share the same normalized x coordinate
  // for hit testing, bar centers, the crosshair and the three-hour moving average.
  function plot(view, hours, type, scope, index) {
    const spark = type === "sparkline";
    const line = type === "line" || spark;
    const candles = type === "candles";
    const volume = type === "volume";
    const width = 600;
    const height = spark ? 60 : 156;
    const stride = width / hours.length;
    const x = (i) => (i + 0.5) * stride;
    const values = hours.map((b) => volume ? b.tokens : b.avg);
    const high = Math.max(0, ...hours.map((b, i) => candles ? b.high || 0 : values[i] || 0));
    const unit = Math.pow(10, Math.floor(Math.log10(high || 1)) - 1);
    const max = Math.max(unit, Math.ceil(high / unit / 4) * unit * 4);
    const y = (v) => height - 4 - (height - 12) * v / max;
    const shapes = [];
    const stroke = (from, to, color, size = 1, dash) =>
      shapes.push({ kind: "line", from, to, color, width: size, dash });
    if (!spark) {
      for (let i = 0; i <= 4; i++) {
        const pos = y(max * i / 4);
        stroke([0, pos], [width, pos], "border-weak", 1, i ? [3, 5] : undefined);
      }
    }
    let previousTrend = null;
    const trend = [];
    let points = [];
    function flush() {
      if (!points.length) return;
      if (!spark && points.length > 1) {
        shapes.push({
          kind: "polygon", points: [...points, [points[points.length - 1][0], y(0)], [points[0][0], y(0)]],
          gradient: { kind: "linear", from: [0, 0], to: [0, height], stops: [
            { offset: 0, color: "accent-subtle" }, { offset: 1, color: "surface-1" },
          ] },
        });
      }
      if (points.length > 1) shapes.push({ kind: "polyline", points, color: "text-interactive", width: 2.5, join: "round" });
      for (const center of points) shapes.push({ kind: "circle", center, radius: 3, fill: "text-interactive" });
      points = [];
    }
    for (let i = 0; i < hours.length; i++) {
      const b = hours[i];
      if (!b.count) {
        flush();
        continue;
      }
      const bar = Math.min(stride * (candles ? 0.42 : 0.64), 52);
      const color = b.close >= b.open ? "status-success" : "status-danger";
      if (line) {
        points.push([x(i), y(b.avg)]);
      } else if (candles) {
        stroke([x(i), y(b.low)], [x(i), y(b.high)], color, 1.6);
        const top = y(Math.max(b.open, b.close));
        const size = Math.abs(y(b.close) - y(b.open));
        shapes.push({ kind: "rect", rect: [x(i) - bar / 2, top - (size < 2 ? 1 : 0), bar, Math.max(2, size)], fill: color });
      } else {
        const top = y(values[i]);
        shapes.push({ kind: "rect", rect: [x(i) - bar / 2, top, bar, Math.max(1, y(0) - top)],
          radius: 2, fill: i === index ? "text-interactive" : volume ? "status-info" : "accent" });
      }
      if (!spark && !volume && i >= 2 && hours[i - 1].count && hours[i - 2].count) {
        const a = hours[i - 2], m = hours[i - 1];
        const avg = (a.tokens + m.tokens + b.tokens) * 1000 / (a.ms + m.ms + b.ms);
        if (previousTrend?.i === i - 1) {
          trend.push([previousTrend.point, [x(i), y(avg)]]);
        }
        previousTrend = { i, point: [x(i), y(avg)] };
      }
    }
    flush();
    for (const [a, b] of trend) stroke(a, b, "status-warning", 1.8);
    if (index != null) {
      stroke([x(index), 0], [x(index), height], "text-muted", 1, [3, 3]);
      if (hours[index].count) {
        const pos = y(values[index]);
        stroke([0, pos], [width, pos], "text-muted", 1, [3, 3]);
        shapes.push({ kind: "circle", center: [x(index), pos], radius: 4, fill: "text-chrome", stroke: "surface-1", strokeWidth: 1.5 });
      }
    }
    function hit(e) {
      if (e.inside === false || !Number.isFinite(e.nx) || e.nx < 0 || e.nx > 1) return null;
      return Math.min(hours.length - 1, Math.floor(e.nx * hours.length));
    }
    function select(i) {
      if (i === (hover?.scope === scope ? hover.index : null)) return;
      hover = i == null ? null : { scope, index: i };
      chartChanged.Fire();
    }
    const canvas = ui.canvas({
      key: "tps-history-chart", w: "full", h: height, viewBox: [width, height], shapes,
      cursor: "pointer", help: I18n.T("chart.inspect"),
      onPointerMove: view.Handler((e) => select(hit(e))),
      onHover: view.Handler((e) => { if (!e.entered) select(null); }),
      onPointerDown: view.Handler((e) => {
        const i = hit(e);
        if (i == null) return;
        select(null);
        Dialog.Open("interval", { start: hours[i].start, end: hours[i].end });
      }),
    });
    const axis = (v) => I18n.Number(v, { maxFraction: 2 });
    return ui.col({ w: "full", gap: 5 }, [
      ui.row({ w: "full", gap: 8 }, [
        ui.col({ grow: 1, minW: 0 }, [canvas]),
        !spark && ui.col({ h: height, justify: "between", align: "end" },
          [max, max / 2, 0].map((v) => ui.text(axis(v), MICRO))),
      ].filter(Boolean)),
      ui.row({ w: "full", justify: "between", align: "center" }, [
        ui.text(hours[0].hour, MICRO),
        trend.length > 0 && ui.text(I18n.T("chart.trend"), { ...MICRO, color: "status-warning" }),
        ui.text(hours[hours.length - 1].hour, MICRO),
      ].filter(Boolean)),
    ]);
  }

  function chartView(view, hours, type) {
    const scope = `${hours[0].start}:${hours.length}:${type}`;
    const index = hover?.scope === scope ? hover.index : null;
    const point = hours[index];
    const active = hours.filter((b) => b.count);
    const tokens = point ? point.tokens : active.reduce((sum, b) => sum + b.tokens, 0);
    const ms = point ? point.ms : active.reduce((sum, b) => sum + b.ms, 0);
    const volume = type === "volume";
    const value = !ms ? I18n.T("value.none") : volume
      ? `${I18n.Number(tokens)} ${I18n.T("chart.tokens")}` : rate(tokens * 1000 / ms);
    const legend = [
      ui.text(point ? point.hour : I18n.T(volume ? "chart.total" : "chart.average"), SUB),
      ui.text(value, { ...LINE, weight: "medium", tabular: true }),
    ];
    if (point) {
      legend.push(ui.text(steps(point.count), MICRO));
    } else if (!volume && active.length >= 2) {
      const change = (active[active.length - 1].avg / active[0].avg - 1) * 100;
      const delta = I18n.Number(change, { maxFraction: 1 });
      legend.push(ui.text(`${change > 0 ? "+" : ""}${delta}%`, {
        ...SUB, tabular: true, help: I18n.T("chart.changeHelp"),
        color: change > 0 ? "status-success" : "text-muted",
      }));
    }
    legend.push(ui.box({ grow: 1 }), ui.button({
      key: "tps-interval-details", text: I18n.T("chart.details"), size: "small", variant: "ghost",
      help: I18n.T("chart.period"),
      onPress: view.Handler(() => Dialog.Open("interval", { start: hours[0].start, end: hours[hours.length - 1].end })),
    }));
    return ui.col({
      w: "full", px: 12, pt: 6, pb: 8, gap: 7, radius: 6,
      fill: "surface-1", border: "border-weak", borderWidth: 0.5,
    }, [
      ui.row({ w: "full", h: 26, align: "center", gap: 7 }, legend),
      plot(view, hours, type, scope, index),
    ]);
  }

  function chartModeButton(view, mode, label, active) {
    return ui.row({
      key: `tps-chart-${mode}`,
      role: "button",
      h: 24,
      px: 5,
      fill: active ? "surface-1" : undefined,
      align: "center",
      radius: 3,
      hover: "surface-hover",
      hoverTransition: 0.18,
      label,
      onPress: view.Handler(() => updateSettings({ chartType: mode })),
    }, [
      ui.text(label, {
        size: 11,
        weight: active ? "medium" : "regular",
        lineHeight: 14,
        color: active ? "text-muted" : "text-faint",
        opacity: active ? 1 : 0.9,
        noWrap: true,
      }),
    ]);
  }

  function chartHeader(view, cur) {
    return ui.row({ w: "full", h: 24, align: "center", justify: "between" }, [
      ui.text(I18n.T(`chart.title.${cur.chartType}`), { ...SUB, shrink: true, minW: 0, truncate: true }),
      ui.row({ gap: 2 }, CHART_OPTIONS.map((mode) =>
        chartModeButton(view, mode, I18n.T(`settings.chart.${mode}`), cur.chartType === mode))),
    ]);
  }

  async function clearHistory() {
    let ok = false;
    try {
      ok = await Dialog.ConfirmAsync({
        title: I18n.T("clear.confirmTitle"),
        body: I18n.T("clear.confirmBody"),
        confirmLabel: I18n.T("clear.title"),
        cancelLabel: I18n.T("common.cancel"),
        destructive: true,
      });
    } catch {
      return;
    }
    if (!ok) return;
    samples.Set([]);
    averages.Set([]);
    changed.Fire();
  }

  function settingsPage(view) {
    return view.Memo(
      "tps-history-settings",
      `${changed.Version()}:${settings.Version()}:${I18n.Locale().id}`,
      () => {
        const cur = getSettings();
        const rows = [
          ui.settingsRow(
            {
              id: "tps-history-inline",
              title: I18n.T("settings.inline.title"),
              description: I18n.T("settings.inline.description"),
            },
            ui.switch({
              key: "tps-history-inline-switch",
              label: I18n.T("settings.inline.title"),
              checked: cur.inline,
              onChange: view.Handler((event) => updateSettings({ inline: event.checked === true })),
            }),
          ),
          ui.settingsRow(
            {
              id: "tps-history-pill",
              title: I18n.T("settings.pill.title"),
              description: I18n.T("settings.pill.description"),
            },
            ui.switch({
              key: "tps-history-pill-switch",
              label: I18n.T("settings.pill.title"),
              checked: cur.pill,
              onChange: view.Handler((event) => updateSettings({ pill: event.checked === true })),
            }),
          ),
          ui.settingsRow(
            {
              id: "tps-history-subagents",
              title: I18n.T("settings.subagents.title"),
              description: I18n.T("settings.subagents.description"),
            },
            ui.switch({
              key: "tps-history-subagents-switch",
              label: I18n.T("settings.subagents.title"),
              checked: cur.subagents,
              onChange: view.Handler((event) => updateSettings({ subagents: event.checked === true })),
            }),
          ),
          ui.settingsRow(
            {
              id: "tps-history-minimal",
              title: I18n.T("settings.minimal.title"),
              description: I18n.T("settings.minimal.description"),
            },
            ui.switch({
              key: "tps-history-minimal-switch",
              label: I18n.T("settings.minimal.title"),
              checked: cur.minimal,
              onChange: view.Handler((event) => updateSettings({ minimal: event.checked === true })),
            }),
          ),
          ui.settingsRow(
            {
              id: "tps-history-live",
              title: I18n.T("settings.live.title"),
              description: I18n.T("settings.live.description"),
            },
            ui.segmented({
              key: "tps-history-live-segmented",
              items: LIVE_OPTIONS.map((s) => ({ id: String(s), label: I18n.T("settings.live.seconds", { count: s }) })),
              value: String(cur.liveSeconds),
              showLabels: true,
              onChange: view.Handler((event) => {
                const seconds = Number(event.value);
                if (LIVE_OPTIONS.includes(seconds)) updateSettings({ liveSeconds: seconds });
              }),
            }),
          ),
          ui.settingsRow(
            {
              id: "tps-history-chart",
              title: I18n.T("settings.chart.title"),
              description: I18n.T("settings.chart.description"),
            },
            ui.segmented({
              key: "tps-history-chart-segmented",
              items: CHART_OPTIONS.map((c) => ({ id: c, label: I18n.T(`settings.chart.${c}`) })),
              value: cur.chartType,
              showLabels: true,
              onChange: view.Handler((event) => {
                if (CHART_OPTIONS.includes(event.value)) updateSettings({ chartType: event.value });
              }),
            }),
          ),
          ui.settingsRow(
            {
              id: "tps-history-window",
              title: I18n.T("settings.window.title"),
              description: I18n.T("settings.window.description"),
            },
            windowControl(view, cur, "tps-history-window-segmented"),
          ),
          ui.settingsRow(
            {
              id: "tps-history-clear",
              title: I18n.T("settings.clear.title"),
              description: I18n.T("settings.clear.description"),
            },
            ui.button({
              key: "tps-history-clear-button",
              text: I18n.T("settings.clear.action"),
              size: "small",
              onPress: view.Handler(() => {
                void clearHistory();
              }),
            }),
          ),
        ];
        return ui.settingsList({ key: "tps-history-settings-list", title: I18n.T("settings.title") }, rows);
      },
    );
  }

  function windowControl(view, cur, key) {
    return ui.segmented({
      key, label: I18n.T("settings.window.title"),
      items: WINDOW_OPTIONS.map((h) => ({ id: String(h), label: I18n.T("settings.window.hours", { count: h }) })),
      value: String(cur.windowHours), showLabels: true,
      onChange: view.Handler((event) => {
        const hours = Number(event.value);
        if (WINDOW_OPTIONS.includes(hours)) updateSettings({ windowHours: hours });
      }),
    });
  }

  function panelConfig(view, cur) {
    function row(label, control) {
      return ui.row(
        { w: "full", h: 34, px: 12, gap: 8, align: "center", justify: "between" },
        [
          ui.text(label, { ...LINE, grow: 1, shrink: true, minW: 0, truncate: true }),
          control,
        ],
      );
    }
    const divider = () => ui.box({ w: "full", h: 0.5, fill: "border-weak" });
    return disclosure(view, "config", I18n.T("panel.configHint"), () =>
      ui.col({ ...CARD, pad: 0.5 }, [
        row(I18n.T("settings.inline.title"), ui.switch({
          key: "tps-history-panel-inline",
          label: I18n.T("settings.inline.title"),
          checked: cur.inline,
          onChange: view.Handler((event) => updateSettings({ inline: event.checked === true })),
        })),
        divider(),
        row(I18n.T("settings.pill.title"), ui.switch({
          key: "tps-history-panel-pill",
          label: I18n.T("settings.pill.title"),
          checked: cur.pill,
          onChange: view.Handler((event) => updateSettings({ pill: event.checked === true })),
        })),
        divider(),
        row(I18n.T("settings.subagents.title"), ui.switch({
          key: "tps-history-panel-subagents",
          label: I18n.T("settings.subagents.title"),
          checked: cur.subagents,
          onChange: view.Handler((event) => updateSettings({ subagents: event.checked === true })),
        })),
        divider(),
        row(I18n.T("settings.minimal.title"), ui.switch({
          key: "tps-history-panel-minimal",
          label: I18n.T("settings.minimal.title"),
          checked: cur.minimal,
          onChange: view.Handler((event) => updateSettings({ minimal: event.checked === true })),
        })),
        divider(),
        row(I18n.T("settings.live.title"), ui.segmented({
          key: "tps-history-panel-live",
          items: LIVE_OPTIONS.map((s) => ({ id: String(s), label: I18n.T("settings.live.seconds", { count: s }) })),
          value: String(cur.liveSeconds),
          showLabels: true,
          onChange: view.Handler((event) => {
            const seconds = Number(event.value);
            if (LIVE_OPTIONS.includes(seconds)) updateSettings({ liveSeconds: seconds });
          }),
        })),
        divider(),
        row(I18n.T("settings.clear.title"), ui.button({
          key: "tps-history-clear",
          text: I18n.T("settings.clear.action"),
          size: "small",
          help: I18n.T("panel.clearHelp"),
          onPress: view.Handler(() => {
            void clearHistory();
          }),
        })),
      ]),
    );
  }

  function register() {
    for (const reg of registrations) {
      if (reg && typeof reg.Withdraw === "function") reg.Withdraw();
    }
    registrations = [];
    registrations.push(
      ctx.AddSlot({
        id: "live-tps",
        at: "session.message.footer",
        render: (view, props) => {
          if (!props || !props.sessionId || props.completed || !getSettings().inline) return null;
          const active = activeServerKey();
          return view.Memo(
            "tps-history-inline",
            `${active}:${props.sessionId}:${props.messageId}:${changed.Version()}:${settings.Version()}:${I18n.Locale().id}`,
            () => {
              const curSettings = getSettings();
              const summary = liveSummary(props.sessionId);
              if (summary.current == null) return null;
              const base = I18n.T("inline.estimate", { value: rate(summary.current) });
              if (curSettings.minimal) {
                return ui.row({
                  pin: { top: -29, left: 68 },
                  role: "button",
                  label: base,
                  cursor: "pointer",
                  px: 6, radius: 4,
                  hover: "surface-hover", hoverTransition: "instant",
                  help: I18n.T("inline.minimalHelp"),
                  onPress: view.Handler(() => Layout.OpenPanel("main")),
                }, [
                  ui.text(base, { ...LINE, color: "text-weak", tabular: true, noWrap: true }),
                ]);
              }
              const label = summary.subagents > 0
                ? `${base} · ${I18n.T("inline.subagents", { count: summary.subagents })}`
                : base;
              return ui.text(label, {
                ...MICRO, color: "text-weak", mono: true, noWrap: true,
                help: I18n.T("inline.help"),
              });
            },
          );
        },
      }),
    );
    registrations.push(ctx.AddDialog({
      id: "interval", title: I18n.T("chart.details"), size: "normal", render: intervalDialog,
    }));
    mountToolbar();
    registrations.push(ctx.AddComposerPill({ id: "speed", order: 100, show: pillView, renderMenu: pillMenu }));
    registrations.push(ctx.AddComposerPill({ id: "subagents", order: 99, show: subagentPillView, renderMenu: subagentPillMenu }));
    registrations.push(
      ctx.AddPanel({
        id: "main",
        title: I18n.T("panel.title"),
        description: I18n.T("panel.description"),
        icon: "clock",
        launcher: true,
        mobile: { title: I18n.T("panel.title"), order: 60, kind: "menu", icon: "clock" },
        render: (view, props) => {
          const sid = props && props.sessionId;
          const compact = ((props && props.width) || 440) < 380;
          const mobile = props && props.placement === "mobile";
          const active = activeServerKey();
          return view.Memo(
            "tps-history-panel",
            `${active}:${sid}:${compact}:${mobile}:${chartChanged.Version()}:${changed.Version()}:${samples.Version()}:${settings.Version()}:${I18n.Locale().id}`,
            () => {
              const curSettings = getSettings();
              const summary = liveSummary(sid);
              const current = summary.current;
              const { all, recent, hours, models } = totals();
              const active = hours.filter((b) => b.count).reverse();
              const header = [
                ui.text(current != null ? I18n.T("pill.liveLabel", { value: rate(current) }) : I18n.T("panel.idle"), {
                  ...LINE, size: 16, weight: "medium", lineHeight: 20, tabular: true, noWrap: true, shrink: false,
                }),
                ui.text(current != null ? I18n.T("panel.live") : I18n.T("panel.current"), {
                  ...LINE, color: "text-muted", noWrap: true, shrink: false,
                }),
              ];
              if (current != null && summary.subagents > 0) {
                header.push(ui.text(I18n.T("panel.activeSubagents", { count: summary.subagents }), {
                  ...SUB, color: "text-weaker", noWrap: true, shrink: true,
                }));
              }
              const body = [ui.row({ w: "full", align: "center", gap: 7 }, header)];
              body.push(ui.row({ w: "full", align: "center", justify: "between", gap: 6 }, [
                ui.text(I18n.T("settings.window.title"), { ...SUB, shrink: true, minW: 0, truncate: true }),
                windowControl(view, curSettings, "tps-history-panel-window"),
              ]));
              if (!all.count) {
                body.push(ui.col({ ...CARD, py: 32, px: 16, center: true, gap: 4 }, [
                  ui.text(I18n.T("panel.emptyTitle"), { ...LINE, weight: "medium" }),
                  ui.text(I18n.T("panel.emptyBody"), SUB),
                ]));
              } else {
                body.push(chartHeader(view, curSettings), chartView(view, hours, curSettings.chartType));
                body.push(disclosure(view, "history", I18n.T("panel.historyHint", { max: I18n.Number(MAX_SAMPLES) }), () => section([
                  [I18n.T("panel.lastHour"), rate(recent.avg), steps(recent.count)],
                  [I18n.T("panel.peak"), rate(all.peak), I18n.T("panel.peakDetail")],
                  [I18n.T("panel.tokens"), I18n.Number(all.tokens)],
                ])));
                if (models.length) {
                  body.push(disclosure(view, "models", I18n.T("panel.hoursHint", { count: curSettings.windowHours }), () => section(models.map((m) => [
                    modelLabel(m.model),
                    rate(m.avg),
                    compact ? steps(m.count) : I18n.T("panel.rowDetail", { steps: steps(m.count), tokens: I18n.Number(m.tokens) }),
                  ]))));
                }
                if (active.length) {
                  body.push(disclosure(view, "hourly", I18n.T("panel.hoursHint", { count: curSettings.windowHours }), () => section(active.map((b) => [
                    b.hour, rate(b.avg), compact ? steps(b.count) : I18n.T("panel.rowDetail", { steps: steps(b.count), tokens: I18n.Number(b.tokens) }),
                  ]))));
                } else {
                  body.push(ui.text(I18n.T("panel.windowEmpty"), { ...SUB, color: "text-weaker", px: 2 }));
                }
              }
              body.push(panelConfig(view, curSettings));
              return ui.col({ w: "full", h: "full", pt: mobile ? 0 : 6 }, [
                ui.col({ w: "full", grow: 1, minH: 0, scrollY: true }, [
                  ui.col({ w: "full", px: compact ? 14 : 20, pt: 10, pb: 18, gap: 9 }, body),
                ]),
              ]);
            },
          );
        },
      }),
    );
    registrations.push(
      ctx.AddCommand({
        id: "toggle",
        title: I18n.T("command.toggle"),
        description: I18n.T("command.toggleDescription"),
        keywords: "tokens per second tps tok/s throughput speed history hourly panel",
        group: I18n.T("group.view"),
        section: "session",
        bind: "mod+alt+s",
        slash: { name: "speed" },
        requiresSession: true,
        run: () => {
          Layout.TogglePanel("main");
          return null;
        },
      }),
    );
    registrations.push(
      ctx.AddSettingsPage({
        id: "settings",
        title: I18n.T("settings.title"),
        description: I18n.T("settings.description"),
        icon: "clock",
        entries: [
          {
            id: "tps-history-inline",
            title: I18n.T("settings.inline.title"),
            description: I18n.T("settings.inline.description"),
            keywords: "inline chat live tokens per second tps",
          },
          {
            id: "tps-history-pill",
            title: I18n.T("settings.pill.title"),
            description: I18n.T("settings.pill.description"),
            keywords: "composer pill summary",
          },
          {
            id: "tps-history-subagents",
            title: I18n.T("settings.subagents.title"),
            description: I18n.T("settings.subagents.description"),
            keywords: "subagents children family live history",
          },
          {
            id: "tps-history-minimal",
            title: I18n.T("settings.minimal.title"),
            description: I18n.T("settings.minimal.description"),
            keywords: "minimal working thinking inline click panel",
          },
          {
            id: "tps-history-live",
            title: I18n.T("settings.live.title"),
            description: I18n.T("settings.live.description"),
            keywords: "live rolling window seconds smooth speed",
          },
          {
            id: "tps-history-chart",
            title: I18n.T("settings.chart.title"),
            description: I18n.T("settings.chart.description"),
            keywords: "chart graph bars line sparkline volume tokens history",
          },
          {
            id: "tps-history-window",
            title: I18n.T("settings.window.title"),
            description: I18n.T("settings.window.description"),
            keywords: "history hours window chart table timezone",
          },
          {
            id: "tps-history-clear",
            title: I18n.T("settings.clear.title"),
            description: I18n.T("settings.clear.description"),
            keywords: "clear reset delete history samples",
          },
        ],
        render: settingsPage,
      }),
    );
  }

  register();
  I18n.Changed.Connect(() => register());

  const clock = setInterval(() => {
    if (readHistory().length || Composer.Model()?.providerId === "opencode-go") changed.Fire();
  }, 60000);

  ctx.Disposing.Connect(() => {
    clearInterval(clock);
    toolbarTarget = null;
    toolbarSlot.Withdraw();
    toolbarSlot = null;
    if (redrawTimer) clearTimeout(redrawTimer);
    for (const s of live.values()) clearTimeout(s.timer);
    live.clear();
    for (const reg of registrations) {
      if (reg && typeof reg.Withdraw === "function") reg.Withdraw();
    }
    registrations = [];
  });
});

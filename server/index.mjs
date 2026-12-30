// OpenCode v2 server part. The portable plugin and RPC definitions are plain
// objects; the host supplies the hook registry and validates events at runtime.
const meter = {
  type: "object",
  properties: { percent: { type: "number" }, resetsAt: { type: "integer" } },
  required: ["percent", "resetsAt"],
  additionalProperties: false,
};
const quota = {
  id: "tps-stats",
  methods: {},
  events: {
    quota: {
      schema: {
        type: "object",
        properties: {
          sessionID: { type: "string" },
          providerID: { type: "string" },
          short: meter,
          week: meter,
        },
        required: ["sessionID", "providerID"],
        additionalProperties: false,
      },
    },
  },
};

function numeric(value) {
  if (typeof value === "number") return value;
  return typeof value === "string" && /^\d{1,12}(?:\.\d+)?$/.test(value) ? Number(value) : NaN;
}

function addWindow(result, minutes, percent, reset) {
  const name = minutes === 300 ? "short" : minutes === 10080 ? "week" : null;
  const resetsAt = numeric(reset) * 1000;
  const now = Date.now();
  if (!name || !Number.isFinite(percent) || percent < 0 || percent > 100 ||
      !Number.isSafeInteger(resetsAt) || resetsAt <= now || resetsAt > now + (minutes + 5) * 60000) return;
  result[name] = { percent, resetsAt };
}

function fromHeaders(headers) {
  const result = {};
  for (const slot of ["primary", "secondary"]) {
    const prefix = `x-codex-${slot}-`;
    addWindow(result, numeric(headers.get(prefix + "window-minutes")),
      numeric(headers.get(prefix + "used-percent")), headers.get(prefix + "reset-at"));
  }
  return result;
}

function fromFrame(frame) {
  // Ignore normal traffic without parsing response text or tool data.
  if (typeof frame !== "string" || frame.length > 16384 || !frame.includes('"codex.rate_limits"')) return;
  const data = JSON.parse(frame);
  if (data?.type !== "codex.rate_limits" || (data.metered_limit_name ?? data.limit_name ?? "codex") !== "codex") return;
  const result = {};
  for (const window of [data.rate_limits?.primary, data.rate_limits?.secondary]) {
    if (window) addWindow(result, numeric(window.window_minutes), numeric(window.used_percent), window.reset_at);
  }
  return result;
}

export default {
  id: "opencode-tps-stats",
  async setup(ctx) {
    const { events } = await ctx.rpc.register(quota, {});
    async function observe(event) {
      try {
        const { sessionID, model: { providerID } } = event;
        if (providerID !== "openai") return;
        const windows = event.response
          ? fromHeaders(event.response.headers)
          : fromFrame(event.frame);
        if (!windows?.short && !windows?.week) return;
        await events.emit("quota", { sessionID, providerID, ...windows });
      } catch {
        // Malformed provider data or a closed event bus must never interrupt a reply.
      }
    }
    await ctx.session.hook("http.response", observe, { providerID: "openai" });
    await ctx.session.hook("experimental.ws.receive", observe, { providerID: "openai" });
  },
};

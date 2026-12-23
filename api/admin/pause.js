const {
  loadStore,
  saveStore,
  nowIso,
  isAdminAuthorized,
  buildDashboard,
  setNoStore,
} = require("../../lib/store");

module.exports = async function handler(req, res) {
  setNoStore(res);
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!isAdminAuthorized(req)) {
    return res.status(401).json({ error: "Invalid admin passcode." });
  }

  const store = await loadStore();
  if (!store.state.started) {
    return res.status(400).json({ error: "Start the event before pausing." });
  }

  const nowMs = Date.now();
  const ts = nowIso();
  if (!store.state.paused) {
    store.state.paused = true;
    store.state.pausedAt = ts;
  } else {
    if (store.state.pausedAt) {
      const pausedMs = new Date(store.state.pausedAt).getTime();
      if (Number.isFinite(pausedMs)) {
        store.state.pausedTotalSeconds =
          Number(store.state.pausedTotalSeconds || 0) + Math.max(0, (nowMs - pausedMs) / 1000);
      }
    }
    store.state.paused = false;
    store.state.pausedAt = null;
  }
  store.state.updatedAt = ts;
  await saveStore(store);
  return res.status(200).json(buildDashboard(store));
};

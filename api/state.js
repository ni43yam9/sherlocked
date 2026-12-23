const { loadStore, getElapsedSeconds, setNoStore } = require("../lib/store");

module.exports = async function handler(req, res) {
  setNoStore(res);
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const store = await loadStore();
  return res.status(200).json({
    started: Boolean(store.state.started),
    startedAt: store.state.startedAt || null,
    paused: Boolean(store.state.paused),
    pausedAt: store.state.pausedAt || null,
    pausedTotalSeconds: Math.round(Number(store.state.pausedTotalSeconds || 0) * 1000) / 1000,
    leaderboardVisible: Boolean(store.state.leaderboardVisible),
    updatedAt: store.state.updatedAt || null,
    elapsedSeconds: Math.round(getElapsedSeconds(store.state) * 100) / 100,
  });
};

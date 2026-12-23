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
  store.state.leaderboardVisible = !Boolean(store.state.leaderboardVisible);
  store.state.updatedAt = nowIso();
  await saveStore(store);
  return res.status(200).json(buildDashboard(store));
};

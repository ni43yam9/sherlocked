const { loadStore, buildDashboard, setNoStore } = require("../lib/store");

module.exports = async function handler(req, res) {
  setNoStore(res);
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const store = await loadStore();
  if (!store.state.leaderboardVisible) {
    return res.status(403).json({
      visible: false,
      error: "Leaderboard is currently hidden by the admin.",
    });
  }
  const dash = buildDashboard(store);
  return res.status(200).json({
    visible: true,
    leaderboard: dash.leaderboard,
    totalQuestions: dash.stats.totalQuestions,
  });
};

const { loadStore, buildPublicQuestions, setNoStore } = require("../lib/store");

module.exports = async function handler(req, res) {
  setNoStore(res);
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const q = req.query || {};
  const teamId = String(q.teamId || "").trim();
  const fallbackState = q.startedAt
    ? {
        startedAt: String(q.startedAt).trim(),
        paused: q.paused === "1" || q.paused === "true",
        pausedAt: q.pausedAt ? String(q.pausedAt).trim() : null,
        pausedTotalSeconds: Number(q.pausedTotalSeconds || 0),
      }
    : null;
  const store = await loadStore();
  return res.status(200).json(buildPublicQuestions(store, teamId, fallbackState));
};

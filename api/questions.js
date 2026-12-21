const { loadStore, buildPublicQuestions, setNoStore } = require("../lib/store");

module.exports = async function handler(req, res) {
  setNoStore(res);
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const teamId = String((req.query && req.query.teamId) || "").trim();
  const fallbackStartedAt = String((req.query && req.query.startedAt) || "").trim();
  const store = await loadStore();
  return res.status(200).json(buildPublicQuestions(store, teamId, fallbackStartedAt));
};

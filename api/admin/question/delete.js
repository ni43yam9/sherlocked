const {
  recomputeTeamScores,
  loadStore,
  saveStore,
  readBody,
  isAdminAuthorized,
  buildDashboard,
  setNoStore,
} = require("../../../lib/store");

module.exports = async function handler(req, res) {
  setNoStore(res);
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!isAdminAuthorized(req)) {
    return res.status(401).json({ error: "Invalid admin passcode." });
  }

  const data = await readBody(req);
  const qid = Number(data.id);
  if (!Number.isInteger(qid)) {
    return res.status(400).json({ error: "Valid question id is required." });
  }

  const store = await loadStore();
  if (!Array.isArray(store.questions)) store.questions = [];
  const before = store.questions.length;
  store.questions = store.questions.filter((q) => Number(q.id) !== qid);
  if (store.questions.length === before) {
    return res.status(404).json({ error: "Question not found." });
  }

  recomputeTeamScores(store);
  await saveStore(store);
  return res.status(200).json(buildDashboard(store));
};

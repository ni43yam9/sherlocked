const {
  findTeamKey,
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
  const teamId = String(data.teamId || "").trim();
  if (!teamId) {
    return res.status(400).json({ error: "Team ID is required." });
  }

  const store = await loadStore();
  const key = findTeamKey(store.teams, teamId);
  if (!key) {
    return res.status(404).json({ error: "Team not found." });
  }

  delete store.teams[key];
  await saveStore(store);
  return res.status(200).json(buildDashboard(store));
};

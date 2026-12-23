const {
  findTeamKey,
  loadStore,
  saveStore,
  nowIso,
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
  const name = String(data.name || "").trim();
  const teamId = String(data.teamId || "").trim();

  if (!name || !teamId) {
    return res.status(400).json({ error: "Both Team Name and Team ID are required." });
  }

  const store = await loadStore();
  if (findTeamKey(store.teams, teamId)) {
    return res.status(409).json({ error: `Team ID '${teamId}' already exists.` });
  }

  store.teams[teamId] = {
    teamId,
    name,
    loggedInAt: nowIso(),
    agreed: false,
    score: 0,
    answered: 0,
    solvedIds: [],
    lastSubmitAt: null,
    isDemo: false,
  };
  await saveStore(store);
  return res.status(200).json(buildDashboard(store));
};

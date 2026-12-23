const {
  DEFAULT_TEAM_PASSWORD,
  findTeamKey,
  loadStore,
  saveStore,
  nowIso,
  readBody,
  setNoStore,
} = require("../../lib/store");

module.exports = async function handler(req, res) {
  setNoStore(res);
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const data = await readBody(req);
  const teamId = String(data.teamId || "").trim();
  const password = String(data.password || "").trim();

  if (!teamId || !password) {
    return res.status(400).json({ error: "Team ID and Password are required." });
  }

  const store = await loadStore();
  const key = findTeamKey(store.teams, teamId);
  if (!key) {
    return res.status(404).json({
      error: "Team ID not found. Please ask the admin to add your team.",
    });
  }

  const expectedPass = String(store.state.teamPassword || DEFAULT_TEAM_PASSWORD);
  if (password !== expectedPass) {
    return res.status(401).json({ error: "Incorrect password. Check with the admin." });
  }

  const team = store.teams[key];
  team.lastLoginAt = nowIso();
  await saveStore(store);

  return res.status(200).json({
    ok: true,
    team: {
      teamId: team.teamId,
      name: team.name,
      agreed: Boolean(team.agreed),
    },
  });
};

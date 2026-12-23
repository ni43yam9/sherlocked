const {
  findTeamKey,
  loadStore,
  saveStore,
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
  const agreed = Boolean(data.agreed);

  if (!teamId) {
    return res.status(400).json({ error: "Team ID is required." });
  }

  const store = await loadStore();
  const key = findTeamKey(store.teams, teamId);
  if (!key) {
    return res.status(404).json({ error: "Team ID not found." });
  }
  if (agreed) {
    store.teams[key].agreed = true;
    await saveStore(store);
  }
  return res.status(200).json({ ok: true });
};

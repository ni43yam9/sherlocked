const { loadStore, saveStore, nowIso, readBody, setNoStore } = require("../../lib/store");

module.exports = async function handler(req, res) {
  setNoStore(res);
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const data = await readBody(req);
  const teamId = String(data.teamId || "").trim();
  const name = String(data.name || "").trim();
  const agreed = Boolean(data.agreed);

  if (!teamId || !name) {
    return res.status(400).json({ error: "Team Name and Team ID are required." });
  }

  const store = await loadStore();
  const existing = store.teams[teamId];
  if (existing) {
    existing.name = name;
    if (agreed) existing.agreed = true;
  } else {
    store.teams[teamId] = {
      teamId,
      name,
      loggedInAt: nowIso(),
      agreed,
      score: 0,
      answered: 0,
      solvedIds: [],
      lastSubmitAt: null,
      isDemo: false,
    };
  }
  await saveStore(store);
  return res.status(200).json({ ok: true });
};

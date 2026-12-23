const {
  loadStore,
  saveStore,
  nowIso,
  readBody,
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

  const data = await readBody(req);
  const newPass = String(data.password || "").trim();
  if (newPass.length < 3) {
    return res.status(400).json({ error: "Universal password must be at least 3 characters." });
  }

  const store = await loadStore();
  store.state.teamPassword = newPass;
  store.state.updatedAt = nowIso();
  await saveStore(store);
  return res.status(200).json(buildDashboard(store));
};

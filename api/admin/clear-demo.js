const {
  loadStore,
  saveStore,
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
  const store = await loadStore();
  for (const tid of Object.keys(store.teams)) {
    if (store.teams[tid] && store.teams[tid].isDemo) {
      delete store.teams[tid];
    }
  }
  await saveStore(store);
  return res.status(200).json(buildDashboard(store));
};

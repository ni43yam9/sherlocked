const { loadStore, getElapsedSeconds, setNoStore } = require("../lib/store");

module.exports = async function handler(req, res) {
  setNoStore(res);
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const store = await loadStore();
  return res.status(200).json({
    ...store.state,
    elapsedSeconds: Math.round(getElapsedSeconds(store.state) * 100) / 100,
  });
};

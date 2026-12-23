const {
  isValidImageUrl,
  isValidImageDataUrl,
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
  const imageData = String(data.imageData || "").trim();
  const imageUrl = String(data.image || "").trim();
  const answer = String(data.answer || "").trim();
  const title = String(data.title || "").trim();

  if (!answer) {
    return res.status(400).json({ error: "Enter the correct answer for this question." });
  }

  let storedImage = "";
  if (imageData) {
    if (!isValidImageDataUrl(imageData)) {
      return res.status(400).json({
        error: "Invalid or oversized image file (PNG, JPG, WEBP, GIF up to ~2 MB).",
      });
    }
    storedImage = imageData;
  } else if (imageUrl && isValidImageUrl(imageUrl)) {
    storedImage = imageUrl;
  } else {
    return res.status(400).json({
      error: "Please drag & drop or upload a question image.",
    });
  }

  const store = await loadStore();
  if (!Array.isArray(store.questions)) store.questions = [];
  const nextId = store.questions.reduce((m, q) => Math.max(m, Number(q.id) || 0), 0) + 1;
  const displayTitle = title || `Question ${String(store.questions.length + 1).padStart(2, "0")}`;

  store.questions.push({
    id: nextId,
    title: displayTitle,
    image: storedImage,
    answer,
  });

  recomputeTeamScores(store);
  await saveStore(store);
  return res.status(200).json(buildDashboard(store));
};

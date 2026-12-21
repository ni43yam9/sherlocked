const {
  QUESTIONS,
  HAS_REDIS,
  loadStore,
  saveStore,
  getElapsedSeconds,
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
  const name = String(data.name || "").trim();
  const qIndex = data.questionIndex;
  const answer = String(data.answer || "").trim().toLowerCase();
  const fallbackStartedAt = String(data.startedAt || "").trim();

  if (!teamId || !Number.isInteger(qIndex) || qIndex < 0 || qIndex >= QUESTIONS.length) {
    return res.status(400).json({ error: "Invalid submission." });
  }

  const q = QUESTIONS[qIndex];
  const store = await loadStore();

  let started = Boolean(store.state.started);
  let elapsed = getElapsedSeconds(store.state);
  if (!HAS_REDIS && !started && fallbackStartedAt) {
    const t = new Date(fallbackStartedAt).getTime();
    if (Number.isFinite(t) && t > 0) {
      started = true;
      elapsed = Math.max(0, (Date.now() - t) / 1000);
    }
  }

  if (!started) {
    return res.status(403).json({ error: "The event has not started yet." });
  }

  if (elapsed < q.unlockAfterSeconds) {
    const remaining = Math.max(1, Math.ceil(q.unlockAfterSeconds - elapsed));
    return res.status(403).json({
      error: `This level is locked for another ${remaining}s.`,
      remainingSeconds: remaining,
    });
  }

  const expected = String(q.answer || "").trim().toLowerCase();
  const isCorrect = answer === expected;

  let team = store.teams[teamId];
  if (!team) {
    team = {
      teamId,
      name: name || teamId,
      loggedInAt: nowIso(),
      agreed: true,
      score: 0,
      answered: 0,
      solvedIds: [],
      lastSubmitAt: null,
      isDemo: false,
    };
    store.teams[teamId] = team;
  }

  if (!Array.isArray(team.solvedIds)) team.solvedIds = [];
  const alreadySolved = team.solvedIds.includes(q.id);
  if (isCorrect && !alreadySolved) {
    team.solvedIds.push(q.id);
    team.score = team.solvedIds.length;
  }
  team.answered = Math.max(team.answered || 0, isCorrect ? team.solvedIds.length : qIndex + 1);
  team.lastSubmitAt = nowIso();

  await saveStore(store);
  return res.status(200).json({
    ok: true,
    correct: isCorrect,
    alreadySolved,
    score: team.score,
  });
};

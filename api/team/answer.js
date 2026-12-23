const {
  HAS_REDIS,
  findTeamKey,
  getElapsedSeconds,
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
  const name = String(data.name || "").trim();
  const qIndex = data.questionIndex;
  const answer = String(data.answer || "").trim().toLowerCase();
  const fallbackStartedAt = String(data.startedAt || "").trim();

  const store = await loadStore();
  const qs = Array.isArray(store.questions) ? store.questions : [];

  if (!teamId || !Number.isInteger(qIndex) || qIndex < 0 || qIndex >= qs.length) {
    return res.status(400).json({ error: "Invalid submission." });
  }

  const q = qs[qIndex];

  let started = Boolean(store.state.started);
  let paused = Boolean(store.state.paused);
  if (!HAS_REDIS && !started && fallbackStartedAt) {
    const t = new Date(fallbackStartedAt).getTime();
    if (Number.isFinite(t) && t > 0) {
      started = true;
      paused = Boolean(data.paused);
    }
  }

  if (!started) {
    return res.status(403).json({ error: "The event has not started yet." });
  }
  if (paused) {
    return res.status(403).json({ error: "The quiz is currently paused by the admin." });
  }

  const teamKey = findTeamKey(store.teams, teamId);
  let team = teamKey ? store.teams[teamKey] : null;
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
  if (qIndex > 0 && !team.solvedIds.includes(qs[qIndex - 1].id)) {
    const prevNum = String(qIndex).padStart(2, "0");
    const curNum = String(qIndex + 1).padStart(2, "0");
    return res.status(403).json({
      error: `Solve Question ${prevNum} first to unlock Question ${curNum}.`,
    });
  }

  const expected = String(q.answer || "").trim().toLowerCase();
  const isCorrect = answer === expected;

  const alreadySolved = team.solvedIds.includes(q.id);
  if (isCorrect && !alreadySolved) {
    team.solvedIds.push(q.id);
    team.score = team.solvedIds.length;
  }
  team.answered = Math.max(team.answered || 0, isCorrect ? team.solvedIds.length : qIndex + 1);
  team.lastSubmitAt = nowIso();
  if (qs.length > 0 && team.solvedIds.length >= qs.length) {
    if (!team.completed || team.completionTimeSeconds == null) {
      team.completed = true;
      team.completionTimeSeconds = Math.round(getElapsedSeconds(store.state) * 100) / 100;
    }
  }

  await saveStore(store);
  return res.status(200).json({
    ok: true,
    correct: isCorrect,
    alreadySolved,
    score: team.score,
    hasNext: qIndex + 1 < qs.length,
  });
};

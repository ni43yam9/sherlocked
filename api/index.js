// Single consolidated Vercel Serverless Function router for all /api/* endpoints.
// Keeps the deployment to 1 Serverless Function (well within Vercel Hobby's 12-function limit).

const {
  HAS_REDIS,
  DEFAULT_TEAM_PASSWORD,
  isValidImageUrl,
  isValidImageDataUrl,
  recomputeTeamScores,
  findTeamKey,
  nowIso,
  loadStore,
  saveStore,
  getElapsedSeconds,
  isAdminAuthorized,
  setNoStore,
  readBody,
  buildPublicQuestions,
  buildDashboard,
} = require("../lib/store");

function resolveRoutePath(req) {
  // Prefer explicit rewrite query param when routed via vercel.json rewrite
  const rawUrl = String(req.url || "/");
  const qIndex = rawUrl.indexOf("?");
  const urlPath = qIndex === -1 ? rawUrl : rawUrl.slice(0, qIndex);
  const query = {};

  if (req.query && typeof req.query === "object") {
    Object.assign(query, req.query);
  } else if (qIndex !== -1) {
    const params = new URLSearchParams(rawUrl.slice(qIndex + 1));
    for (const [k, v] of params.entries()) {
      query[k] = v;
    }
  }

  let route = urlPath;
  if (query.__path) {
    const clean = String(query.__path).replace(/^\/+/, "").replace(/\/+$/, "");
    route = "/api/" + clean;
  } else {
    route = route.replace(/\/+$/, "") || "/";
  }

  return { route, query };
}

function requireAdmin(req, res) {
  if (!isAdminAuthorized(req)) {
    res.status(401).json({ error: "Invalid admin passcode." });
    return false;
  }
  return true;
}

module.exports = async function handler(req, res) {
  setNoStore(res);
  const method = String(req.method || "GET").toUpperCase();
  const { route, query } = resolveRoutePath(req);

  try {
    // ------------------------------------------------------------------
    // Public GET endpoints
    // ------------------------------------------------------------------
    if (route === "/api/state") {
      if (method !== "GET") return res.status(405).json({ error: "Method not allowed" });
      const store = await loadStore();
      return res.status(200).json({
        started: Boolean(store.state.started),
        startedAt: store.state.startedAt || null,
        paused: Boolean(store.state.paused),
        pausedAt: store.state.pausedAt || null,
        pausedTotalSeconds: Math.round(Number(store.state.pausedTotalSeconds || 0) * 1000) / 1000,
        leaderboardVisible: Boolean(store.state.leaderboardVisible),
        updatedAt: store.state.updatedAt || null,
        elapsedSeconds: Math.round(getElapsedSeconds(store.state) * 100) / 100,
      });
    }

    if (route === "/api/questions") {
      if (method !== "GET") return res.status(405).json({ error: "Method not allowed" });
      const teamId = String(query.teamId || "").trim();
      const fallbackState = query.startedAt
        ? {
            startedAt: String(query.startedAt).trim(),
            paused: query.paused === "1" || query.paused === "true",
            pausedAt: query.pausedAt ? String(query.pausedAt).trim() : null,
            pausedTotalSeconds: Number(query.pausedTotalSeconds || 0),
          }
        : null;
      const store = await loadStore();
      return res.status(200).json(buildPublicQuestions(store, teamId, fallbackState));
    }

    if (route === "/api/leaderboard") {
      if (method !== "GET") return res.status(405).json({ error: "Method not allowed" });
      const store = await loadStore();
      if (!store.state.leaderboardVisible) {
        return res.status(403).json({
          visible: false,
          error: "Leaderboard is currently hidden by the admin.",
        });
      }
      const dash = buildDashboard(store);
      return res.status(200).json({
        visible: true,
        leaderboard: dash.leaderboard,
        totalQuestions: dash.stats.totalQuestions,
      });
    }

    // ------------------------------------------------------------------
    // Team POST endpoints
    // ------------------------------------------------------------------
    if (route === "/api/team/login") {
      if (method !== "POST") return res.status(405).json({ error: "Method not allowed" });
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
    }

    if (route === "/api/team/register") {
      if (method !== "POST") return res.status(405).json({ error: "Method not allowed" });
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
    }

    if (route === "/api/team/answer") {
      if (method !== "POST") return res.status(405).json({ error: "Method not allowed" });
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
    }

    // ------------------------------------------------------------------
    // Admin endpoints (all require valid X-Admin-Key)
    // ------------------------------------------------------------------
    if (route === "/api/admin/dashboard") {
      if (method !== "GET") return res.status(405).json({ error: "Method not allowed" });
      if (!requireAdmin(req, res)) return;
      const store = await loadStore();
      return res.status(200).json(buildDashboard(store));
    }

    if (route === "/api/admin/login") {
      if (method !== "POST") return res.status(405).json({ error: "Method not allowed" });
      if (!requireAdmin(req, res)) return;
      const store = await loadStore();
      return res.status(200).json({ ok: true, ...buildDashboard(store) });
    }

    if (route === "/api/admin/start") {
      if (method !== "POST") return res.status(405).json({ error: "Method not allowed" });
      if (!requireAdmin(req, res)) return;
      const store = await loadStore();
      const ts = nowIso();
      store.state = {
        ...store.state,
        started: true,
        startedAt: ts,
        paused: false,
        pausedAt: null,
        pausedTotalSeconds: 0,
        updatedAt: ts,
      };
      await saveStore(store);
      return res.status(200).json(buildDashboard(store));
    }

    if (route === "/api/admin/pause") {
      if (method !== "POST") return res.status(405).json({ error: "Method not allowed" });
      if (!requireAdmin(req, res)) return;
      const store = await loadStore();
      if (!store.state.started) {
        return res.status(400).json({ error: "Start the event before pausing." });
      }
      const nowMs = Date.now();
      const ts = nowIso();
      if (!store.state.paused) {
        store.state.paused = true;
        store.state.pausedAt = ts;
      } else {
        if (store.state.pausedAt) {
          const pausedMs = new Date(store.state.pausedAt).getTime();
          if (Number.isFinite(pausedMs)) {
            store.state.pausedTotalSeconds =
              Number(store.state.pausedTotalSeconds || 0) + Math.max(0, (nowMs - pausedMs) / 1000);
          }
        }
        store.state.paused = false;
        store.state.pausedAt = null;
      }
      store.state.updatedAt = ts;
      await saveStore(store);
      return res.status(200).json(buildDashboard(store));
    }

    if (route === "/api/admin/stop") {
      if (method !== "POST") return res.status(405).json({ error: "Method not allowed" });
      if (!requireAdmin(req, res)) return;
      const store = await loadStore();
      const ts = nowIso();
      store.state = {
        ...store.state,
        started: false,
        startedAt: null,
        paused: false,
        pausedAt: null,
        pausedTotalSeconds: 0,
        updatedAt: ts,
      };
      await saveStore(store);
      return res.status(200).json(buildDashboard(store));
    }

    if (route === "/api/admin/clear-demo") {
      if (method !== "POST") return res.status(405).json({ error: "Method not allowed" });
      if (!requireAdmin(req, res)) return;
      const store = await loadStore();
      for (const tid of Object.keys(store.teams)) {
        if (store.teams[tid] && store.teams[tid].isDemo) {
          delete store.teams[tid];
        }
      }
      await saveStore(store);
      return res.status(200).json(buildDashboard(store));
    }

    if (route === "/api/admin/leaderboard-toggle") {
      if (method !== "POST") return res.status(405).json({ error: "Method not allowed" });
      if (!requireAdmin(req, res)) return;
      const store = await loadStore();
      store.state.leaderboardVisible = !Boolean(store.state.leaderboardVisible);
      store.state.updatedAt = nowIso();
      await saveStore(store);
      return res.status(200).json(buildDashboard(store));
    }

    if (route === "/api/admin/team-password") {
      if (method !== "POST") return res.status(405).json({ error: "Method not allowed" });
      if (!requireAdmin(req, res)) return;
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
    }

    if (route === "/api/admin/team/add") {
      if (method !== "POST") return res.status(405).json({ error: "Method not allowed" });
      if (!requireAdmin(req, res)) return;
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
    }

    if (route === "/api/admin/team/delete") {
      if (method !== "POST") return res.status(405).json({ error: "Method not allowed" });
      if (!requireAdmin(req, res)) return;
      const data = await readBody(req);
      const teamId = String(data.teamId || "").trim();
      if (!teamId) {
        return res.status(400).json({ error: "Team ID is required." });
      }
      const store = await loadStore();
      const key = findTeamKey(store.teams, teamId);
      if (!key) {
        return res.status(404).json({ error: "Team not found." });
      }
      delete store.teams[key];
      await saveStore(store);
      return res.status(200).json(buildDashboard(store));
    }

    if (route === "/api/admin/question/add") {
      if (method !== "POST") return res.status(405).json({ error: "Method not allowed" });
      if (!requireAdmin(req, res)) return;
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
        return res.status(400).json({ error: "Please drag & drop or upload a question image." });
      }
      const store = await loadStore();
      if (!Array.isArray(store.questions)) store.questions = [];
      const nextId = store.questions.reduce((m, q) => Math.max(m, Number(q.id) || 0), 0) + 1;
      store.questions.push({
        id: nextId,
        title: title || `Question ${String(store.questions.length + 1).padStart(2, "0")}`,
        image: storedImage,
        answer,
      });
      recomputeTeamScores(store);
      await saveStore(store);
      return res.status(200).json(buildDashboard(store));
    }

    if (route === "/api/admin/question/delete") {
      if (method !== "POST") return res.status(405).json({ error: "Method not allowed" });
      if (!requireAdmin(req, res)) return;
      const data = await readBody(req);
      const qid = Number(data.id);
      if (!Number.isInteger(qid)) {
        return res.status(400).json({ error: "Valid question id is required." });
      }
      const store = await loadStore();
      if (!Array.isArray(store.questions)) store.questions = [];
      const before = store.questions.length;
      store.questions = store.questions.filter((q) => Number(q.id) !== qid);
      if (store.questions.length === before) {
        return res.status(404).json({ error: "Question not found." });
      }
      recomputeTeamScores(store);
      await saveStore(store);
      return res.status(200).json(buildDashboard(store));
    }

    return res.status(404).json({ error: "Not found" });
  } catch (err) {
    console.error("API error:", route, err);
    return res.status(500).json({ error: "Internal server error." });
  }
};

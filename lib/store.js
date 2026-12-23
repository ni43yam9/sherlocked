// Zero-dependency state store for Vercel serverless functions.
// Uses Upstash Redis / Vercel KV REST API automatically when env vars are set:
//   KV_REST_API_URL + KV_REST_API_TOKEN
//   or UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
// Falls back to globalThis in-memory state when no Redis env vars are configured.

const { ADMIN_PASSCODE, INITIAL_QUESTIONS } = require("./data");

function cloneInitialQuestions() {
  return INITIAL_QUESTIONS.map((q) => ({ ...q }));
}

const DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;
const MAX_DATA_URL_LEN = 3 * 1024 * 1024; // ~2.2 MB binary image cap for Redis/serverless

function isValidImageUrl(url) {
  const u = String(url || "").trim();
  return u.startsWith("https://") || u.startsWith("http://") || u.startsWith("assets/");
}

function isValidImageDataUrl(dataUrl) {
  const s = String(dataUrl || "").trim();
  return s.length > 0 && s.length <= MAX_DATA_URL_LEN && DATA_URL_RE.test(s);
}

function recomputeTeamScores(store) {
  const qs = Array.isArray(store.questions) ? store.questions : [];
  const validIds = new Set(qs.map((q) => q.id));
  const totalQ = qs.length;
  for (const team of Object.values(store.teams)) {
    const solved = Array.isArray(team.solvedIds)
      ? team.solvedIds.filter((qid) => validIds.has(qid))
      : [];
    team.solvedIds = solved;
    team.score = solved.length;
    team.answered = Math.min(Number(team.answered || 0), totalQ);
    if (team.answered < solved.length) team.answered = solved.length;
    if (totalQ > 0 && solved.length >= totalQ) {
      team.completed = true;
      if (team.completionTimeSeconds == null) {
        team.completionTimeSeconds = Math.round(getElapsedSeconds(store.state) * 100) / 100;
      }
    } else {
      team.completed = false;
      team.completionTimeSeconds = null;
    }
  }
}

const REDIS_URL =
  process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
const REDIS_TOKEN =
  process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
const HAS_REDIS = Boolean(REDIS_URL && REDIS_TOKEN);
const STORE_KEY = "sherlocked_store_v1";
const DEFAULT_TEAM_PASSWORD = process.env.SHERLOCKED_TEAM_PASS || "SHERLOCK";

function findTeamKey(teams, teamId) {
  const needle = String(teamId || "").trim().toLowerCase();
  if (!needle) return null;
  for (const k of Object.keys(teams)) {
    if (k.toLowerCase() === needle) return k;
  }
  return null;
}

function nowIso() {
  return new Date().toISOString();
}

function createInitialStore() {
  const now = nowIso();
  return {
    state: {
      started: false,
      startedAt: null,
      paused: false,
      pausedAt: null,
      pausedTotalSeconds: 0,
      leaderboardVisible: false,
      updatedAt: now,
      teamPassword: DEFAULT_TEAM_PASSWORD,
    },
    questions: cloneInitialQuestions(),
    teams: {
      "DEMO-01": {
        teamId: "DEMO-01",
        name: "Baker Street Irregulars (Sample)",
        loggedInAt: now,
        agreed: false,
        score: 0,
        answered: 0,
        solvedIds: [],
        lastSubmitAt: null,
        isDemo: true,
      },
      "DEMO-02": {
        teamId: "DEMO-02",
        name: "Inspector Lestrade (Sample)",
        loggedInAt: now,
        agreed: false,
        score: 0,
        answered: 0,
        solvedIds: [],
        lastSubmitAt: null,
        isDemo: true,
      },
      "DEMO-03": {
        teamId: "DEMO-03",
        name: "The Red-Headed League (Sample)",
        loggedInAt: now,
        agreed: false,
        score: 0,
        answered: 0,
        solvedIds: [],
        lastSubmitAt: null,
        isDemo: true,
      },
    },
  };
}

async function redisCmd(command) {
  const res = await fetch(REDIS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${REDIS_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(command),
  });
  if (!res.ok) {
    throw new Error(`Redis error (${res.status})`);
  }
  const data = await res.json();
  return data.result;
}

async function loadStore() {
  if (HAS_REDIS) {
    const raw = await redisCmd(["GET", STORE_KEY]);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.state && parsed.teams) {
          if (!Array.isArray(parsed.questions)) {
            parsed.questions = cloneInitialQuestions();
          }
          return parsed;
        }
      } catch {
        // reset if malformed
      }
    }
    const fresh = createInitialStore();
    await saveStore(fresh);
    return fresh;
  }

  if (!globalThis.__sherlockedStore) {
    globalThis.__sherlockedStore = createInitialStore();
  }
  return globalThis.__sherlockedStore;
}

async function saveStore(store) {
  if (HAS_REDIS) {
    await redisCmd(["SET", STORE_KEY, JSON.stringify(store)]);
    return;
  }
  globalThis.__sherlockedStore = store;
}

function getElapsedSeconds(state) {
  if (!state || !state.started || !state.startedAt) return 0;
  const startMs = new Date(state.startedAt).getTime();
  const refMs =
    state.paused && state.pausedAt
      ? new Date(state.pausedAt).getTime()
      : Date.now();
  const pausedTotal = Number(state.pausedTotalSeconds || 0);
  const diff = (refMs - startMs) / 1000 - pausedTotal;
  return Number.isFinite(diff) && diff > 0 ? diff : 0;
}

function isAdminAuthorized(req) {
  const key = String(req.headers["x-admin-key"] || "").trim();
  return key === ADMIN_PASSCODE;
}

function setNoStore(res) {
  res.setHeader("Cache-Control", "no-store");
}

async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return await new Promise((resolve) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
    req.on("error", () => resolve({}));
  });
}

function buildPublicQuestions(store, teamId, fallbackState) {
  let started = Boolean(store.state.started);
  let startedAtOut = store.state.startedAt;
  let paused = Boolean(store.state.paused);
  let pausedAtOut = store.state.pausedAt || null;
  let pausedTotalOut = Number(store.state.pausedTotalSeconds || 0);
  let elapsed = getElapsedSeconds(store.state);

  // Only when NO Redis is connected yet (temporary memory mode on Vercel),
  // allow same-browser localStorage state so testing across tabs works immediately.
  if (!HAS_REDIS && !started && fallbackState && fallbackState.startedAt) {
    const t = new Date(fallbackState.startedAt).getTime();
    if (Number.isFinite(t) && t > 0) {
      started = true;
      startedAtOut = fallbackState.startedAt;
      paused = Boolean(fallbackState.paused);
      pausedAtOut = fallbackState.pausedAt || null;
      pausedTotalOut = Number(fallbackState.pausedTotalSeconds || 0);
      elapsed = getElapsedSeconds({
        started: true,
        startedAt: startedAtOut,
        paused,
        pausedAt: pausedAtOut,
        pausedTotalSeconds: pausedTotalOut,
      });
    }
  }

  const teamKey = teamId ? findTeamKey(store.teams, teamId) : null;
  const team = teamKey ? store.teams[teamKey] : null;
  const solvedSet = new Set(team && Array.isArray(team.solvedIds) ? team.solvedIds : []);

  const qs = Array.isArray(store.questions) ? store.questions : [];
  const items = qs.map((q, idx) => {
    const prevSolved = idx === 0 || solvedSet.has(qs[idx - 1].id);
    const unlocked = started && prevSolved;
    if (unlocked) {
      return {
        id: q.id,
        index: idx,
        unlocked: true,
        title: q.title,
        image: q.image,
        solved: solvedSet.has(q.id),
      };
    }
    return {
      id: q.id,
      index: idx,
      unlocked: false,
      title: `Question ${String(idx + 1).padStart(2, "0")} (Locked)`,
      image: null,
      solved: false,
    };
  });

  return {
    started,
    startedAt: startedAtOut,
    paused,
    pausedAt: pausedAtOut,
    pausedTotalSeconds: Math.round(pausedTotalOut * 1000) / 1000,
    leaderboardVisible: Boolean(store.state.leaderboardVisible),
    storageMode: HAS_REDIS ? "redis" : "memory",
    elapsedSeconds: Math.round(elapsed * 100) / 100,
    total: qs.length,
    questions: items,
  };
}

function buildDashboard(store) {
  const started = Boolean(store.state.started);
  const elapsed = getElapsedSeconds(store.state);

  const teamsList = Object.values(store.teams).map((t) => {
    const copy = { ...t };
    delete copy.solvedIds;
    return copy;
  });

  // Minimum completion time wins:
  // 1) Finished teams first, sorted by lowest completionTimeSeconds ascending
  // 2) In-progress teams below, sorted by highest score then earliest lastSubmitAt
  const leaderboard = [...teamsList].sort((a, b) => {
    const aDone = a.completed && a.completionTimeSeconds != null ? 0 : 1;
    const bDone = b.completed && b.completionTimeSeconds != null ? 0 : 1;
    if (aDone !== bDone) return aDone - bDone;
    if (aDone === 0) {
      const timeDiff = Number(a.completionTimeSeconds) - Number(b.completionTimeSeconds);
      if (timeDiff !== 0) return timeDiff;
    }
    const scoreDiff = (b.score || 0) - (a.score || 0);
    if (scoreDiff !== 0) return scoreDiff;
    return String(a.lastSubmitAt || "9999").localeCompare(String(b.lastSubmitAt || "9999"));
  });

  const qs = Array.isArray(store.questions) ? store.questions : [];
  const adminQuestions = qs.map((q, idx) => ({
    id: q.id,
    index: idx,
    title: q.title || `Question ${String(idx + 1).padStart(2, "0")}`,
    image: q.image || "",
    answer: q.answer || "",
  }));

  return {
    state: {
      started: Boolean(store.state.started),
      startedAt: store.state.startedAt || null,
      paused: Boolean(store.state.paused),
      pausedAt: store.state.pausedAt || null,
      pausedTotalSeconds: Math.round(Number(store.state.pausedTotalSeconds || 0) * 1000) / 1000,
      leaderboardVisible: Boolean(store.state.leaderboardVisible),
      updatedAt: store.state.updatedAt || nowIso(),
      elapsedSeconds: Math.round(elapsed * 100) / 100,
    },
    teamPassword: store.state.teamPassword || DEFAULT_TEAM_PASSWORD,
    storageMode: HAS_REDIS ? "redis" : "memory",
    teams: teamsList,
    leaderboard,
    questions: adminQuestions,
    stats: {
      totalTeams: teamsList.length,
      agreedTeams: teamsList.filter((t) => t.agreed).length,
      completedTeams: teamsList.filter((t) => (t.answered || 0) >= qs.length && qs.length > 0).length,
      totalQuestions: qs.length,
    },
  };
}

module.exports = {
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
};

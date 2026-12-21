// Zero-dependency state store for Vercel serverless functions.
// Uses Upstash Redis / Vercel KV REST API automatically when env vars are set:
//   KV_REST_API_URL + KV_REST_API_TOKEN
//   or UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
// Falls back to globalThis in-memory state when no Redis env vars are configured.

const { ADMIN_PASSCODE, QUESTIONS } = require("./data");

const REDIS_URL =
  process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
const REDIS_TOKEN =
  process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
const HAS_REDIS = Boolean(REDIS_URL && REDIS_TOKEN);
const STORE_KEY = "sherlocked_store_v1";

function nowIso() {
  return new Date().toISOString();
}

function createInitialStore() {
  const now = nowIso();
  return {
    state: {
      started: false,
      startedAt: null,
      updatedAt: now,
    },
    teams: {
      "DEMO-01": {
        teamId: "DEMO-01",
        name: "Baker Street Irregulars (Sample)",
        loggedInAt: now,
        agreed: true,
        score: 12,
        answered: 12,
        solvedIds: Array.from({ length: 12 }, (_, i) => i + 1),
        lastSubmitAt: now,
        isDemo: true,
      },
      "DEMO-02": {
        teamId: "DEMO-02",
        name: "Inspector Lestrade (Sample)",
        loggedInAt: now,
        agreed: true,
        score: 9,
        answered: 10,
        solvedIds: Array.from({ length: 9 }, (_, i) => i + 1),
        lastSubmitAt: now,
        isDemo: true,
      },
      "DEMO-03": {
        teamId: "DEMO-03",
        name: "The Red-Headed League (Sample)",
        loggedInAt: now,
        agreed: true,
        score: 6,
        answered: 7,
        solvedIds: Array.from({ length: 6 }, (_, i) => i + 1),
        lastSubmitAt: now,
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
        if (parsed && parsed.state && parsed.teams) return parsed;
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
  const diff = (Date.now() - new Date(state.startedAt).getTime()) / 1000;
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

function buildPublicQuestions(store, teamId, fallbackStartedAt) {
  let started = Boolean(store.state.started);
  let startedAtOut = store.state.startedAt;
  let elapsed = getElapsedSeconds(store.state);

  // Only when NO Redis is connected yet (temporary memory mode on Vercel),
  // allow same-browser localStorage start timestamp so testing across tabs works immediately.
  if (!HAS_REDIS && !started && fallbackStartedAt) {
    const t = new Date(fallbackStartedAt).getTime();
    if (Number.isFinite(t) && t > 0) {
      started = true;
      startedAtOut = fallbackStartedAt;
      elapsed = Math.max(0, (Date.now() - t) / 1000);
    }
  }

  const team = teamId ? store.teams[teamId] : null;
  const solvedSet = new Set(team && Array.isArray(team.solvedIds) ? team.solvedIds : []);

  const items = QUESTIONS.map((q, idx) => {
    const unlockAt = Number(q.unlockAfterSeconds);
    if (started && elapsed >= unlockAt) {
      return {
        id: q.id,
        index: idx,
        unlocked: true,
        title: q.title,
        image: q.image,
        unlockAfterSeconds: unlockAt,
        remainingSeconds: 0,
        solved: solvedSet.has(q.id),
      };
    }
    const remaining = started ? Math.max(1, Math.ceil(unlockAt - elapsed)) : unlockAt;
    return {
      id: q.id,
      index: idx,
      unlocked: false,
      title: `Level ${String(idx + 1).padStart(2, "0")} (Locked)`,
      image: null,
      unlockAfterSeconds: unlockAt,
      remainingSeconds: remaining,
      solved: false,
    };
  });

  return {
    started,
    startedAt: startedAtOut,
    storageMode: HAS_REDIS ? "redis" : "memory",
    elapsedSeconds: Math.round(elapsed * 100) / 100,
    total: QUESTIONS.length,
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

  const leaderboard = [...teamsList].sort((a, b) => {
    const scoreDiff = (b.score || 0) - (a.score || 0);
    if (scoreDiff !== 0) return scoreDiff;
    const ansDiff = (b.answered || 0) - (a.answered || 0);
    if (ansDiff !== 0) return ansDiff;
    return String(a.lastSubmitAt || "9999").localeCompare(String(b.lastSubmitAt || "9999"));
  });

  const adminQuestions = QUESTIONS.map((q) => {
    const unlockAt = Number(q.unlockAfterSeconds);
    const unlocked = started && elapsed >= unlockAt;
    const remainingSeconds = started
      ? unlocked
        ? 0
        : Math.max(0, Math.ceil(unlockAt - elapsed))
      : unlockAt;
    return {
      ...q,
      unlocked,
      remainingSeconds,
    };
  });

  return {
    state: {
      ...store.state,
      elapsedSeconds: Math.round(elapsed * 100) / 100,
    },
    storageMode: HAS_REDIS ? "redis" : "memory",
    teams: teamsList,
    leaderboard,
    questions: adminQuestions,
    stats: {
      totalTeams: teamsList.length,
      agreedTeams: teamsList.filter((t) => t.agreed).length,
      completedTeams: teamsList.filter((t) => (t.answered || 0) >= QUESTIONS.length).length,
      totalQuestions: QUESTIONS.length,
    },
  };
}

module.exports = {
  QUESTIONS,
  HAS_REDIS,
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

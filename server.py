"""
Lightweight zero-dependency local server for Sherlocked.
Serves static files plus a live API for:
  - Admin login & dashboard (event start/stop, teams, leaderboard, questions)
  - Server-enforced timed image-based questions (51 Cloudinary levels;
    locked level URLs & answers are NEVER sent before their unlock time!)

Run: python server.py
Default Admin Passcode: 221B  (override via env var SHERLOCKED_ADMIN_PASS)
"""

import base64
import json
import os
import re
import threading
import uuid
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

HOST = "127.0.0.1"
PORT = 8000
ADMIN_PASSCODE = os.environ.get("SHERLOCKED_ADMIN_PASS", "221B")

# Seconds between each level unlocking after Admin clicks "Start Event Now".
# Change this single value (e.g. 60 = 1 min, 180 = 3 min, 300 = 5 min),
# or set a custom "unlockAfterSeconds" per level below.
UNLOCK_INTERVAL_SECONDS = 30

# All 51 real question image URLs (Level 1 through Level 51).
# Update each level's "answer" with your real answer (comparison is case-insensitive).
QUESTION_IMAGE_URLS = [
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300214/shldresources/lvl01_MU7gX05SUlAN58Z_funvi5.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300218/shldresources/lvl02_XBRlMR2Bv408Z0y_pf3mvm.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300225/shldresources/lvl03_sGluv2TChTbyLoB_fxmiwj.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300221/shldresources/lvl04_hZaxxYfjwblrEhY_yt98fc.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300224/shldresources/lvl05_ygY6N5PYDtTmjq1_o0g65g.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300226/shldresources/lvl06_7oQ2o8AVIslo3VH_kwtf65.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300229/shldresources/lvl07_Jq5cOs3CwoARERa_xnte4c.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300231/shldresources/lvl08_TEdfEYoV6OH262h_sl7tn2.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300234/shldresources/lvl09_EFKvhhu4Uho0sDu_owwuu5.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300236/shldresources/lvl10_rIxcu4yJNt5vKvY_cvfoei.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300241/shldresources/lvl11_RGHu37CoGCCk3Tj_mtvuoh.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300239/shldresources/lvl12_qJDifgDb1kcZ96b_lig1ru.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299739/shldresources/lvl13_A9hix5xDKBRVJBN_dguhny.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299740/shldresources/lvl14_I8mJoXfVyMX6Ylh_yf378j.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299740/shldresources/lvl15_wyMYYV66DwA0cZW_qtvwsw.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299742/shldresources/lvl16_bNWJYkDWYYDQf5R_epjwjf.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299744/shldresources/lvl17_STUqsrDE0AQagnW_uowqum.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299749/shldresources/lvl18_WbhjfaCyeEvDWyD_h5urtm.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300246/shldresources/lvl19_xyLKcvKPxarCzwE_zkcfrw.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299750/shldresources/lvl20_mJL4FWRTQ4V7OSn_gftsvm.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299751/shldresources/lvl21_cT4GWvqVjF28zJJ_ihp5tq.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299754/shldresources/lvl22_40fTguejYrQwr3P_zya4cz.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299756/shldresources/lvl23_Qj05adFwo3dS38l_dfaty2.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299758/shldresources/lvl24_zPBK95BbONxkG8p_qdpqqm.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299760/shldresources/lvl25__cT4GWvqVjF28zJJ_rybbuy.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300248/shldresources/lvl26_KPSyI0ChDaaCdZH_f50kpx.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299763/shldresources/lvl27_0HmIsLpI7OZBG24_vbfwkz.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299765/shldresources/lvl28_ZnmzGaCE2FOQlYU_gsbdj3.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299767/shldresources/lvl29_a9UmcSoBZp8x9sy_n2yxxr.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299769/shldresources/lvl30_FQ8AZIf1bcPyciA_zrr8gd.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299772/shldresources/lvl31_XNDgKx4m7y64mtE_ajgld4.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300248/shldresources/lvl32_M2HHOxbMs29xB6g_ehb63b.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299775/shldresources/lvl33_CgT7SZdtScjRmuj_ppj6te.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299779/shldresources/lvl34_nSpa3hmO4nH4cDp_zz9kqa.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299780/shldresources/lvl35_988x5XndFkjWrXs_qyz6fs.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299781/shldresources/lvl36_BJUhtLK3ipCUaW7_z8p5lb.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299784/shldresources/lvl37_aeAAqr9TwxtJzBr_tzdcrr.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299788/shldresources/lvl38_LgwQwDjyIEVdUCn_ewboqd.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299790/shldresources/lvl39_wkeFQXMOuuozK6L_af2few.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299794/shldresources/lvl40_fQzCxzj0SQP8YFF_grltz9.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299857/shldresources/lvl41_PznPmcVAHYqtPW7_rj6kve.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299859/shldresources/lvl42_TZrp1344jzjgbcF_t3kojr.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299862/shldresources/lvl43_Ijf3qoceIckBJSX_mqe1hy.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299864/shldresources/lvl44_VbTM5ObMBF8h7TG_mexpt5.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299866/shldresources/lvl45_F8siTpQReir4gWB_qmlwjt.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712299897/shldresources/lvl46_JjWk2KcovrLPRww_mei3tq.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300209/shldresources/lvl47_uEII9oXd453ag0B_allyzb.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712300209/shldresources/lvl48_cVtGHsxGrfWDdvS_d5kif6.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712303451/shldresources/lvl49_PkiRYbaWjhQniTq_kjddst.jpg",
    "https://res.cloudinary.com/dzybbktyr/image/upload/v1712303459/shldresources/lvl50_ngtZ9JNlYgBVtOy_ai2xme.jpg",
    "https://res.cloudinary.com/dnnge30kx/image/upload/v1712340803/ibbiuzslt7j0ha2s8qpq.jpg",
]

# Optional per-level answer key overrides (key = 1-based level number, value = answer string).
# Any level not listed here defaults to "answer<N>" (e.g. "answer1") until you fill it in!
ANSWER_KEYS = {
    # 1: "your_answer_for_level_1",
    # 2: "your_answer_for_level_2",
}

INITIAL_QUESTIONS = [
    {
        "id": i + 1,
        "title": f"Question {i + 1:02d}" + (" — Final Question" if i == len(QUESTION_IMAGE_URLS) - 1 else ""),
        "image": url,
        "answer": ANSWER_KEYS.get(i + 1, f"answer{i + 1}"),
    }
    for i, url in enumerate(QUESTION_IMAGE_URLS)
]

QUESTIONS = [dict(q) for q in INITIAL_QUESTIONS]

DEFAULT_TEAM_PASSWORD = os.environ.get("SHERLOCKED_TEAM_PASS", "SHERLOCK")

DATA_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sherlocked_data.json")
UPLOADS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets", "uploads")
DATA_URL_RE = re.compile(r"^data:image/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=\s]+)$", re.IGNORECASE)
MAX_UPLOAD_BYTES = 4 * 1024 * 1024  # 4 MB max per uploaded question image

_lock = threading.Lock()
_state = {
    "started": False,
    "startedAt": None,
    "paused": False,
    "pausedAt": None,
    "pausedTotalSeconds": 0.0,
    "leaderboardVisible": False,
    "updatedAt": datetime.now(timezone.utc).isoformat(),
    "teamPassword": DEFAULT_TEAM_PASSWORD,
}

_teams = {
    "DEMO-01": {
        "teamId": "DEMO-01",
        "name": "Baker Street Irregulars (Sample)",
        "loggedInAt": datetime.now(timezone.utc).isoformat(),
        "agreed": False,
        "score": 0,
        "answered": 0,
        "solvedIds": [],
        "lastSubmitAt": None,
        "isDemo": True,
    },
    "DEMO-02": {
        "teamId": "DEMO-02",
        "name": "Inspector Lestrade (Sample)",
        "loggedInAt": datetime.now(timezone.utc).isoformat(),
        "agreed": False,
        "score": 0,
        "answered": 0,
        "solvedIds": [],
        "lastSubmitAt": None,
        "isDemo": True,
    },
    "DEMO-03": {
        "teamId": "DEMO-03",
        "name": "The Red-Headed League (Sample)",
        "loggedInAt": datetime.now(timezone.utc).isoformat(),
        "agreed": False,
        "score": 0,
        "answered": 0,
        "solvedIds": [],
        "lastSubmitAt": None,
        "isDemo": True,
    },
}


def save_data_unlocked():
    """Persist state, questions, and team progress to disk (caller holds _lock)."""
    try:
        tmp = DATA_FILE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump({"state": _state, "teams": _teams, "questions": QUESTIONS}, f, indent=2)
        os.replace(tmp, DATA_FILE)
    except OSError as exc:
        print(f"Warning: could not save {DATA_FILE}: {exc}")


def load_data():
    """Load persisted state, questions, and team progress from disk on startup."""
    global _state, _teams, QUESTIONS
    if not os.path.exists(DATA_FILE):
        return
    try:
        with open(DATA_FILE, "r", encoding="utf-8") as f:
            payload = json.load(f)
        if isinstance(payload.get("state"), dict):
            _state.update(payload["state"])
        if isinstance(payload.get("teams"), dict):
            _teams = payload["teams"]
        if isinstance(payload.get("questions"), list):
            QUESTIONS = payload["questions"]
        print(f"Loaded {len(_teams)} team(s) and {len(QUESTIONS)} question(s) from {DATA_FILE}")
    except (OSError, json.JSONDecodeError) as exc:
        print(f"Warning: could not load {DATA_FILE}: {exc}")


def recompute_team_scores_unlocked():
    valid_ids = {q["id"] for q in QUESTIONS}
    total_q = len(QUESTIONS)
    for team in _teams.values():
        solved = [qid for qid in team.get("solvedIds", []) if qid in valid_ids]
        team["solvedIds"] = solved
        team["score"] = len(solved)
        team["answered"] = min(int(team.get("answered", 0)), total_q)
        if team["answered"] < len(solved):
            team["answered"] = len(solved)
        if total_q > 0 and len(solved) >= total_q:
            team["completed"] = True
            if team.get("completionTimeSeconds") is None:
                team["completionTimeSeconds"] = round(get_elapsed_seconds(), 2)
        else:
            team["completed"] = False
            team["completionTimeSeconds"] = None


def is_valid_image_url(url: str) -> bool:
    u = url.strip()
    return u.startswith("https://") or u.startswith("http://") or u.startswith("assets/")


def save_uploaded_image(data_url: str, question_id: int) -> str:
    """Decode a base64 image data URL and save it inside assets/uploads/."""
    match = DATA_URL_RE.match(data_url.strip())
    if not match:
        raise ValueError("Unsupported image format. Please upload a PNG, JPG, WEBP, or GIF image.")
    ext = match.group(1).lower()
    if ext == "jpeg":
        ext = "jpg"
    raw_b64 = re.sub(r"\s+", "", match.group(2))
    try:
        img_bytes = base64.b64decode(raw_b64, validate=True)
    except Exception as exc:
        raise ValueError("Could not decode uploaded image data.") from exc
    if len(img_bytes) == 0:
        raise ValueError("Uploaded image is empty.")
    if len(img_bytes) > MAX_UPLOAD_BYTES:
        raise ValueError("Uploaded image is too large (max 4 MB).")
    os.makedirs(UPLOADS_DIR, exist_ok=True)
    filename = f"q_{question_id}_{uuid.uuid4().hex[:8]}.{ext}"
    full_path = os.path.join(UPLOADS_DIR, filename)
    with open(full_path, "wb") as f:
        f.write(img_bytes)
    return f"assets/uploads/{filename}"


def remove_uploaded_image_file(image_path: str):
    """Remove local uploaded image file when its question is deleted."""
    if not image_path or not image_path.startswith("assets/uploads/"):
        return
    base = os.path.abspath(UPLOADS_DIR)
    full = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), image_path))
    if full.startswith(base + os.sep) and os.path.isfile(full):
        try:
            os.remove(full)
        except OSError:
            pass


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_elapsed_seconds() -> float:
    if not _state["started"] or not _state["startedAt"]:
        return 0.0
    try:
        start_dt = datetime.fromisoformat(_state["startedAt"])
        if _state.get("paused") and _state.get("pausedAt"):
            ref_dt = datetime.fromisoformat(_state["pausedAt"])
        else:
            ref_dt = datetime.now(timezone.utc)
        total = (ref_dt - start_dt).total_seconds() - float(_state.get("pausedTotalSeconds", 0.0))
        return max(0.0, total)
    except ValueError:
        return 0.0


def find_team_key(team_id: str):
    needle = team_id.strip().lower()
    if not needle:
        return None
    for k in _teams.keys():
        if k.lower() == needle:
            return k
    return None


def get_state() -> dict:
    with _lock:
        return {
            "started": _state["started"],
            "startedAt": _state["startedAt"],
            "paused": bool(_state.get("paused", False)),
            "pausedAt": _state.get("pausedAt"),
            "pausedTotalSeconds": round(float(_state.get("pausedTotalSeconds", 0.0)), 3),
            "leaderboardVisible": bool(_state.get("leaderboardVisible", False)),
            "updatedAt": _state["updatedAt"],
            "elapsedSeconds": round(get_elapsed_seconds(), 2),
        }


def set_started(started: bool) -> dict:
    ts = now_iso()
    with _lock:
        _state["started"] = started
        _state["startedAt"] = ts if started else None
        _state["paused"] = False
        _state["pausedAt"] = None
        _state["pausedTotalSeconds"] = 0.0
        _state["updatedAt"] = ts
        save_data_unlocked()
        return {
            "started": _state["started"],
            "startedAt": _state["startedAt"],
            "paused": False,
            "pausedAt": None,
            "pausedTotalSeconds": 0.0,
            "updatedAt": ts,
            "elapsedSeconds": 0.0,
        }


def toggle_pause() -> dict:
    ts_dt = datetime.now(timezone.utc)
    ts = ts_dt.isoformat()
    with _lock:
        if not _state["started"]:
            return None
        if not _state.get("paused"):
            _state["paused"] = True
            _state["pausedAt"] = ts
        else:
            if _state.get("pausedAt"):
                try:
                    paused_dt = datetime.fromisoformat(_state["pausedAt"])
                    _state["pausedTotalSeconds"] = float(_state.get("pausedTotalSeconds", 0.0)) + max(
                        0.0, (ts_dt - paused_dt).total_seconds()
                    )
                except ValueError:
                    pass
            _state["paused"] = False
            _state["pausedAt"] = None
        _state["updatedAt"] = ts
        save_data_unlocked()
        return {
            "started": _state["started"],
            "startedAt": _state["startedAt"],
            "paused": bool(_state["paused"]),
            "pausedAt": _state["pausedAt"],
            "pausedTotalSeconds": round(float(_state["pausedTotalSeconds"]), 3),
            "updatedAt": ts,
            "elapsedSeconds": round(get_elapsed_seconds(), 2),
        }


def is_level_unlocked(q_idx: int, solved_ids: set) -> bool:
    if not _state["started"]:
        return False
    if q_idx == 0:
        return True
    prev_id = QUESTIONS[q_idx - 1]["id"]
    return prev_id in solved_ids


def build_public_questions(team_id: str = "") -> dict:
    with _lock:
        started = _state["started"]
        elapsed = get_elapsed_seconds()
        key = find_team_key(team_id) if team_id else None
        team = _teams.get(key) if key else None
        solved_ids = set(team.get("solvedIds", [])) if team else set()

        items = []
        for idx, q in enumerate(QUESTIONS):
            unlocked = started and is_level_unlocked(idx, solved_ids)
            if unlocked:
                items.append({
                    "id": q["id"],
                    "index": idx,
                    "unlocked": True,
                    "title": q["title"],
                    "image": q["image"],
                    "solved": q["id"] in solved_ids,
                })
            else:
                items.append({
                    "id": q["id"],
                    "index": idx,
                    "unlocked": False,
                    "title": f"Question {idx + 1:02d} (Locked)",
                    "image": None,
                    "solved": False,
                })

        return {
            "started": started,
            "startedAt": _state["startedAt"],
            "paused": bool(_state.get("paused", False)),
            "pausedAt": _state.get("pausedAt"),
            "pausedTotalSeconds": round(float(_state.get("pausedTotalSeconds", 0.0)), 3),
            "leaderboardVisible": bool(_state.get("leaderboardVisible", False)),
            "elapsedSeconds": round(elapsed, 2),
            "total": len(QUESTIONS),
            "questions": items,
        }


def build_dashboard() -> dict:
    with _lock:
        elapsed = get_elapsed_seconds()
        started = _state["started"]
        teams_list = [
            {k: v for k, v in t.items() if k != "solvedIds"}
            for t in _teams.values()
        ]
        # Minimum completion time wins:
        # 1) Teams that finished ALL questions, sorted by lowest completionTimeSeconds first
        # 2) Teams still in progress, sorted by highest score then earliest lastSubmitAt
        leaderboard = sorted(
            teams_list,
            key=lambda t: (
                0 if t.get("completed") and t.get("completionTimeSeconds") is not None else 1,
                float(t["completionTimeSeconds"]) if t.get("completed") and t.get("completionTimeSeconds") is not None else 1e12,
                -int(t.get("score", 0)),
                str(t.get("lastSubmitAt") or "9999"),
            ),
        )
        admin_questions = []
        for idx, q in enumerate(QUESTIONS):
            admin_questions.append({
                "id": q["id"],
                "index": idx,
                "title": q.get("title") or f"Question {idx + 1:02d}",
                "image": q.get("image", ""),
                "answer": q.get("answer", ""),
            })
        return {
            "state": {
                "started": _state["started"],
                "startedAt": _state["startedAt"],
                "paused": bool(_state.get("paused", False)),
                "pausedAt": _state.get("pausedAt"),
                "pausedTotalSeconds": round(float(_state.get("pausedTotalSeconds", 0.0)), 3),
                "leaderboardVisible": bool(_state.get("leaderboardVisible", False)),
                "updatedAt": _state["updatedAt"],
                "elapsedSeconds": round(elapsed, 2),
            },
            "teamPassword": _state.get("teamPassword", DEFAULT_TEAM_PASSWORD),
            "teams": teams_list,
            "leaderboard": leaderboard,
            "questions": admin_questions,
            "stats": {
                "totalTeams": len(teams_list),
                "agreedTeams": sum(1 for t in teams_list if t.get("agreed")),
                "completedTeams": sum(1 for t in teams_list if t.get("answered", 0) >= len(QUESTIONS)),
                "totalQuestions": len(QUESTIONS),
            },
        }


def _read_json(handler: SimpleHTTPRequestHandler) -> dict:
    try:
        length = int(handler.headers.get("Content-Length", "0"))
    except ValueError:
        length = 0
    if length <= 0:
        return {}
    raw = handler.rfile.read(length)
    try:
        return json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return {}


class SherlockedHandler(SimpleHTTPRequestHandler):
    def _send_json(self, status_code: int, payload: dict):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _is_admin_authorized(self) -> bool:
        key = self.headers.get("X-Admin-Key", "").strip()
        return key == ADMIN_PASSCODE

    def do_GET(self):
        parts = self.path.split("?", 1)
        path = parts[0]
        query = {}
        if len(parts) > 1:
            for pair in parts[1].split("&"):
                if "=" in pair:
                    k, v = pair.split("=", 1)
                    query[k] = v

        if path == "/api/state":
            self._send_json(200, get_state())
            return

        if path == "/api/questions":
            team_id = query.get("teamId", "").strip()
            self._send_json(200, build_public_questions(team_id))
            return

        if path == "/api/leaderboard":
            with _lock:
                visible = bool(_state.get("leaderboardVisible", False))
            if not visible:
                self._send_json(
                    403,
                    {"visible": False, "error": "Leaderboard is currently hidden by the admin."},
                )
                return
            dash = build_dashboard()
            self._send_json(
                200,
                {
                    "visible": True,
                    "leaderboard": dash["leaderboard"],
                    "totalQuestions": dash["stats"]["totalQuestions"],
                },
            )
            return

        if path == "/api/admin/dashboard":
            if not self._is_admin_authorized():
                self._send_json(401, {"error": "Invalid admin passcode."})
                return
            self._send_json(200, build_dashboard())
            return

        super().do_GET()

    def do_POST(self):
        path = self.path.split("?", 1)[0]

        if path == "/api/team/login":
            data = _read_json(self)
            team_id = str(data.get("teamId", "")).strip()
            password = str(data.get("password", "")).strip()
            if not team_id or not password:
                self._send_json(400, {"error": "Team ID and Password are required."})
                return
            with _lock:
                key = find_team_key(team_id)
                if not key:
                    self._send_json(404, {"error": "Team ID not found. Please ask the admin to add your team."})
                    return
                expected_pass = str(_state.get("teamPassword", DEFAULT_TEAM_PASSWORD))
                if password != expected_pass:
                    self._send_json(401, {"error": "Incorrect password. Check with the admin."})
                    return
                team = _teams[key]
                team["lastLoginAt"] = now_iso()
                save_data_unlocked()
                self._send_json(
                    200,
                    {
                        "ok": True,
                        "team": {
                            "teamId": team["teamId"],
                            "name": team["name"],
                            "agreed": bool(team.get("agreed")),
                        },
                    },
                )
            return

        if path == "/api/team/register":
            data = _read_json(self)
            team_id = str(data.get("teamId", "")).strip()
            agreed = bool(data.get("agreed", False))
            if not team_id:
                self._send_json(400, {"error": "Team ID is required."})
                return
            with _lock:
                key = find_team_key(team_id)
                if not key:
                    self._send_json(404, {"error": "Team ID not found."})
                    return
                if agreed:
                    _teams[key]["agreed"] = True
                    save_data_unlocked()
            self._send_json(200, {"ok": True})
            return

        if path == "/api/team/answer":
            data = _read_json(self)
            team_id = str(data.get("teamId", "")).strip()
            name = str(data.get("name", "")).strip()
            q_index = data.get("questionIndex")
            answer = str(data.get("answer", "")).strip().lower()

            if not team_id or not isinstance(q_index, int) or q_index < 0 or q_index >= len(QUESTIONS):
                self._send_json(400, {"error": "Invalid submission."})
                return

            q = QUESTIONS[q_index]
            with _lock:
                if not _state["started"]:
                    self._send_json(403, {"error": "The event has not started yet."})
                    return
                if _state.get("paused"):
                    self._send_json(403, {"error": "The quiz is currently paused by the admin."})
                    return

                key = find_team_key(team_id)
                team = _teams.get(key) if key else None
                if not team:
                    team = {
                        "teamId": team_id,
                        "name": name or team_id,
                        "loggedInAt": now_iso(),
                        "agreed": True,
                        "score": 0,
                        "answered": 0,
                        "solvedIds": [],
                        "lastSubmitAt": None,
                        "isDemo": False,
                    }
                    _teams[team_id] = team

                solved_ids = team.setdefault("solvedIds", [])
                if q_index > 0 and QUESTIONS[q_index - 1]["id"] not in solved_ids:
                    self._send_json(
                        403,
                        {"error": f"Solve Question {q_index:02d} first to unlock Question {q_index + 1:02d}."},
                    )
                    return

                expected = q["answer"].strip().lower()
                is_correct = answer == expected

                already_solved = q["id"] in solved_ids
                if is_correct and not already_solved:
                    solved_ids.append(q["id"])
                    team["score"] = len(solved_ids)
                team["answered"] = max(team.get("answered", 0), len(solved_ids) if is_correct else q_index + 1)
                team["lastSubmitAt"] = now_iso()
                if len(QUESTIONS) > 0 and len(solved_ids) >= len(QUESTIONS):
                    if not team.get("completed") or team.get("completionTimeSeconds") is None:
                        team["completed"] = True
                        team["completionTimeSeconds"] = round(get_elapsed_seconds(), 2)
                save_data_unlocked()

                self._send_json(
                    200,
                    {
                        "ok": True,
                        "correct": is_correct,
                        "alreadySolved": already_solved,
                        "score": team["score"],
                        "hasNext": q_index + 1 < len(QUESTIONS),
                    },
                )
            return

        if path in (
            "/api/admin/login",
            "/api/admin/start",
            "/api/admin/pause",
            "/api/admin/stop",
            "/api/admin/clear-demo",
            "/api/admin/team/add",
            "/api/admin/team/delete",
            "/api/admin/team-password",
            "/api/admin/question/add",
            "/api/admin/question/delete",
            "/api/admin/leaderboard-toggle",
        ):
            if not self._is_admin_authorized():
                self._send_json(401, {"error": "Invalid admin passcode."})
                return
            if path == "/api/admin/login":
                self._send_json(200, {"ok": True, **build_dashboard()})
                return
            if path == "/api/admin/start":
                set_started(True)
                self._send_json(200, build_dashboard())
                return
            if path == "/api/admin/pause":
                res_state = toggle_pause()
                if res_state is None:
                    self._send_json(400, {"error": "Start the event before pausing."})
                    return
                self._send_json(200, build_dashboard())
                return
            if path == "/api/admin/stop":
                set_started(False)
                self._send_json(200, build_dashboard())
                return
            if path == "/api/admin/clear-demo":
                with _lock:
                    for tid in [k for k, v in _teams.items() if v.get("isDemo")]:
                        del _teams[tid]
                    save_data_unlocked()
                self._send_json(200, build_dashboard())
                return
            if path == "/api/admin/team/add":
                data = _read_json(self)
                name = str(data.get("name", "")).strip()
                team_id = str(data.get("teamId", "")).strip()
                if not name or not team_id:
                    self._send_json(400, {"error": "Both Team Name and Team ID are required."})
                    return
                with _lock:
                    if find_team_key(team_id):
                        self._send_json(409, {"error": f"Team ID '{team_id}' already exists."})
                        return
                    _teams[team_id] = {
                        "teamId": team_id,
                        "name": name,
                        "loggedInAt": now_iso(),
                        "agreed": False,
                        "score": 0,
                        "answered": 0,
                        "solvedIds": [],
                        "lastSubmitAt": None,
                        "isDemo": False,
                    }
                    save_data_unlocked()
                self._send_json(200, build_dashboard())
                return
            if path == "/api/admin/team/delete":
                data = _read_json(self)
                team_id = str(data.get("teamId", "")).strip()
                if not team_id:
                    self._send_json(400, {"error": "Team ID is required."})
                    return
                with _lock:
                    key = find_team_key(team_id)
                    if not key:
                        self._send_json(404, {"error": "Team not found."})
                        return
                    del _teams[key]
                    save_data_unlocked()
                self._send_json(200, build_dashboard())
                return
            if path == "/api/admin/team-password":
                data = _read_json(self)
                new_pass = str(data.get("password", "")).strip()
                if len(new_pass) < 3:
                    self._send_json(400, {"error": "Universal password must be at least 3 characters."})
                    return
                with _lock:
                    _state["teamPassword"] = new_pass
                    _state["updatedAt"] = now_iso()
                    save_data_unlocked()
                self._send_json(200, build_dashboard())
                return
            if path == "/api/admin/question/add":
                data = _read_json(self)
                image_data = str(data.get("imageData", "")).strip()
                image_url = str(data.get("image", "")).strip()
                answer = str(data.get("answer", "")).strip()
                title = str(data.get("title", "")).strip()
                if not answer:
                    self._send_json(400, {"error": "Enter the correct answer for this question."})
                    return
                if not image_data and not (image_url and is_valid_image_url(image_url)):
                    self._send_json(400, {"error": "Please drag & drop or upload a question image."})
                    return
                with _lock:
                    next_id = max((int(q["id"]) for q in QUESTIONS), default=0) + 1
                    if image_data:
                        try:
                            stored_image = save_uploaded_image(image_data, next_id)
                        except ValueError as exc:
                            self._send_json(400, {"error": str(exc)})
                            return
                    else:
                        stored_image = image_url
                    display_title = title or f"Question {len(QUESTIONS) + 1:02d}"
                    QUESTIONS.append({
                        "id": next_id,
                        "title": display_title,
                        "image": stored_image,
                        "answer": answer,
                    })
                    recompute_team_scores_unlocked()
                    save_data_unlocked()
                self._send_json(200, build_dashboard())
                return
            if path == "/api/admin/leaderboard-toggle":
                with _lock:
                    _state["leaderboardVisible"] = not bool(_state.get("leaderboardVisible", False))
                    _state["updatedAt"] = now_iso()
                    save_data_unlocked()
                self._send_json(200, build_dashboard())
                return
            if path == "/api/admin/question/delete":
                data = _read_json(self)
                qid = data.get("id")
                try:
                    qid_int = int(qid)
                except (TypeError, ValueError):
                    self._send_json(400, {"error": "Valid question id is required."})
                    return
                with _lock:
                    removed = [q for q in QUESTIONS if int(q["id"]) == qid_int]
                    if not removed:
                        self._send_json(404, {"error": "Question not found."})
                        return
                    QUESTIONS[:] = [q for q in QUESTIONS if int(q["id"]) != qid_int]
                    for rq in removed:
                        remove_uploaded_image_file(str(rq.get("image", "")))
                    recompute_team_scores_unlocked()
                    save_data_unlocked()
                self._send_json(200, build_dashboard())
                return
            if path == "/api/admin/leaderboard-toggle":
                with _lock:
                    _state["leaderboardVisible"] = not bool(_state.get("leaderboardVisible", False))
                    _state["updatedAt"] = now_iso()
                    save_data_unlocked()
                self._send_json(200, build_dashboard())
                return

        self._send_json(404, {"error": "Not found"})

    def log_message(self, format, *args):
        if args and (
            "/api/state" in str(args[0])
            or "/api/questions" in str(args[0])
            or "/api/admin/dashboard" in str(args[0])
        ):
            return
        super().log_message(format, *args)


if __name__ == "__main__":
    load_data()
    server = ThreadingHTTPServer((HOST, PORT), SherlockedHandler)
    print(f"Sherlocked server running at http://{HOST}:{PORT}/index.html ({len(QUESTIONS)} levels loaded)")
    print(f"Admin panel available at  http://{HOST}:{PORT}/admin.html")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
        server.server_close()

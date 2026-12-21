"""
Lightweight zero-dependency local server for Sherlocked.
Serves static files plus a live API for:
  - Admin login & dashboard (event start/stop, teams, leaderboard, questions)
  - Server-enforced timed image-based questions (51 Cloudinary levels;
    locked level URLs & answers are NEVER sent before their unlock time!)

Run: python server.py
Default Admin Passcode: 221B  (override via env var SHERLOCKED_ADMIN_PASS)
"""

import json
import os
import threading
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

QUESTIONS = [
    {
        "id": i + 1,
        "title": f"Level {i + 1:02d}" + (" — Final Clue" if i == len(QUESTION_IMAGE_URLS) - 1 else ""),
        "image": url,
        "unlockAfterSeconds": i * UNLOCK_INTERVAL_SECONDS,
        "answer": ANSWER_KEYS.get(i + 1, f"answer{i + 1}"),
    }
    for i, url in enumerate(QUESTION_IMAGE_URLS)
]

_lock = threading.Lock()
_state = {
    "started": False,
    "startedAt": None,
    "updatedAt": datetime.now(timezone.utc).isoformat(),
}

_teams = {
    "DEMO-01": {
        "teamId": "DEMO-01",
        "name": "Baker Street Irregulars (Sample)",
        "loggedInAt": datetime.now(timezone.utc).isoformat(),
        "agreed": True,
        "score": 12,
        "answered": 12,
        "solvedIds": list(range(1, 13)),
        "lastSubmitAt": datetime.now(timezone.utc).isoformat(),
        "isDemo": True,
    },
    "DEMO-02": {
        "teamId": "DEMO-02",
        "name": "Inspector Lestrade (Sample)",
        "loggedInAt": datetime.now(timezone.utc).isoformat(),
        "agreed": True,
        "score": 9,
        "answered": 10,
        "solvedIds": list(range(1, 10)),
        "lastSubmitAt": datetime.now(timezone.utc).isoformat(),
        "isDemo": True,
    },
    "DEMO-03": {
        "teamId": "DEMO-03",
        "name": "The Red-Headed League (Sample)",
        "loggedInAt": datetime.now(timezone.utc).isoformat(),
        "agreed": True,
        "score": 6,
        "answered": 7,
        "solvedIds": list(range(1, 7)),
        "lastSubmitAt": datetime.now(timezone.utc).isoformat(),
        "isDemo": True,
    },
}


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_elapsed_seconds() -> float:
    if not _state["started"] or not _state["startedAt"]:
        return 0.0
    try:
        start_dt = datetime.fromisoformat(_state["startedAt"])
        return max(0.0, (datetime.now(timezone.utc) - start_dt).total_seconds())
    except ValueError:
        return 0.0


def get_state() -> dict:
    with _lock:
        return {
            **dict(_state),
            "elapsedSeconds": round(get_elapsed_seconds(), 2),
        }


def set_started(started: bool) -> dict:
    ts = now_iso()
    with _lock:
        _state["started"] = started
        _state["startedAt"] = ts if started else None
        _state["updatedAt"] = ts
        return {
            **dict(_state),
            "elapsedSeconds": 0.0,
        }


def build_public_questions(team_id: str = "") -> dict:
    with _lock:
        started = _state["started"]
        elapsed = get_elapsed_seconds()
        team = _teams.get(team_id) if team_id else None
        solved_ids = set(team.get("solvedIds", [])) if team else set()

        items = []
        for idx, q in enumerate(QUESTIONS):
            unlock_at = int(q["unlockAfterSeconds"])
            if started and elapsed >= unlock_at:
                items.append({
                    "id": q["id"],
                    "index": idx,
                    "unlocked": True,
                    "title": q["title"],
                    "image": q["image"],
                    "unlockAfterSeconds": unlock_at,
                    "remainingSeconds": 0,
                    "solved": q["id"] in solved_ids,
                })
            else:
                remaining = int(max(1, unlock_at - elapsed + 0.999)) if started else unlock_at
                items.append({
                    "id": q["id"],
                    "index": idx,
                    "unlocked": False,
                    "title": f"Level {idx + 1:02d} (Locked)",
                    "image": None,
                    "unlockAfterSeconds": unlock_at,
                    "remainingSeconds": remaining,
                    "solved": False,
                })

        return {
            "started": started,
            "startedAt": _state["startedAt"],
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
        leaderboard = sorted(
            teams_list,
            key=lambda t: (-t.get("score", 0), -t.get("answered", 0), t.get("lastSubmitAt") or "9999"),
        )
        admin_questions = []
        for q in QUESTIONS:
            unlock_at = int(q["unlockAfterSeconds"])
            rem = int(max(0, unlock_at - elapsed + 0.999)) if started and elapsed < unlock_at else (0 if started else unlock_at)
            admin_questions.append({
                **q,
                "unlocked": bool(started and elapsed >= unlock_at),
                "remainingSeconds": rem,
            })
        return {
            "state": {**dict(_state), "elapsedSeconds": round(elapsed, 2)},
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

        if path == "/api/admin/dashboard":
            if not self._is_admin_authorized():
                self._send_json(401, {"error": "Invalid admin passcode."})
                return
            self._send_json(200, build_dashboard())
            return

        super().do_GET()

    def do_POST(self):
        path = self.path.split("?", 1)[0]

        if path == "/api/team/register":
            data = _read_json(self)
            team_id = str(data.get("teamId", "")).strip()
            name = str(data.get("name", "")).strip()
            agreed = bool(data.get("agreed", False))
            if not team_id or not name:
                self._send_json(400, {"error": "Team Name and Team ID are required."})
                return
            with _lock:
                existing = _teams.get(team_id)
                if existing:
                    existing["name"] = name
                    if agreed:
                        existing["agreed"] = True
                else:
                    _teams[team_id] = {
                        "teamId": team_id,
                        "name": name,
                        "loggedInAt": now_iso(),
                        "agreed": agreed,
                        "score": 0,
                        "answered": 0,
                        "solvedIds": [],
                        "lastSubmitAt": None,
                        "isDemo": False,
                    }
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
                elapsed = get_elapsed_seconds()
                if elapsed < q["unlockAfterSeconds"]:
                    remaining = int(max(1, q["unlockAfterSeconds"] - elapsed + 0.999))
                    self._send_json(
                        403,
                        {"error": f"This level is locked for another {remaining}s.", "remainingSeconds": remaining},
                    )
                    return

                expected = q["answer"].strip().lower()
                is_correct = answer == expected

                team = _teams.get(team_id)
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
                already_solved = q["id"] in solved_ids
                if is_correct and not already_solved:
                    solved_ids.append(q["id"])
                    team["score"] = len(solved_ids)
                team["answered"] = max(team.get("answered", 0), len(solved_ids) if is_correct else q_index + 1)
                team["lastSubmitAt"] = now_iso()

                self._send_json(
                    200,
                    {
                        "ok": True,
                        "correct": is_correct,
                        "alreadySolved": already_solved,
                        "score": team["score"],
                    },
                )
            return

        if path in ("/api/admin/login", "/api/admin/start", "/api/admin/stop", "/api/admin/clear-demo"):
            if not self._is_admin_authorized():
                self._send_json(401, {"error": "Invalid admin passcode."})
                return
            if path == "/api/admin/login":
                self._send_json(200, {"ok": True, **build_dashboard()})
                return
            if path == "/api/admin/start":
                set_started(True)
                self._send_json(200, build_dashboard()["state"])
                return
            if path == "/api/admin/stop":
                set_started(False)
                self._send_json(200, build_dashboard()["state"])
                return
            if path == "/api/admin/clear-demo":
                with _lock:
                    for tid in [k for k, v in _teams.items() if v.get("isDemo")]:
                        del _teams[tid]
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
    server = ThreadingHTTPServer((HOST, PORT), SherlockedHandler)
    print(f"Sherlocked server running at http://{HOST}:{PORT}/index.html ({len(QUESTIONS)} levels loaded)")
    print(f"Admin panel available at  http://{HOST}:{PORT}/admin.html")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
        server.server_close()

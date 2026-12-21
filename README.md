# Sherlocked — Mystery Event Portal

A dark Victorian Sherlock Holmes-themed web portal for the Robotics Club **Sherlocked** event.

## Pages
- **`index.html`** — Team Login (**Team Name** & **Team ID**)
- **`rules.html`** — 12-point Rules & Instructions with mandatory **"I agreed"** checkbox gate (the **Next** button remains disabled until checked)
- **`case.html`** — **"EVENT STARTS SHORTLY"** waiting lobby (animated hourglass) that automatically switches to **51 timed, image-based clues** when the admin starts the event
- **`admin.html`** — Passcode-protected Admin Dashboard (**Start Event / Reset**, live **Leaderboard**, **Teams**, and **Questions** preview)

## Quick Start
```bash
python server.py
```

- Team Login: `http://127.0.0.1:8000/index.html`
- Admin Portal: `http://127.0.0.1:8000/admin.html` (default passcode: `221B`)

## Configuration (`server.py`)
- **`ADMIN_PASSCODE`** — Change directly or set env var `SHERLOCKED_ADMIN_PASS`.
- **`UNLOCK_INTERVAL_SECONDS`** — Seconds between each level unlocking after the event starts (default: `30`).
- **`QUESTION_IMAGE_URLS`** — All 51 Cloudinary image URLs (locked level URLs are withheld by the server until unlock time).
- **`ANSWER_KEYS`** — Add real case-insensitive answers per level number (`1`–`51`).

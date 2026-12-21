/* ==========================================================================
   SHERLOCKED — Client-side Flow, Timed Image-Based Clues & Admin Dashboard
   ========================================================================== */

(function () {
  "use strict";

  const SESSION_KEY = "sherlocked_session_v1";
  const EVENT_KEY = "sherlocked_event_state_v1";
  const ADMIN_SESSION_KEY = "sherlocked_admin_key_v1";
  const ADMIN_PASS_FALLBACK = "221B";
  const CHANNEL_NAME = "sherlocked_event_channel";

  const eventChannel =
    typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL_NAME) : null;

  let particleRGB = "230, 194, 122";

  function isHttp() {
    return window.location.protocol === "http:" || window.location.protocol === "https:";
  }

  function syncParticleColor() {
    const val = getComputedStyle(document.documentElement)
      .getPropertyValue("--particle-rgb")
      .trim();
    if (val) particleRGB = val;
  }

  function readSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function writeSession(data, remember) {
    try {
      const payload = JSON.stringify(data);
      sessionStorage.setItem(SESSION_KEY, payload);
      if (remember) {
        localStorage.setItem(SESSION_KEY, payload);
      } else {
        localStorage.removeItem(SESSION_KEY);
      }
    } catch {
      // ignore
    }
  }

  function clearSession() {
    try {
      sessionStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatCountdown(sec) {
    const s = Math.max(0, Math.ceil(Number(sec) || 0));
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return String(mins).padStart(2, "0") + ":" + String(rem).padStart(2, "0");
  }

  /* ------------------------------------------------------------------------
     Shared Live Event State & Team API
     ------------------------------------------------------------------------ */
  function readLocalEventState() {
    try {
      const raw = localStorage.getItem(EVENT_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return { started: false, startedAt: null, updatedAt: new Date().toISOString() };
  }

  function writeLocalEventState(state) {
    try {
      localStorage.setItem(EVENT_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
    if (eventChannel) {
      try {
        eventChannel.postMessage(state);
      } catch {
        // ignore
      }
    }
  }

  async function fetchQuestions(teamId) {
    if (isHttp()) {
      try {
        const params = new URLSearchParams();
        if (teamId) params.set("teamId", teamId);
        // Used by the server ONLY when Redis is not configured yet (memory mode)
        const local = readLocalEventState();
        if (local && local.started && local.startedAt) {
          params.set("startedAt", local.startedAt);
        }
        const res = await fetch("/api/questions?" + params.toString(), { cache: "no-store" });
        if (res.ok) return await res.json();
      } catch {
        // fall through
      }
    }
    const local = readLocalEventState();
    return {
      started: Boolean(local && local.started),
      storageMode: "memory",
      elapsedSeconds: 0,
      total: 0,
      questions: [],
    };
  }

  async function reportTeam(team) {
    if (!isHttp() || !team || !team.teamId) return;
    try {
      await fetch("/api/team/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: team.name,
          teamId: team.teamId,
          agreed: Boolean(team.agreed),
        }),
      });
    } catch {
      // ignore
    }
  }

  async function submitTeamAnswer(team, questionIndex, answer) {
    if (!isHttp() || !team || !team.teamId) {
      throw new Error("Server not connected. Run python server.py to submit answers.");
    }
    const local = readLocalEventState();
    const res = await fetch("/api/team/answer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        teamId: team.teamId,
        name: team.name,
        questionIndex: questionIndex,
        answer: answer,
        startedAt: local && local.started && local.startedAt ? local.startedAt : "",
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || "Could not submit answer.");
    }
    return data;
  }

  async function adminApi(path, method, adminKey) {
    if (isHttp()) {
      const res = await fetch(path, {
        method: method,
        headers: { "X-Admin-Key": adminKey },
        cache: "no-store",
      });
      if (res.status === 401) throw new Error("Invalid admin passcode.");
      if (!res.ok) throw new Error("Server request failed.");
      return await res.json();
    }
    if (adminKey !== ADMIN_PASS_FALLBACK) throw new Error("Invalid admin passcode.");
    throw new Error("Start server.py to use the Admin Dashboard.");
  }

  /* ------------------------------------------------------------------------
     Subtle Ambient Particles
     ------------------------------------------------------------------------ */
  function initAtmosphere() {
    const canvas = document.getElementById("fogCanvas");
    if (!canvas) return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    syncParticleColor();
    const ctx = canvas.getContext("2d");
    let width = 0;
    let height = 0;
    const particles = [];

    function resize() {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    }

    resize();
    window.addEventListener("resize", resize);

    for (let i = 0; i < 34; i++) {
      particles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 1 + Math.random() * 2.2,
        vx: 0.1 + Math.random() * 0.25,
        vy: -0.06 - Math.random() * 0.16,
        alpha: 0.15 + Math.random() * 0.36,
      });
    }

    function frame() {
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < -10) {
          p.y = height + 10;
          p.x = Math.random() * width;
        }
        if (p.x > width + 10) p.x = -10;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(" + particleRGB + ", " + p.alpha + ")";
        ctx.fill();
      }
      requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
  }

  /* ------------------------------------------------------------------------
     Page 1: Login Page (index.html)
     ------------------------------------------------------------------------ */
  function initLoginPage() {
    const form = document.getElementById("loginForm");
    if (!form) return;

    const teamNameInput = document.getElementById("teamName");
    const teamIdInput = document.getElementById("teamId");
    const errorBox = document.getElementById("loginError");
    const loginBtn = document.getElementById("loginBtn");
    const card = document.getElementById("loginCard");
    const defaultLoginBtnHTML = loginBtn ? loginBtn.innerHTML : "";

    window.addEventListener("pageshow", function () {
      if (loginBtn) {
        loginBtn.disabled = false;
        loginBtn.innerHTML = defaultLoginBtnHTML;
      }
    });

    const existing = readSession();
    if (existing && existing.name) {
      teamNameInput.value = existing.name;
      if (existing.teamId) teamIdInput.value = existing.teamId;
    }

    function clearErrors() {
      errorBox.classList.remove("is-visible");
      errorBox.textContent = "";
      [teamNameInput, teamIdInput].forEach((el) => el.classList.remove("is-error"));
    }

    [teamNameInput, teamIdInput].forEach((el) => el.addEventListener("input", clearErrors));

    function showError(message, invalidField) {
      errorBox.textContent = message;
      errorBox.classList.add("is-visible");
      if (invalidField) {
        invalidField.classList.add("is-error");
        invalidField.focus();
      }
      if (card) {
        card.classList.remove("is-shaking");
        void card.offsetWidth;
        card.classList.add("is-shaking");
      }
    }

    form.addEventListener("submit", async function (e) {
      e.preventDefault();
      clearErrors();

      const teamName = teamNameInput.value.trim();
      const teamId = teamIdInput.value.trim();

      if (!teamName) {
        showError("Please enter your Team Name to continue.", teamNameInput);
        return;
      }
      if (!teamId) {
        showError("Please enter your Team ID to continue.", teamIdInput);
        return;
      }

      const sessionObj = {
        name: teamName,
        teamId: teamId,
        loggedInAt: new Date().toISOString(),
        agreed: false,
        agreedAt: null,
      };
      writeSession(sessionObj, false);
      await reportTeam(sessionObj);

      loginBtn.disabled = true;
      loginBtn.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg><span>Unsealing Dossier...</span>';

      setTimeout(function () {
        window.location.href = "rules.html";
      }, 420);
    });
  }

  /* ------------------------------------------------------------------------
     Page 2: Rules & Instructions Gate (rules.html)
     ------------------------------------------------------------------------ */
  function initRulesPage() {
    const agreeCheckbox = document.getElementById("agreeCheckbox");
    const nextBtn = document.getElementById("nextBtn");
    if (!agreeCheckbox || !nextBtn) return;

    const nextBtnWrapper = document.getElementById("nextBtnWrapper");
    const agreementPanel = document.getElementById("agreementPanel");
    const detectiveDisplay = document.getElementById("detectiveDisplay");
    const signOutBtn = document.getElementById("signOutBtn");

    const session = readSession();
    if (detectiveDisplay) {
      if (session && session.name) {
        detectiveDisplay.textContent = session.teamId
          ? session.name + " (" + session.teamId + ")"
          : session.name;
      } else {
        detectiveDisplay.textContent = "Guest Team";
      }
    }

    if (signOutBtn) {
      signOutBtn.addEventListener("click", function () {
        clearSession();
        window.location.href = "index.html";
      });
    }

    const LOCK_ICON =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
    const ARROW_ICON =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>';

    function syncGateState() {
      const agreed = agreeCheckbox.checked;
      nextBtn.disabled = !agreed;
      nextBtn.setAttribute("aria-disabled", String(!agreed));

      if (agreed) {
        nextBtn.innerHTML = "<span>Next</span>" + ARROW_ICON;
        if (nextBtnWrapper) nextBtnWrapper.classList.remove("btn-wrapper--locked");
        if (agreementPanel) {
          agreementPanel.classList.add("is-agreed");
          agreementPanel.classList.remove("is-warn");
        }
      } else {
        nextBtn.innerHTML = LOCK_ICON + "<span>Next</span>";
        if (nextBtnWrapper) nextBtnWrapper.classList.add("btn-wrapper--locked");
        if (agreementPanel) agreementPanel.classList.remove("is-agreed");
      }
    }

    function warnNotAgreed() {
      if (agreementPanel) {
        agreementPanel.classList.remove("is-warn");
        void agreementPanel.offsetWidth;
        agreementPanel.classList.add("is-warn");
      }
      agreeCheckbox.focus();
    }

    agreeCheckbox.checked = false;
    syncGateState();
    window.addEventListener("pageshow", syncGateState);
    agreeCheckbox.addEventListener("change", syncGateState);

    if (nextBtnWrapper) {
      nextBtnWrapper.addEventListener("click", function () {
        if (!agreeCheckbox.checked || nextBtn.disabled) warnNotAgreed();
      });
    }

    nextBtn.addEventListener("click", async function (e) {
      if (!agreeCheckbox.checked) {
        e.preventDefault();
        e.stopPropagation();
        warnNotAgreed();
        return;
      }

      const current = readSession() || { name: "Guest Team", teamId: "N/A" };
      current.agreed = true;
      current.agreedAt = new Date().toISOString();
      writeSession(current, Boolean(localStorage.getItem(SESSION_KEY)));
      await reportTeam(current);

      nextBtn.disabled = true;
      nextBtn.innerHTML = "<span>Entering Lobby...</span>";
      setTimeout(function () {
        window.location.href = "case.html";
      }, 280);
    });
  }

  /* ------------------------------------------------------------------------
     Page 3: Waiting Lobby -> Timed Image-Based Questions (case.html)
     ------------------------------------------------------------------------ */
  function initCasePage() {
    const waitingView = document.getElementById("waitingView");
    const questionView = document.getElementById("questionView");
    if (!waitingView || !questionView) return;

    const session = readSession();
    if (!session || session.agreed !== true) {
      window.location.replace("rules.html");
      return;
    }

    const clueTabs = document.getElementById("clueTabs");
    const questionCounter = document.getElementById("questionCounter");
    const questionHeading = document.getElementById("questionHeading");
    const questionImage = document.getElementById("questionImage");
    const clueZoomBtn = document.getElementById("clueZoomBtn");
    const lightbox = document.getElementById("clueLightbox");
    const lightboxImg = document.getElementById("lightboxImg");
    const lightboxCloseBtn = document.getElementById("lightboxCloseBtn");
    const answerForm = document.getElementById("answerForm");
    const answerInput = document.getElementById("answerInput");
    const answerFeedback = document.getElementById("answerFeedback");
    const prevClueBtn = document.getElementById("prevClueBtn");
    const nextClueBtn = document.getElementById("nextClueBtn");
    const submitAnswerBtn = document.getElementById("submitAnswerBtn");

    let latestPayload = null;
    let currentIndex = 0;
    let wasStarted = false;
    let lastRenderedKey = "";
    const draftAnswers = {}; // preserve typed text per clue

    function setFeedback(type, msg) {
      if (!answerFeedback) return;
      if (!msg) {
        answerFeedback.className = "alert";
        answerFeedback.textContent = "";
        return;
      }
      answerFeedback.className = "alert is-visible alert--" + type;
      answerFeedback.textContent = msg;
    }

    function selectClue(idx) {
      if (!latestPayload || !latestPayload.questions) return;
      const target = latestPayload.questions[idx];
      if (!target || !target.unlocked) return; // strictly block locked clues!
      if (answerInput) draftAnswers[currentIndex] = answerInput.value;
      currentIndex = idx;
      setFeedback("", "");
      renderView();
    }

    function renderView() {
      if (!latestPayload) return;

      const started = Boolean(latestPayload.started);
      document.body.classList.toggle("is-question-mode", started);

      if (!started) {
        wasStarted = false;
        currentIndex = 0;
        lastRenderedKey = "";
        document.body.classList.remove("q-bg-1", "q-bg-2", "q-bg-3");
        questionView.hidden = true;
        waitingView.hidden = false;
        return;
      }

      if (!wasStarted) {
        wasStarted = true;
        currentIndex = 0;
      }

      const qs = latestPayload.questions || [];
      if (!qs.length) return;

      // Safety: if current clue somehow became locked (e.g. reset), step back to last unlocked
      if (!qs[currentIndex] || !qs[currentIndex].unlocked) {
        let fallbackIdx = 0;
        for (let i = 0; i < qs.length; i++) {
          if (qs[i].unlocked) fallbackIdx = i;
        }
        currentIndex = fallbackIdx;
      }

      const q = qs[currentIndex];
      waitingView.hidden = true;
      questionView.hidden = false;

      // Switch distinct blurred background per question
      document.body.classList.remove("q-bg-1", "q-bg-2", "q-bg-3");
      document.body.classList.add("q-bg-" + ((currentIndex % 3) + 1));

      // Render compact scrollable level pills (previous clickable, future locked with tooltip)
      if (clueTabs) {
        clueTabs.innerHTML = qs
          .map(function (item, idx) {
            const isActive = idx === currentIndex;
            const classes = ["clue-tab", "clue-tab--compact"];
            if (isActive) classes.push("is-active");
            if (item.solved) classes.push("is-solved");
            if (!item.unlocked) classes.push("is-locked");

            const num = String(idx + 1).padStart(2, "0");
            const label = item.solved ? num + " \u2713" : num;
            const title = item.unlocked
              ? "Level " + num + (item.solved ? " (Solved)" : "")
              : "Level " + num + " unlocks in " + formatCountdown(item.remainingSeconds);

            return (
              '<button type="button" class="' +
              classes.join(" ") +
              '" data-clue-idx="' +
              idx +
              '" title="' +
              escapeHtml(title) +
              '"' +
              (!item.unlocked ? " disabled" : "") +
              ">" +
              escapeHtml(label) +
              "</button>"
            );
          })
          .join("");

        clueTabs.querySelectorAll("[data-clue-idx]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            selectClue(Number(btn.getAttribute("data-clue-idx")));
          });
        });

        const activeBtn = clueTabs.querySelector(".clue-tab.is-active");
        if (activeBtn && typeof activeBtn.scrollIntoView === "function" && lastRenderedKey.indexOf(currentIndex + ":") !== 0) {
          activeBtn.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
        }
      }

      // Only reload image/input when switching clue or newly unlocking it
      const renderKey = currentIndex + ":" + (q.image || "") + ":" + String(q.solved);
      if (renderKey !== lastRenderedKey) {
        lastRenderedKey = renderKey;
        if (questionCounter) questionCounter.textContent = "Question " + (currentIndex + 1) + " of " + qs.length;
        if (questionHeading) questionHeading.textContent = q.title;
        if (questionImage && q.image) {
          questionImage.src = q.image;
          questionImage.alt = q.title;
        }
        if (answerInput) {
          answerInput.value = draftAnswers[currentIndex] || "";
          answerInput.classList.remove("is-error");
        }
        if (submitAnswerBtn) {
          submitAnswerBtn.innerHTML = q.solved
            ? "<span>Solved \u2713</span>"
            : "<span>Submit Answer</span>";
        }
      }

      // Previous button — always accessible for earlier unlocked clues
      if (prevClueBtn) {
        prevClueBtn.disabled = currentIndex === 0;
      }

      // Next button — STRICTLY locked until next clue's server unlock time arrives
      if (nextClueBtn) {
        const nextQ = qs[currentIndex + 1];
        if (!nextQ) {
          nextClueBtn.disabled = true;
          nextClueBtn.innerHTML = "<span>Final Clue</span>";
        } else if (nextQ.unlocked) {
          nextClueBtn.disabled = false;
          nextClueBtn.innerHTML = "<span>Next Clue &rarr;</span>";
        } else {
          nextClueBtn.disabled = true;
          nextClueBtn.innerHTML =
            "<span>Next unlocks in " + formatCountdown(nextQ.remainingSeconds) + "</span>";
        }
      }
    }

    if (prevClueBtn) {
      prevClueBtn.addEventListener("click", function () {
        if (currentIndex > 0) selectClue(currentIndex - 1);
      });
    }

    if (nextClueBtn) {
      nextClueBtn.addEventListener("click", function () {
        if (latestPayload && latestPayload.questions) {
          const nextQ = latestPayload.questions[currentIndex + 1];
          if (nextQ && nextQ.unlocked) selectClue(currentIndex + 1);
        }
      });
    }

    if (answerInput) {
      answerInput.addEventListener("input", function () {
        draftAnswers[currentIndex] = answerInput.value;
        answerInput.classList.remove("is-error");
      });
    }

    if (answerForm) {
      answerForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        const val = answerInput ? answerInput.value.trim() : "";
        if (!val) {
          if (answerInput) {
            answerInput.classList.add("is-error");
            answerInput.focus();
          }
          setFeedback("error", "Please type your answer before submitting.");
          return;
        }
        if (submitAnswerBtn) submitAnswerBtn.disabled = true;
        try {
          const res = await submitTeamAnswer(session, currentIndex, val);
          if (res.correct) {
            setFeedback(
              "success",
              res.alreadySolved
                ? "Correct! You already solved this clue."
                : "Correct answer! Your score has been updated."
            );
            await syncQuestions();
          } else {
            if (answerInput) answerInput.classList.add("is-error");
            setFeedback("error", "Incorrect answer. Inspect the clue image carefully and try again!");
          }
        } catch (err) {
          setFeedback("error", err && err.message ? err.message : "Could not submit answer.");
        } finally {
          if (submitAnswerBtn) submitAnswerBtn.disabled = false;
        }
      });
    }

    // Lightbox zoom for inspecting clue images closely
    function openLightbox() {
      if (!lightbox || !lightboxImg || !questionImage || !questionImage.src) return;
      lightboxImg.src = questionImage.src;
      lightbox.hidden = false;
    }
    function closeLightbox() {
      if (lightbox) lightbox.hidden = true;
    }
    if (clueZoomBtn) clueZoomBtn.addEventListener("click", openLightbox);
    if (questionImage) questionImage.addEventListener("click", openLightbox);
    if (lightboxCloseBtn) lightboxCloseBtn.addEventListener("click", closeLightbox);
    if (lightbox) {
      lightbox.addEventListener("click", function (e) {
        if (e.target === lightbox) closeLightbox();
      });
    }
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeLightbox();
    });

    async function syncQuestions() {
      latestPayload = await fetchQuestions(session.teamId);
      renderView();
    }

    syncQuestions();
    setInterval(syncQuestions, 1000);

    window.addEventListener("storage", function (e) {
      if (e.key === EVENT_KEY) syncQuestions();
    });
    if (eventChannel) {
      eventChannel.addEventListener("message", syncQuestions);
    }
  }

  /* ------------------------------------------------------------------------
     Admin Portal: Step 1 (Passcode Login) -> Step 2 (Dashboard Tabs)
     ------------------------------------------------------------------------ */
  function initAdminPortal() {
    const loginShell = document.getElementById("adminLoginShell");
    const dashboardShell = document.getElementById("adminDashboardShell");
    if (!loginShell || !dashboardShell) return;

    const loginForm = document.getElementById("adminLoginForm");
    const loginCard = document.getElementById("adminLoginCard");
    const passInput = document.getElementById("adminPasscode");
    const loginError = document.getElementById("adminLoginError");
    const loginBtn = document.getElementById("adminLoginBtn");
    const logoutBtn = document.getElementById("adminLogoutBtn");

    const statusPill = document.getElementById("adminStatusPill");
    const statusLabel = document.getElementById("adminStatusLabel");
    const statusBox = document.getElementById("adminStatusBox");
    const statusValue = document.getElementById("adminStatusValue");
    const statusTime = document.getElementById("adminStatusTime");
    const startBtn = document.getElementById("adminStartBtn");
    const stopBtn = document.getElementById("adminStopBtn");
    const clearDemoBtn = document.getElementById("clearDemoBtn");
    const actionError = document.getElementById("adminActionError");
    const storageBanner = document.getElementById("storageModeBanner");

    const statTeams = document.getElementById("statTeams");
    const statAgreed = document.getElementById("statAgreed");
    const statCompleted = document.getElementById("statCompleted");
    const statQuestions = document.getElementById("statQuestions");
    const leaderboardBody = document.getElementById("leaderboardBody");
    const teamsBody = document.getElementById("teamsBody");
    const questionsList = document.getElementById("adminQuestionsList");

    let adminKey = "";
    let pollTimer = null;
    let questionsBuilt = false;
    let currentStorageMode = "";

    function showLoginError(msg) {
      if (loginError) {
        loginError.textContent = msg;
        loginError.classList.add("is-visible");
      }
      if (loginCard) {
        loginCard.classList.remove("is-shaking");
        void loginCard.offsetWidth;
        loginCard.classList.add("is-shaking");
      }
      if (passInput) {
        passInput.classList.add("is-error");
        passInput.focus();
      }
    }

    function clearLoginError() {
      if (loginError) {
        loginError.textContent = "";
        loginError.classList.remove("is-visible");
      }
      if (passInput) passInput.classList.remove("is-error");
    }

    function showActionError(msg) {
      if (!actionError) return;
      actionError.textContent = msg;
      actionError.classList.add("is-visible");
    }

    function clearActionError() {
      if (!actionError) return;
      actionError.textContent = "";
      actionError.classList.remove("is-visible");
    }

    function fmtTime(iso) {
      if (!iso) return "\u2014";
      try {
        return new Date(iso).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        });
      } catch {
        return "\u2014";
      }
    }

    function renderDashboard(data) {
      if (data.storageMode) currentStorageMode = data.storageMode;
      if (storageBanner) {
        if (currentStorageMode === "memory") {
          storageBanner.textContent =
            "Temporary memory mode on Vercel: Start Event works across tabs in this browser immediately. Connect Upstash Redis in Vercel Storage for live sync across all teams' phones.";
          storageBanner.classList.add("is-visible");
        } else {
          storageBanner.textContent = "";
          storageBanner.classList.remove("is-visible");
        }
      }

      let state = data.state || {};
      // In temporary memory mode on Vercel, avoid another cold container overwriting local state
      if (currentStorageMode === "memory") {
        const local = readLocalEventState();
        if (local && local.updatedAt && (!state.updatedAt || local.updatedAt > state.updatedAt)) {
          state = local;
        }
      }
      const live = Boolean(state.started);
      const elapsedSec =
        live && state.startedAt
          ? Math.max(0, Math.floor((Date.now() - new Date(state.startedAt).getTime()) / 1000))
          : 0;
      const stats = data.stats || {};
      const teams = data.teams || [];
      const leaderboard = data.leaderboard || [];
      const questions = data.questions || [];

      if (statusPill) statusPill.classList.toggle("is-live", live);
      if (statusLabel) statusLabel.textContent = live ? "EVENT LIVE" : "WAITING";
      if (statusBox) statusBox.classList.toggle("is-live", live);
      if (statusValue) statusValue.textContent = live ? "EVENT LIVE" : "WAITING (NOT STARTED)";
      if (statusTime) {
        statusTime.textContent =
          live && state.startedAt
            ? "Questions unlocked since " + fmtTime(state.startedAt) + " (" + elapsedSec + "s elapsed)"
            : 'Teams currently see "EVENT STARTS SHORTLY".';
      }
      if (startBtn) startBtn.disabled = live;
      if (stopBtn) stopBtn.disabled = !live;

      if (statTeams) statTeams.textContent = String(stats.totalTeams ?? teams.length);
      if (statAgreed) statAgreed.textContent = String(stats.agreedTeams ?? 0);
      if (statCompleted) statCompleted.textContent = String(stats.completedTeams ?? 0);
      if (statQuestions) statQuestions.textContent = String(stats.totalQuestions ?? questions.length);

      if (leaderboardBody) {
        if (leaderboard.length === 0) {
          leaderboardBody.innerHTML =
            '<tr><td colspan="6" class="table-empty">No teams registered yet.</td></tr>';
        } else {
          leaderboardBody.innerHTML = leaderboard
            .map(function (t, i) {
              const rankClass = i === 0 ? "rank-gold" : i === 1 ? "rank-silver" : i === 2 ? "rank-bronze" : "";
              return (
                "<tr>" +
                '<td><span class="rank-badge ' + rankClass + '">#' + (i + 1) + "</span></td>" +
                "<td><strong>" + escapeHtml(t.name) + "</strong></td>" +
                '<td class="mono-cell">' + escapeHtml(t.teamId) + "</td>" +
                '<td class="score-cell">' + Number(t.score || 0) + "</td>" +
                "<td>" + Number(t.answered || 0) + " / " + (questions.length || 3) + "</td>" +
                '<td class="mono-cell">' + fmtTime(t.lastSubmitAt) + "</td>" +
                "</tr>"
              );
            })
            .join("");
        }
      }

      if (teamsBody) {
        if (teams.length === 0) {
          teamsBody.innerHTML =
            '<tr><td colspan="4" class="table-empty">No teams have logged in yet.</td></tr>';
        } else {
          teamsBody.innerHTML = teams
            .map(function (t) {
              return (
                "<tr>" +
                "<td><strong>" + escapeHtml(t.name) + "</strong></td>" +
                '<td class="mono-cell">' + escapeHtml(t.teamId) + "</td>" +
                "<td>" + (t.agreed ? '<span class="pill-ok">Agreed</span>' : '<span class="pill-wait">Pending</span>') + "</td>" +
                "<td>" + Number(t.answered || 0) + " / " + (questions.length || 3) + " clues</td>" +
                "</tr>"
              );
            })
            .join("");
        }
      }

      if (questionsList) {
        if (!questionsBuilt || questionsList.children.length !== questions.length) {
          questionsList.innerHTML = questions
            .map(function (q, idx) {
              const thumb = q.image
                ? '<img class="admin-q-thumb" loading="lazy" src="' + escapeHtml(q.image) + '" alt="' + escapeHtml(q.title) + '" />'
                : "";
              return (
                '<li class="rule-item admin-q-item">' +
                '<span class="rule-num">' + String(idx + 1).padStart(2, "0") + "</span>" +
                '<div class="admin-q-body">' +
                thumb +
                '<div class="rule-text">' +
                "<strong>" + escapeHtml(q.title) + "</strong> &nbsp;" +
                '<span class="admin-q-badge pill-wait" data-q-badge="' + idx + '"></span>' +
                '<div class="answer-hint">Answer key: <code>' + escapeHtml(q.answer) + "</code> &bull; Unlock delay: <code>" + q.unlockAfterSeconds + "s</code></div>" +
                "</div></div></li>"
              );
            })
            .join("");
          questionsBuilt = true;
        }
        questions.forEach(function (q, idx) {
          const badgeEl = questionsList.querySelector('[data-q-badge="' + idx + '"]');
          if (!badgeEl) return;
          if (q.unlocked) {
            badgeEl.className = "admin-q-badge pill-ok";
            badgeEl.textContent = "Unlocked";
          } else {
            badgeEl.className = "admin-q-badge pill-wait";
            badgeEl.textContent = "Unlocks at +" + q.unlockAfterSeconds + "s (" + formatCountdown(q.remainingSeconds) + " left)";
          }
        });
      }
    }

    async function refreshDashboard() {
      if (!adminKey) return;
      try {
        const data = await adminApi("/api/admin/dashboard", "GET", adminKey);
        renderDashboard(data);
      } catch (err) {
        if (err && err.message === "Invalid admin passcode.") logout();
      }
    }

    function openDashboard(initialData) {
      loginShell.hidden = true;
      dashboardShell.hidden = false;
      renderDashboard(initialData);
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(refreshDashboard, 1500);
    }

    function logout() {
      adminKey = "";
      try {
        sessionStorage.removeItem(ADMIN_SESSION_KEY);
      } catch {
        // ignore
      }
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      dashboardShell.hidden = true;
      loginShell.hidden = false;
      if (passInput) passInput.value = "";
      clearLoginError();
    }

    document.querySelectorAll("[data-admin-tab]").forEach(function (tabBtn) {
      tabBtn.addEventListener("click", function () {
        const target = tabBtn.getAttribute("data-admin-tab");
        document.querySelectorAll("[data-admin-tab]").forEach(function (b) {
          const active = b === tabBtn;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-selected", String(active));
        });
        document.querySelectorAll(".admin-panel").forEach(function (panel) {
          panel.hidden = panel.id !== "tab-" + target;
        });
      });
    });

    if (passInput) passInput.addEventListener("input", clearLoginError);

    if (loginForm) {
      loginForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        clearLoginError();
        const key = passInput ? passInput.value.trim() : "";
        if (!key) {
          showLoginError("Please enter the admin passcode.");
          return;
        }
        if (loginBtn) loginBtn.disabled = true;
        try {
          const data = await adminApi("/api/admin/login", "POST", key);
          adminKey = key;
          try {
            sessionStorage.setItem(ADMIN_SESSION_KEY, key);
          } catch {
            // ignore
          }
          openDashboard(data);
        } catch (err) {
          showLoginError(err && err.message ? err.message : "Invalid admin passcode.");
        } finally {
          if (loginBtn) loginBtn.disabled = false;
        }
      });
    }

    if (logoutBtn) logoutBtn.addEventListener("click", logout);

    if (startBtn) {
      startBtn.addEventListener("click", async function () {
        clearActionError();
        startBtn.disabled = true;
        try {
          const resp = await adminApi("/api/admin/start", "POST", adminKey);
          const nextState = resp && resp.state ? resp.state : resp;
          if (nextState) writeLocalEventState(nextState);
          if (resp && resp.questions) {
            renderDashboard(resp);
          } else {
            await refreshDashboard();
          }
        } catch (err) {
          startBtn.disabled = false;
          showActionError(err.message || "Could not start event.");
        }
      });
    }

    if (stopBtn) {
      stopBtn.addEventListener("click", async function () {
        clearActionError();
        stopBtn.disabled = true;
        try {
          const resp = await adminApi("/api/admin/stop", "POST", adminKey);
          const nextState = resp && resp.state ? resp.state : resp;
          if (nextState) writeLocalEventState(nextState);
          if (resp && resp.questions) {
            renderDashboard(resp);
          } else {
            await refreshDashboard();
          }
        } catch (err) {
          stopBtn.disabled = false;
          showActionError(err.message || "Could not reset event.");
        }
      });
    }

    if (clearDemoBtn) {
      clearDemoBtn.addEventListener("click", async function () {
        clearActionError();
        try {
          const data = await adminApi("/api/admin/clear-demo", "POST", adminKey);
          renderDashboard(data);
        } catch (err) {
          showActionError(err.message || "Could not clear sample data.");
        }
      });
    }

    try {
      const savedKey = sessionStorage.getItem(ADMIN_SESSION_KEY);
      if (savedKey) {
        adminApi("/api/admin/login", "POST", savedKey)
          .then(function (data) {
            adminKey = savedKey;
            openDashboard(data);
          })
          .catch(function () {
            sessionStorage.removeItem(ADMIN_SESSION_KEY);
          });
      }
    } catch {
      // ignore
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    initAtmosphere();
    initLoginPage();
    initRulesPage();
    initCasePage();
    initAdminPortal();
  });
})();

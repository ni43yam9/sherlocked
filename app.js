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

  function formatDuration(sec) {
    if (sec === null || sec === undefined || !Number.isFinite(Number(sec))) return "\u2014";
    const total = Math.max(0, Math.round(Number(sec)));
    const hrs = Math.floor(total / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const rem = total % 60;
    if (hrs > 0) {
      return (
        String(hrs).padStart(2, "0") +
        ":" +
        String(mins).padStart(2, "0") +
        ":" +
        String(rem).padStart(2, "0")
      );
    }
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
          if (local.paused) params.set("paused", "1");
          if (local.pausedAt) params.set("pausedAt", local.pausedAt);
          if (local.pausedTotalSeconds) params.set("pausedTotalSeconds", String(local.pausedTotalSeconds));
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
        paused: Boolean(local && local.paused),
        pausedTotalSeconds: Number(local && local.pausedTotalSeconds ? local.pausedTotalSeconds : 0),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || "Could not submit answer.");
    }
    return data;
  }

  async function teamLogin(teamId, password) {
    if (!isHttp()) {
      throw new Error("Server not connected. Start python server.py first.");
    }
    const res = await fetch("/api/team/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ teamId: teamId, password: password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || "Login failed.");
    }
    return data;
  }

  async function adminApi(path, method, adminKey, bodyObj) {
    if (isHttp()) {
      const headers = { "X-Admin-Key": adminKey };
      const opts = { method: method, headers: headers, cache: "no-store" };
      if (bodyObj !== undefined) {
        headers["Content-Type"] = "application/json";
        opts.body = JSON.stringify(bodyObj);
      }
      const res = await fetch(path, opts);
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) throw new Error(data.error || "Invalid admin passcode.");
      if (!res.ok) throw new Error(data.error || "Server request failed.");
      return data;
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

    const teamIdInput = document.getElementById("teamId");
    const passInput = document.getElementById("teamPassword");
    const togglePassBtn = document.getElementById("toggleTeamPass");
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
    if (existing && existing.teamId) {
      teamIdInput.value = existing.teamId;
    }

    if (togglePassBtn && passInput) {
      togglePassBtn.addEventListener("click", function () {
        const isHidden = passInput.type === "password";
        passInput.type = isHidden ? "text" : "password";
        togglePassBtn.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
        togglePassBtn.innerHTML = isHidden
          ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>'
          : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
      });
    }

    function clearErrors() {
      errorBox.classList.remove("is-visible");
      errorBox.textContent = "";
      [teamIdInput, passInput].forEach((el) => el.classList.remove("is-error"));
    }

    [teamIdInput, passInput].forEach((el) => el.addEventListener("input", clearErrors));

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

      const teamId = teamIdInput.value.trim();
      const password = passInput.value.trim();

      if (!teamId) {
        showError("Please enter your Team ID to continue.", teamIdInput);
        return;
      }
      if (!password) {
        showError("Please enter the event password.", passInput);
        return;
      }

      loginBtn.disabled = true;
      try {
        const resp = await teamLogin(teamId, password);
        const team = resp.team || { name: teamId, teamId: teamId, agreed: false };
        const alreadyAgreed = Boolean(team.agreed);
        const sessionObj = {
          name: team.name,
          teamId: team.teamId,
          loggedInAt: new Date().toISOString(),
          agreed: alreadyAgreed,
          agreedAt: alreadyAgreed ? new Date().toISOString() : null,
        };
        writeSession(sessionObj, false);

        loginBtn.innerHTML =
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg><span>Unsealing Dossier...</span>';

        setTimeout(function () {
          window.location.href = alreadyAgreed ? "case.html" : "rules.html";
        }, 420);
      } catch (err) {
        loginBtn.disabled = false;
        loginBtn.innerHTML = defaultLoginBtnHTML;
        const msg = err && err.message ? err.message : "Could not log in.";
        const target = /password/i.test(msg) ? passInput : teamIdInput;
        showError(msg, target);
      }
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
    const pausedView = document.getElementById("pausedView");
    const questionView = document.getElementById("questionView");
    const completeView = document.getElementById("completeView");
    const completeLbActions = document.getElementById("completeLbActions");
    if (!waitingView || !questionView) return;

    const session = readSession();
    if (!session || session.agreed !== true) {
      window.location.replace("rules.html");
      return;
    }

    const questionHeading = document.getElementById("questionHeading");
    const questionImage = document.getElementById("questionImage");
    const clueZoomBtn = document.getElementById("clueZoomBtn");
    const lightbox = document.getElementById("clueLightbox");
    const lightboxImg = document.getElementById("lightboxImg");
    const lightboxCloseBtn = document.getElementById("lightboxCloseBtn");
    const answerForm = document.getElementById("answerForm");
    const answerInput = document.getElementById("answerInput");
    const answerFeedback = document.getElementById("answerFeedback");
    const submitAnswerBtn = document.getElementById("submitAnswerBtn");

    let latestPayload = null;
    let currentIndex = 0;
    let lastRenderedKey = "";
    let advancing = false;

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

    function findCurrentQuestionIndex(qs) {
      // Jump straight to the first unlocked unsolved question; if all solved, return -1
      for (let i = 0; i < qs.length; i++) {
        if (qs[i].unlocked && !qs[i].solved) return i;
      }
      return -1;
    }

    function renderView() {
      if (!latestPayload) return;

      const started = Boolean(latestPayload.started);
      const paused = Boolean(latestPayload.paused);
      document.body.classList.toggle("is-question-mode", started && !paused);

      if (!started) {
        currentIndex = 0;
        lastRenderedKey = "";
        document.body.classList.remove("q-bg-1", "q-bg-2", "q-bg-3");
        questionView.hidden = true;
        if (pausedView) pausedView.hidden = true;
        if (completeView) completeView.hidden = true;
        waitingView.hidden = false;
        return;
      }

      if (paused) {
        document.body.classList.remove("q-bg-1", "q-bg-2", "q-bg-3");
        waitingView.hidden = true;
        questionView.hidden = true;
        if (completeView) completeView.hidden = true;
        if (pausedView) pausedView.hidden = false;
        return;
      }

      if (pausedView) pausedView.hidden = true;

      const qs = latestPayload.questions || [];
      if (!qs.length) return;

      if (advancing) return;

      const targetIdx = findCurrentQuestionIndex(qs);
      if (targetIdx === -1) {
        document.body.classList.remove("q-bg-1", "q-bg-2", "q-bg-3");
        waitingView.hidden = true;
        questionView.hidden = true;
        if (completeView) completeView.hidden = false;
        if (completeLbActions) {
          completeLbActions.hidden = false;
        }
        return;
      }

      currentIndex = targetIdx;
      const q = qs[currentIndex];
      waitingView.hidden = true;
      if (completeView) completeView.hidden = true;
      questionView.hidden = false;

      // Switch distinct blurred background per question
      document.body.classList.remove("q-bg-1", "q-bg-2", "q-bg-3");
      document.body.classList.add("q-bg-" + ((currentIndex % 3) + 1));

      const renderKey = currentIndex + ":" + (q.image || "");
      if (renderKey !== lastRenderedKey) {
        lastRenderedKey = renderKey;
        if (questionHeading) questionHeading.textContent = q.title;
        if (questionImage && q.image) {
          questionImage.src = q.image;
          questionImage.alt = q.title;
        }
        if (answerInput) {
          answerInput.value = "";
          answerInput.classList.remove("is-error");
        }
        setFeedback("", "");
      }
    }

    if (answerInput) {
      answerInput.addEventListener("input", function () {
        answerInput.classList.remove("is-error");
      });
    }

    if (answerForm) {
      answerForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        if (advancing) return;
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
            advancing = true;
            setFeedback(
              "success",
              res.hasNext
                ? "Correct! Opening the next question..."
                : "Correct! Congratulations — all questions completed!"
            );
            setTimeout(async function () {
              advancing = false;
              lastRenderedKey = "";
              await syncQuestions();
            }, 650);
          } else {
            if (answerInput) answerInput.classList.add("is-error");
            setFeedback("error", "Incorrect answer. Check the question image carefully and try again!");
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
    const pauseBtn = document.getElementById("adminPauseBtn");
    const toggleLbVisBtn = document.getElementById("toggleLbVisBtn");
    const lbVisBadge = document.getElementById("lbVisBadge");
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
    const universalPassForm = document.getElementById("universalPassForm");
    const universalPassInput = document.getElementById("universalPassInput");
    const universalPassMsg = document.getElementById("universalPassMsg");
    const addTeamForm = document.getElementById("addTeamForm");
    const newTeamName = document.getElementById("newTeamName");
    const newTeamId = document.getElementById("newTeamId");
    const addTeamMsg = document.getElementById("addTeamMsg");
    const addQuestionForm = document.getElementById("addQuestionForm");
    const questionDropzone = document.getElementById("questionDropzone");
    const newQuestionFile = document.getElementById("newQuestionFile");
    const dropzonePrompt = document.getElementById("dropzonePrompt");
    const dropzonePreview = document.getElementById("dropzonePreview");
    const dropzonePreviewImg = document.getElementById("dropzonePreviewImg");
    const dropzoneFileName = document.getElementById("dropzoneFileName");
    const dropzoneFileSize = document.getElementById("dropzoneFileSize");
    const dropzoneClearBtn = document.getElementById("dropzoneClearBtn");
    const addQuestionBtn = document.getElementById("addQuestionBtn");
    const newQuestionAnswer = document.getElementById("newQuestionAnswer");
    const newQuestionTitle = document.getElementById("newQuestionTitle");
    const addQuestionMsg = document.getElementById("addQuestionMsg");
    const questionsCountLabel = document.getElementById("questionsCountLabel");

    let pendingImageData = "";

    let adminKey = "";
    let pollTimer = null;
    let questionsSignature = "";
    let currentStorageMode = "";
    let universalPassInitialized = false;

    function setMiniAlert(el, type, msg) {
      if (!el) return;
      if (!msg) {
        el.className = "alert";
        el.textContent = "";
        return;
      }
      el.className = "alert is-visible alert--" + type;
      el.textContent = msg;
    }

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
      const paused = Boolean(live && state.paused);
      const elapsedSec = live
        ? Math.max(
            0,
            Math.floor(
              ((paused && state.pausedAt ? new Date(state.pausedAt).getTime() : Date.now()) -
                new Date(state.startedAt).getTime()) /
                1000 -
                Number(state.pausedTotalSeconds || 0)
            )
          )
        : 0;
      const stats = data.stats || {};
      const teams = data.teams || [];
      const leaderboard = data.leaderboard || [];
      const questions = data.questions || [];

      if (statusPill) {
        statusPill.classList.toggle("is-live", live && !paused);
        statusPill.classList.toggle("is-paused", paused);
      }
      if (statusLabel) {
        statusLabel.textContent = paused ? "PAUSED" : live ? "EVENT LIVE" : "WAITING";
      }
      if (statusBox) {
        statusBox.classList.toggle("is-live", live && !paused);
        statusBox.classList.toggle("is-paused", paused);
      }
      if (statusValue) {
        statusValue.textContent = paused
          ? "QUIZ PAUSED BY ADMIN"
          : live
          ? "EVENT LIVE"
          : "WAITING (NOT STARTED)";
      }
      if (statusTime) {
        if (paused) {
          statusTime.textContent =
            'Teams currently see "QUIZ PAUSED". Timers frozen at ' + elapsedSec + "s.";
        } else if (live && state.startedAt) {
          statusTime.textContent =
            "Questions unlocked since " + fmtTime(state.startedAt) + " (" + elapsedSec + "s elapsed)";
        } else {
          statusTime.textContent = 'Teams currently see "EVENT STARTS SHORTLY".';
        }
      }
      if (startBtn) startBtn.disabled = live;
      if (pauseBtn) {
        pauseBtn.disabled = !live;
        pauseBtn.classList.toggle("is-resuming", paused);
        pauseBtn.innerHTML = paused ? "<span>Resume Quiz</span>" : "<span>Pause Quiz</span>";
      }
      const lbVisible = Boolean(state.leaderboardVisible);
      if (lbVisBadge) {
        lbVisBadge.className = lbVisible ? "pill-ok" : "pill-wait";
        lbVisBadge.textContent = lbVisible ? "Visible to Teams" : "Hidden from Teams";
      }
      if (toggleLbVisBtn) {
        toggleLbVisBtn.innerHTML = lbVisible
          ? "<span>Hide Leaderboard from Teams</span>"
          : "<span>Show Leaderboard to Teams</span>";
        toggleLbVisBtn.classList.toggle("is-lb-shown", lbVisible);
      }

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
              const isDone = Boolean(t.completed && t.completionTimeSeconds !== null && t.completionTimeSeconds !== undefined);
              const statusHtml = isDone
                ? '<span class="pill-ok">' + (i === 0 ? "Winner" : "Completed") + "</span>"
                : '<span class="pill-wait">In Progress</span>';
              const timeHtml = isDone
                ? '<span class="score-cell">' + formatDuration(t.completionTimeSeconds) + "</span>"
                : '<span class="mono-cell" style="color:var(--ink-muted);">\u2014</span>';
              return (
                "<tr>" +
                '<td><span class="rank-badge ' + rankClass + '">#' + (i + 1) + "</span></td>" +
                "<td><strong>" + escapeHtml(t.name) + "</strong></td>" +
                '<td class="mono-cell">' + escapeHtml(t.teamId) + "</td>" +
                "<td>" + statusHtml + "</td>" +
                "<td>" + timeHtml + "</td>" +
                "<td>" + Number(t.score || 0) + " / " + (questions.length || 0) + "</td>" +
                "</tr>"
              );
            })
            .join("");
        }
      }

      if (universalPassInput && data.teamPassword && !universalPassInitialized) {
        universalPassInput.value = data.teamPassword;
        universalPassInitialized = true;
      }

      if (teamsBody) {
        if (teams.length === 0) {
          teamsBody.innerHTML =
            '<tr><td colspan="3" class="table-empty">No teams added yet. Use &ldquo;Add New Team&rdquo; above.</td></tr>';
        } else {
          teamsBody.innerHTML = teams
            .map(function (t) {
              return (
                "<tr>" +
                "<td><strong>" + escapeHtml(t.name) + "</strong></td>" +
                '<td class="mono-cell">' + escapeHtml(t.teamId) + "</td>" +
                '<td style="text-align: right;"><button class="btn-delete-team" type="button" data-delete-team="' + escapeHtml(t.teamId) + '">Delete</button></td>' +
                "</tr>"
              );
            })
            .join("");
        }
      }

      if (questionsCountLabel) questionsCountLabel.textContent = String(questions.length);

      if (questionsList) {
        const sig = questions.map((q) => q.id + ":" + q.title + ":" + q.answer).join("|");
        if (sig !== questionsSignature) {
          questionsSignature = sig;
          if (questions.length === 0) {
            questionsList.innerHTML =
              '<li class="rule-item"><div class="rule-text" style="font-style:italic;color:var(--ink-muted);">No questions stored yet. Add one above.</div></li>';
          } else {
            questionsList.innerHTML = questions
              .map(function (q, idx) {
                const thumb = q.image
                  ? '<img class="admin-q-thumb" loading="lazy" src="' + escapeHtml(q.image) + '" alt="' + escapeHtml(q.title) + '" />'
                  : "";
                return (
                  '<li class="rule-item admin-q-item">' +
                  '<span class="rule-num">' + String(idx + 1).padStart(2, "0") + "</span>" +
                  '<div class="admin-q-row">' +
                  '<div class="admin-q-body">' +
                  thumb +
                  '<div class="rule-text">' +
                  "<strong>" + escapeHtml(q.title) + "</strong>" +
                  '<div class="answer-hint">Answer key: <code>' + escapeHtml(q.answer) + "</code></div>" +
                  "</div></div>" +
                  '<button class="btn-delete-team" type="button" data-delete-question="' + Number(q.id) + '">Delete</button>' +
                  "</div></li>"
                );
              })
              .join("");
          }
        }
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

    if (pauseBtn) {
      pauseBtn.addEventListener("click", async function () {
        clearActionError();
        pauseBtn.disabled = true;
        try {
          const resp = await adminApi("/api/admin/pause", "POST", adminKey);
          const nextState = resp && resp.state ? resp.state : resp;
          if (nextState) writeLocalEventState(nextState);
          if (resp && resp.questions) {
            renderDashboard(resp);
          } else {
            await refreshDashboard();
          }
        } catch (err) {
          pauseBtn.disabled = false;
          showActionError(err.message || "Could not pause/resume quiz.");
        }
      });
    }

    if (toggleLbVisBtn) {
      toggleLbVisBtn.addEventListener("click", async function () {
        clearActionError();
        toggleLbVisBtn.disabled = true;
        try {
          const data = await adminApi("/api/admin/leaderboard-toggle", "POST", adminKey);
          renderDashboard(data);
        } catch (err) {
          showActionError(err.message || "Could not update leaderboard visibility.");
        } finally {
          toggleLbVisBtn.disabled = false;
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

    if (universalPassForm) {
      universalPassForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        setMiniAlert(universalPassMsg, "", "");
        const nextPass = universalPassInput ? universalPassInput.value.trim() : "";
        if (nextPass.length < 3) {
          setMiniAlert(universalPassMsg, "error", "Password must be at least 3 characters.");
          return;
        }
        try {
          const data = await adminApi("/api/admin/team-password", "POST", adminKey, { password: nextPass });
          universalPassInitialized = true;
          renderDashboard(data);
          setMiniAlert(universalPassMsg, "success", 'Saved! Teams now log in with "' + nextPass + '".');
        } catch (err) {
          setMiniAlert(universalPassMsg, "error", err.message || "Could not update password.");
        }
      });
    }

    if (addTeamForm) {
      addTeamForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        setMiniAlert(addTeamMsg, "", "");
        const name = newTeamName ? newTeamName.value.trim() : "";
        const teamId = newTeamId ? newTeamId.value.trim() : "";
        if (!name || !teamId) {
          setMiniAlert(addTeamMsg, "error", "Enter both Team Name and Team ID.");
          return;
        }
        try {
          const data = await adminApi("/api/admin/team/add", "POST", adminKey, { name: name, teamId: teamId });
          if (newTeamName) newTeamName.value = "";
          if (newTeamId) newTeamId.value = "";
          renderDashboard(data);
          setMiniAlert(addTeamMsg, "success", "Added team " + name + " (" + teamId + ").");
        } catch (err) {
          setMiniAlert(addTeamMsg, "error", err.message || "Could not add team.");
        }
      });
    }

    if (teamsBody) {
      teamsBody.addEventListener("click", async function (e) {
        const btn = e.target.closest("[data-delete-team]");
        if (!btn) return;
        const tid = btn.getAttribute("data-delete-team");
        if (!tid) return;
        clearActionError();
        btn.disabled = true;
        try {
          const data = await adminApi("/api/admin/team/delete", "POST", adminKey, { teamId: tid });
          renderDashboard(data);
        } catch (err) {
          btn.disabled = false;
          showActionError(err.message || "Could not delete team.");
        }
      });
    }

    function resetDropzone() {
      pendingImageData = "";
      if (newQuestionFile) newQuestionFile.value = "";
      if (dropzonePreviewImg) dropzonePreviewImg.src = "";
      if (dropzonePreview) dropzonePreview.hidden = true;
      if (dropzonePrompt) dropzonePrompt.hidden = false;
    }

    function readAndCompressImage(file) {
      return new Promise(function (resolve, reject) {
        const reader = new FileReader();
        reader.onerror = function () {
          reject(new Error("Could not read selected image file."));
        };
        reader.onload = function () {
          const dataUrl = String(reader.result || "");
          // Keep small PNG/GIF/WebP as-is (preserves transparency & crispness for diagrams/GIFs)
          if (file.size <= 350 * 1024 && /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(dataUrl)) {
            resolve(dataUrl);
            return;
          }
          const img = new Image();
          img.onerror = function () {
            reject(new Error("Invalid image file."));
          };
          img.onload = function () {
            const maxDim = 1280;
            let w = img.naturalWidth || img.width;
            let h = img.naturalHeight || img.height;
            if (w > maxDim || h > maxDim) {
              const scale = maxDim / Math.max(w, h);
              w = Math.round(w * scale);
              h = Math.round(h * scale);
            }
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "#14100c";
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL("image/jpeg", 0.84));
          };
          img.src = dataUrl;
        };
        reader.readAsDataURL(file);
      });
    }

    async function handleSelectedImageFile(file) {
      setMiniAlert(addQuestionMsg, "", "");
      if (!file) return;
      if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
        setMiniAlert(addQuestionMsg, "error", "Please upload a PNG, JPG, WEBP, or GIF image.");
        return;
      }
      if (file.size > 12 * 1024 * 1024) {
        setMiniAlert(addQuestionMsg, "error", "Image is too large (max 12 MB).");
        return;
      }
      try {
        const compressed = await readAndCompressImage(file);
        pendingImageData = compressed;
        if (dropzonePreviewImg) dropzonePreviewImg.src = compressed;
        if (dropzoneFileName) dropzoneFileName.textContent = file.name;
        if (dropzoneFileSize) {
          const kb = Math.max(1, Math.round((compressed.length * 0.75) / 1024));
          dropzoneFileSize.textContent = kb + " KB ready to upload";
        }
        if (dropzonePrompt) dropzonePrompt.hidden = true;
        if (dropzonePreview) dropzonePreview.hidden = false;
      } catch (err) {
        resetDropzone();
        setMiniAlert(addQuestionMsg, "error", err.message || "Could not load image.");
      }
    }

    if (questionDropzone && newQuestionFile) {
      questionDropzone.addEventListener("click", function (e) {
        if (e.target.closest("#dropzoneClearBtn")) return;
        newQuestionFile.click();
      });
      questionDropzone.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          newQuestionFile.click();
        }
      });
      newQuestionFile.addEventListener("change", function () {
        const file = newQuestionFile.files && newQuestionFile.files[0];
        if (file) handleSelectedImageFile(file);
      });
      ["dragenter", "dragover"].forEach(function (evName) {
        questionDropzone.addEventListener(evName, function (e) {
          e.preventDefault();
          e.stopPropagation();
          questionDropzone.classList.add("is-dragover");
        });
      });
      ["dragleave", "drop"].forEach(function (evName) {
        questionDropzone.addEventListener(evName, function (e) {
          e.preventDefault();
          e.stopPropagation();
          questionDropzone.classList.remove("is-dragover");
        });
      });
      questionDropzone.addEventListener("drop", function (e) {
        const files = e.dataTransfer && e.dataTransfer.files;
        if (files && files[0]) handleSelectedImageFile(files[0]);
      });
    }

    if (dropzoneClearBtn) {
      dropzoneClearBtn.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        resetDropzone();
        if (newQuestionFile) newQuestionFile.click();
      });
    }

    if (addQuestionForm) {
      addQuestionForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        setMiniAlert(addQuestionMsg, "", "");
        const answer = newQuestionAnswer ? newQuestionAnswer.value.trim() : "";
        const title = newQuestionTitle ? newQuestionTitle.value.trim() : "";
        if (!pendingImageData) {
          setMiniAlert(addQuestionMsg, "error", "Please drag & drop or upload a question image first.");
          return;
        }
        if (!answer) {
          setMiniAlert(addQuestionMsg, "error", "Enter the correct answer.");
          return;
        }
        if (addQuestionBtn) addQuestionBtn.disabled = true;
        try {
          const data = await adminApi("/api/admin/question/add", "POST", adminKey, {
            imageData: pendingImageData,
            answer: answer,
            title: title,
          });
          resetDropzone();
          if (newQuestionAnswer) newQuestionAnswer.value = "";
          if (newQuestionTitle) newQuestionTitle.value = "";
          renderDashboard(data);
          setMiniAlert(addQuestionMsg, "success", "Question uploaded! Total questions: " + data.stats.totalQuestions);
        } catch (err) {
          setMiniAlert(addQuestionMsg, "error", err.message || "Could not add question.");
        } finally {
          if (addQuestionBtn) addQuestionBtn.disabled = false;
        }
      });
    }

    if (questionsList) {
      questionsList.addEventListener("click", async function (e) {
        const btn = e.target.closest("[data-delete-question]");
        if (!btn) return;
        const qid = Number(btn.getAttribute("data-delete-question"));
        if (!Number.isInteger(qid)) return;
        clearActionError();
        btn.disabled = true;
        try {
          const data = await adminApi("/api/admin/question/delete", "POST", adminKey, { id: qid });
          renderDashboard(data);
        } catch (err) {
          btn.disabled = false;
          showActionError(err.message || "Could not delete question.");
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

  /* ------------------------------------------------------------------------
     Public Leaderboard Page (leaderboard.html) — Admin-Gated Visibility
     ------------------------------------------------------------------------ */
  function initLeaderboardPage() {
    const hiddenView = document.getElementById("lbHiddenView");
    const visibleView = document.getElementById("lbVisibleView");
    const tbody = document.getElementById("publicLeaderboardBody");
    if (!hiddenView || !visibleView || !tbody) return;

    async function refreshPublicLeaderboard() {
      try {
        const res = await fetch("/api/leaderboard", { cache: "no-store" });
        if (res.status === 403 || !res.ok) {
          visibleView.hidden = true;
          hiddenView.hidden = false;
          return;
        }
        const data = await res.json();
        if (!data || !data.visible) {
          visibleView.hidden = true;
          hiddenView.hidden = false;
          return;
        }
        hiddenView.hidden = true;
        visibleView.hidden = false;
        const rows = data.leaderboard || [];
        const totalQ = Number(data.totalQuestions || 0);
        if (!rows.length) {
          tbody.innerHTML =
            '<tr><td colspan="6" class="table-empty">No teams registered yet.</td></tr>';
          return;
        }
        tbody.innerHTML = rows
          .map(function (t, i) {
            const rankClass = i === 0 ? "rank-gold" : i === 1 ? "rank-silver" : i === 2 ? "rank-bronze" : "";
            const isDone = Boolean(t.completed && t.completionTimeSeconds !== null && t.completionTimeSeconds !== undefined);
            const statusHtml = isDone
              ? '<span class="pill-ok">' + (i === 0 ? "Winner" : "Completed") + "</span>"
              : '<span class="pill-wait">In Progress</span>';
            const timeHtml = isDone
              ? '<span class="score-cell">' + formatDuration(t.completionTimeSeconds) + "</span>"
              : '<span class="mono-cell" style="color:var(--ink-muted);">\u2014</span>';
            return (
              "<tr>" +
              '<td><span class="rank-badge ' + rankClass + '">#' + (i + 1) + "</span></td>" +
              "<td><strong>" + escapeHtml(t.name) + "</strong></td>" +
              '<td class="mono-cell">' + escapeHtml(t.teamId) + "</td>" +
              "<td>" + statusHtml + "</td>" +
              "<td>" + timeHtml + "</td>" +
              "<td>" + Number(t.score || 0) + " / " + totalQ + "</td>" +
              "</tr>"
            );
          })
          .join("");
      } catch {
        visibleView.hidden = true;
        hiddenView.hidden = false;
      }
    }

    refreshPublicLeaderboard();
    setInterval(refreshPublicLeaderboard, 2000);
  }

  document.addEventListener("DOMContentLoaded", function () {
    initAtmosphere();
    initLoginPage();
    initRulesPage();
    initCasePage();
    initAdminPortal();
    initLeaderboardPage();
  });
})();

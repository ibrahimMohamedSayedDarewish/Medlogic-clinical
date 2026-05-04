import { db } from "./firebase-init.js";
import {
  doc,
  getDoc,
  setDoc,
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const TAG_COLORS = {
  "#hard": "hard",
  "#easy": "easy",
  "#important": "important",
};

function getTagClass(tag) {
  const lower = tag.toLowerCase();
  for (const key in TAG_COLORS) {
    if (lower.includes(key.slice(1))) return TAG_COLORS[key];
  }
  return "default";
}

// ============================================================
// MAIN INIT FUNCTION  (called by lecture-details.js)
// ============================================================
export async function initTab(
  container,
  { lectureId, moduleId, userRole, user, db: _db },
) {
  const isAdmin = userRole === "admin" || userRole === "superadmin";
  const uid = user.uid;

  // Firestore refs
  const taskRef = doc(db, `users/${uid}/lecture_tasks`, lectureId);
  const adminRef = doc(db, "lecture_admin_flags", lectureId);
  const tagHeroEl = document.getElementById("lecture-hero-tag");

  // --- Load task data from Firestore ---
  let taskData = {
    studied: false,
    studiedAt: null,
    solved: false,
    revision: false,
    tag: "",
  };
  let adminData = { colleague: false };

  try {
    const snap = await getDoc(taskRef);
    if (snap.exists()) taskData = { ...taskData, ...snap.data() };
  } catch (e) {}

  try {
    const snap = await getDoc(adminRef);
    if (snap.exists()) adminData = { ...adminData, ...snap.data() };
  } catch (e) {}

  // Load Pomodoro from localStorage
  const pomoKey = `pomodoro_${lectureId}`;
  let pomoState = loadPomoState(pomoKey);

  // ============================================================
  // RENDER
  // ============================================================
  container.innerHTML = `
    <div class="tasks-container">

        <!-- ===== TO-DO LIST ===== -->
        <div class="tasks-section-card">
            <div class="tasks-section-header">
                <i class="fas fa-tasks"></i>
                <h3 id="todo-heading">${userRole !== "student" ? "المهام (Tasks)" : "المهام"}</h3>
            </div>
            <div class="todo-list" id="todo-list">
                <!-- Rendered by JS -->
            </div>
        </div>

        <!-- ===== TAG SECTION ===== -->
        <div class="tasks-section-card">
            <div class="tasks-section-header">
                <i class="fas fa-tag"></i>
                <h3>الوسم الخاص (Tag)</h3>
            </div>
            <div class="tag-input-row">
                <input type="text" class="tag-input" id="tag-input"
                    placeholder="#hard, #easy, #important ..." value="${taskData.tag || ""}">
                <button class="tag-save-btn" id="tag-save-btn">
                    <i class="fas fa-save"></i>
                </button>
            </div>
            <div class="tag-preview" id="tag-preview"></div>
        </div>

        <!-- ===== POMODORO TIMER ===== -->
        <div class="tasks-section-card">
            <div class="tasks-section-header">
                <i class="fas fa-clock"></i>
                <h3>مؤقت بومودورو (Pomodoro)</h3>
            </div>
            <div class="pomodoro-layout">
                <!-- Setup Panel -->
                <div class="pomo-setup" id="pomo-setup">
                    <h4>إعداد الجلسة</h4>

                    <div>
                        <label>عدد الجلسات (Sessions)</label>
                        <input type="number" id="pomo-count" min="1" max="20" value="${pomoState.config.count}" placeholder="e.g. 4">
                    </div>
                    <div>
                        <label>مدة الجلسة (min)</label>
                        <input type="number" id="pomo-duration" min="1" max="120" value="${pomoState.config.duration}" placeholder="25">
                    </div>
                    <div>
                        <label>مدة الاستراحة (min)</label>
                        <input type="number" id="pomo-break" min="0" max="60" value="${pomoState.config.breakDur}" placeholder="5">
                    </div>

                    <div>
                        <label>أسماء الجلسات</label>
                        <div class="session-names-section" id="session-names-section"></div>
                    </div>

                    <button class="pomo-btn primary" id="pomo-start-btn">
                        <i class="fas fa-play"></i> ابدأ
                    </button>
                    <button class="pomo-btn secondary" id="pomo-reset-btn">
                        <i class="fas fa-redo"></i> إعادة ضبط
                    </button>
                </div>

                <!-- Active Timer Panel (shown when running) -->
                <div class="pomo-active" id="pomo-active" style="display:none;">
                    <div class="pomo-clock-wrap">
                        <div class="pomo-clock-face">
                            <svg class="pomo-clock-svg" viewBox="0 0 200 200" id="pomo-svg">
                                <defs>
                                    <linearGradient id="clockGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                                        <stop offset="0%"   stop-color="#0f766e"/>
                                        <stop offset="100%" stop-color="#0891b2"/>
                                    </linearGradient>
                                </defs>
                                <circle class="clock-bg-circle"       cx="100" cy="100" r="88"/>
                                <circle class="clock-progress-circle" cx="100" cy="100" r="88"
                                        id="pomo-progress" stroke-dasharray="553" stroke-dashoffset="0"/>
                            </svg>
                            <div class="clock-center-label">
                                <span class="clock-time-display" id="pomo-time-display">--:--</span>
                                <span class="clock-session-label" id="pomo-session-label"></span>
                            </div>
                        </div>

                        <div id="pomo-break-banner" class="pomo-break-banner" style="display:none;">
                            ☕ استراحة! <span id="pomo-break-time"></span>
                        </div>

                        <div class="pomo-controls">
                            <button class="pomo-btn primary" id="pomo-pause-btn">
                                <i class="fas fa-pause"></i> إيقاف
                            </button>
                            <button class="pomo-btn secondary" id="pomo-stop-btn">
                                <i class="fas fa-stop"></i> إنهاء
                            </button>
                        </div>
                    </div>

                    <div class="pomo-sessions-list" id="pomo-sessions-list"></div>
                </div>
            </div>
        </div>

    </div>`;

  // ============================================================
  // TODO LIST RENDERING
  // ============================================================
  function renderTodos() {
    const list = document.getElementById("todo-list");
    if (!list) return;

    const studiedAt = taskData.studiedAt ? new Date(taskData.studiedAt) : null;
    const daysAgo = studiedAt
      ? Math.floor((Date.now() - studiedAt.getTime()) / 86400000)
      : null;

    const items = [];

    // Colleague (admin only, shown first to all if checked)
    if (isAdmin || adminData.colleague) {
      items.push({
        id: "colleague",
        label: isAdmin ? "كلية " : "كلية",
        sub: isAdmin ? "" : "",
        icon: "🏛️",
        checked: adminData.colleague,
        locked: !isAdmin,
        isColleague: true,
      });
    }

    // Core tasks
    items.push({
      id: "studied",
      label: "تمت المذاكرة",
      labelEn: "Studied",
      sub: studiedAt
        ? `تمت المذاكرة في: ${studiedAt.toLocaleDateString("ar-EG")}`
        : "",
      icon: "📚",
      checked: taskData.studied,
    });

    items.push({
      id: "solved",
      label: "تم الحل",
      labelEn: "Solved",
      icon: "✏️",
      checked: taskData.solved,
    });

    items.push({
      id: "revision",
      label:
        taskData.studied && daysAgo !== null
          ? `مراجعة — تمت المذاكرة منذ ${daysAgo} ${daysAgo === 1 ? "يوم" : "أيام"}`
          : "مراجعة",
      labelEn:
        taskData.studied && daysAgo !== null
          ? `Revision — Studied ${daysAgo} day${daysAgo !== 1 ? "s" : ""} ago`
          : "Revision",
      sub: !taskData.studied ? "(مش لما تذاكر الاول 😢)" : "",
      icon: "🔄",
      checked: taskData.revision,
    });

    list.innerHTML = "";
    items.forEach((item) => {
      const el = document.createElement("div");
      el.className = `todo-item${item.locked ? " locked" : ""}${item.isColleague ? " colleague-item" : ""}`;
      el.dataset.id = item.id;

      el.innerHTML = `
                <div class="todo-checkbox ${item.checked ? "checked" : ""}" data-id="${item.id}">
                    <i class="fas fa-check"></i>
                </div>
                <div class="todo-item-content">
                    <span class="todo-item-label">${item.label}</span>
                    ${item.sub ? `<span class="todo-item-sub">${item.sub}</span>` : ""}
                </div>
                <span class="todo-item-icon">${item.icon}</span>
                ${item.isColleague && isAdmin ? `<span class="colleague-admin-badge">Admin</span>` : ""}
            `;

      if (!item.locked) {
        el.addEventListener("click", () => toggleTodo(item.id));
      }

      list.appendChild(el);
    });
  }

  async function toggleTodo(id) {
    if (id === "colleague") {
      // Admin toggle
      adminData.colleague = !adminData.colleague;
      try {
        await setDoc(
          adminRef,
          { colleague: adminData.colleague },
          { merge: true },
        );
        showToast(
          adminData.colleague
            ? "تم تفعيل مهمة كلية للطلاب"
            : "تم إلغاء مهمة كلية",
          "success",
        );
      } catch (e) {
        showToast("خطأ في الحفظ", "error");
      }
    } else {
      taskData[id] = !taskData[id];
      if (id === "studied") {
        taskData.studiedAt = taskData.studied ? new Date().toISOString() : null;
      }
      try {
        await setDoc(taskRef, taskData, { merge: true });
      } catch (e) {
        showToast("خطأ في الحفظ", "error");
      }
    }
    renderTodos();
  }

  renderTodos();

  // ============================================================
  // TAG SECTION
  // ============================================================
  function renderTag() {
    const preview = document.getElementById("tag-preview");
    if (!preview) return;
    const tag = taskData.tag || "";
    if (!tag) {
      preview.innerHTML = "";
      return;
    }

    const cls = getTagClass(tag);
    preview.innerHTML = `
            <span class="tag-chip ${cls}">${tag}
                <i class="fas fa-times" id="tag-remove" style="cursor:pointer;opacity:0.6;"></i>
            </span>`;

    document.getElementById("tag-remove")?.addEventListener("click", () => {
      taskData.tag = "";
      document.getElementById("tag-input").value = "";
      saveTag("");
    });

    // Update hero
    if (tagHeroEl) {
      tagHeroEl.style.display = tag ? "inline-block" : "none";
      tagHeroEl.innerText = tag;
    }
  }

  async function saveTag(tag) {
    taskData.tag = tag;
    try {
      await setDoc(taskRef, { tag }, { merge: true });
      renderTag();
      showToast("تم حفظ الوسم", "success");
    } catch (e) {
      showToast("خطأ في الحفظ", "error");
    }
  }

  document.getElementById("tag-save-btn")?.addEventListener("click", () => {
    const val = document.getElementById("tag-input")?.value.trim();
    if (val) saveTag(val);
  });

  document.getElementById("tag-input")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const val = e.target.value.trim();
      if (val) saveTag(val);
    }
  });

  renderTag();

  // ============================================================
  // POMODORO
  // ============================================================
  let pomoTimer = null;
  let pomoSecondsLeft = 0;
  let pomoBreakSecondsLeft = 0;
  let isOnBreak = false;
  const CIRCUMFERENCE = 2 * Math.PI * 88; // r=88

  function loadPomoState(key) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return {
      config: { count: 4, duration: 25, breakDur: 5, names: [] },
      active: false,
      currentSession: 0,
      secondsLeft: 0,
      breakSecondsLeft: 0,
      isOnBreak: false,
      startedAt: null,
      doneSessions: [],
    };
  }

  function savePomoState() {
    pomoState.secondsLeft = pomoSecondsLeft;
    pomoState.breakSecondsLeft = pomoBreakSecondsLeft;
    pomoState.isOnBreak = isOnBreak;
    localStorage.setItem(pomoKey, JSON.stringify(pomoState));
  }

  function renderSessionNames() {
    const section = document.getElementById("session-names-section");
    if (!section) return;
    const count = parseInt(document.getElementById("pomo-count")?.value) || 4;
    section.innerHTML = "";
    for (let i = 0; i < count; i++) {
      const name = pomoState.config.names[i] || "";
      const row = document.createElement("div");
      row.className = "session-name-input";
      row.innerHTML = `
                <span>${i + 1}.</span>
                <input type="text" placeholder="اسم الجلسة ${i + 1}" value="${name}" data-idx="${i}">
            `;
      section.appendChild(row);
    }
    section.querySelectorAll("input").forEach((inp) => {
      inp.addEventListener("input", () => {
        const idx = parseInt(inp.dataset.idx);
        if (!pomoState.config.names) pomoState.config.names = [];
        pomoState.config.names[idx] = inp.value;
        savePomoState();
      });
    });
  }

  // Sync count input to names
  document
    .getElementById("pomo-count")
    ?.addEventListener("input", renderSessionNames);
  renderSessionNames();

  function formatTime(sec) {
    const m = Math.floor(sec / 60)
      .toString()
      .padStart(2, "0");
    const s = (sec % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  }

  function updateClock(secondsLeft, totalSeconds) {
    const progress = document.getElementById("pomo-progress");
    if (!progress) return;
    const fraction = totalSeconds > 0 ? secondsLeft / totalSeconds : 0;
    const offset = CIRCUMFERENCE * (1 - fraction);
    progress.style.strokeDasharray = CIRCUMFERENCE;
    progress.style.strokeDashoffset = offset;
    document.getElementById("pomo-time-display").innerText =
      formatTime(secondsLeft);
  }

  function renderSessionsList() {
    const list = document.getElementById("pomo-sessions-list");
    if (!list) return;
    list.innerHTML = "";
    const names = pomoState.config.names || [];
    const done = pomoState.doneSessions || [];
    const cur = pomoState.currentSession;

    for (let i = 0; i < pomoState.config.count; i++) {
      const div = document.createElement("div");
      const isDone = done.includes(i);
      const isActive = i === cur && !done.includes(i);
      div.className = `pomo-session-item ${isActive ? "active-session" : ""} ${isDone ? "done-session" : ""}`;
      div.innerHTML = `
                <div class="pomo-session-name">${names[i] || `جلسة ${i + 1}`}</div>
                <div class="pomo-session-meta">${pomoState.config.duration} دقيقة${isDone ? " ✅" : isActive ? " 🎯" : ""}</div>`;
      list.appendChild(div);
    }
  }

  function startTimer() {
    if (pomoTimer) clearInterval(pomoTimer);

    const totalSec = isOnBreak
      ? pomoState.config.breakDur * 60
      : pomoState.config.duration * 60;

    pomoTimer = setInterval(() => {
      if (isOnBreak) {
        pomoBreakSecondsLeft--;
        updateClock(pomoBreakSecondsLeft, pomoState.config.breakDur * 60);
        document.getElementById("pomo-break-time").innerText =
          formatTime(pomoBreakSecondsLeft);
        if (pomoBreakSecondsLeft <= 0) {
          isOnBreak = false;
          document.getElementById("pomo-break-banner").style.display = "none";
          pomoSecondsLeft = pomoState.config.duration * 60;
          updateClock(pomoSecondsLeft, pomoState.config.duration * 60);
        }
      } else {
        pomoSecondsLeft--;
        updateClock(pomoSecondsLeft, pomoState.config.duration * 60);
        if (pomoSecondsLeft <= 0) {
          // Session done
          if (!pomoState.doneSessions) pomoState.doneSessions = [];
          pomoState.doneSessions.push(pomoState.currentSession);
          pomoState.currentSession++;

          if (pomoState.currentSession >= pomoState.config.count) {
            // All done
            clearInterval(pomoTimer);
            showToast("🎉 أحسنت! انتهت جميع الجلسات", "success");
            pomoState.active = false;
            savePomoState();
            showSetup();
            return;
          }

          // Start break
          if (pomoState.config.breakDur > 0) {
            isOnBreak = true;
            pomoBreakSecondsLeft = pomoState.config.breakDur * 60;
            document.getElementById("pomo-break-banner").style.display =
              "block";
            document.getElementById("pomo-session-label").innerText = "استراحة";
            showToast("☕ وقت الاستراحة!", "info");
          } else {
            pomoSecondsLeft = pomoState.config.duration * 60;
          }

          renderSessionsList();
          updateActiveSessionLabel();
        }
      }
      savePomoState();
    }, 1000);

    pomoState.active = true;
    pomoState.startedAt = Date.now();
    document.getElementById("pomo-pause-btn").innerHTML =
      '<i class="fas fa-pause"></i> إيقاف';
  }

  function updateActiveSessionLabel() {
    const names = pomoState.config.names || [];
    const cur = pomoState.currentSession;
    const label = names[cur] || `جلسة ${cur + 1}`;
    const labelEl = document.getElementById("pomo-session-label");
    if (labelEl) labelEl.innerText = isOnBreak ? "استراحة ☕" : label;
  }

  function showSetup() {
    document.getElementById("pomo-setup").style.display = "";
    document.getElementById("pomo-active").style.display = "none";
  }

  function showActive() {
    document.getElementById("pomo-setup").style.display = "none";
    document.getElementById("pomo-active").style.display = "flex";
  }

  // Start/Resume
  document.getElementById("pomo-start-btn")?.addEventListener("click", () => {
    const count = parseInt(document.getElementById("pomo-count")?.value) || 4;
    const duration =
      parseInt(document.getElementById("pomo-duration")?.value) || 25;
    const breakDur =
      parseInt(document.getElementById("pomo-break")?.value) || 5;
    const names = Array.from(
      document.querySelectorAll(".session-name-input input"),
    ).map((inp) => inp.value.trim());

    pomoState.config = { count, duration, breakDur, names };

    if (!pomoState.active) {
      // Fresh start
      pomoState.currentSession = 0;
      pomoState.doneSessions = [];
      pomoSecondsLeft = duration * 60;
      isOnBreak = false;
    } else {
      // Resume
      pomoSecondsLeft = pomoState.secondsLeft;
      isOnBreak = pomoState.isOnBreak;
      pomoBreakSecondsLeft = pomoState.breakSecondsLeft;
    }

    showActive();
    updateClock(pomoSecondsLeft, duration * 60);
    renderSessionsList();
    updateActiveSessionLabel();
    startTimer();
    savePomoState();
  });

  // Pause/Resume button
  document.getElementById("pomo-pause-btn")?.addEventListener("click", () => {
    if (pomoTimer) {
      clearInterval(pomoTimer);
      pomoTimer = null;
      document.getElementById("pomo-pause-btn").innerHTML =
        '<i class="fas fa-play"></i> استئناف';
      savePomoState();
    } else {
      startTimer();
      document.getElementById("pomo-pause-btn").innerHTML =
        '<i class="fas fa-pause"></i> إيقاف';
    }
  });

  // Stop / show setup
  document.getElementById("pomo-stop-btn")?.addEventListener("click", () => {
    clearInterval(pomoTimer);
    pomoTimer = null;
    savePomoState();
    showSetup();
    renderSessionNames();
  });

  // Reset
  document.getElementById("pomo-reset-btn")?.addEventListener("click", () => {
    clearInterval(pomoTimer);
    pomoTimer = null;
    localStorage.removeItem(pomoKey);
    pomoState = loadPomoState(pomoKey);
    showSetup();
    renderSessionNames();
    showToast("تم إعادة الضبط", "info");
  });

  // Restore active state if was running
  if (pomoState.active) {
    // Compute elapsed time
    const elapsed = pomoState.startedAt
      ? Math.floor((Date.now() - pomoState.startedAt) / 1000)
      : 0;
    pomoSecondsLeft = Math.max(0, pomoState.secondsLeft - elapsed);
    isOnBreak = pomoState.isOnBreak;
    pomoBreakSecondsLeft = pomoState.breakSecondsLeft;
    showActive();
    updateClock(pomoSecondsLeft, pomoState.config.duration * 60);
    renderSessionsList();
    updateActiveSessionLabel();
    startTimer();
  }

  // Cleanup: stop timer when tab changes
  return function cleanup() {
    if (pomoTimer) {
      clearInterval(pomoTimer);
      pomoTimer = null;
      savePomoState();
    }
  };
}

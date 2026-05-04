/* js/gd-details.js - Unified GD Details Page */
import { auth, db } from "./firebase-init.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import {
  doc,
  getDoc,
  setDoc,
  collection,
  getDocs,
  addDoc,
  deleteDoc,
  updateDoc,
  serverTimestamp,
  query,
  orderBy,
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

// ============================================================
// GLOBAL HELPERS & LANG
// ============================================================
let currentLang = localStorage.getItem("medlogic_lang") || "ar";
let translations = {};
const htmlRoot = document.getElementById("html-root");

function getLang() {
  return currentLang;
}

function t(ar, en) {
  return currentLang === "ar" ? ar : en;
}

async function loadTranslations(lang) {
  try {
    const response = await fetch(`locales/${lang}.json`);
    translations = await response.json();
    applyLanguage(lang);
  } catch (error) {
    console.error("Error loading translations:", error);
  }
}

function applyLanguage(lang) {
  htmlRoot.setAttribute("dir", lang === "ar" ? "rtl" : "ltr");
  htmlRoot.setAttribute("lang", lang);

  const langText = document.getElementById("lang-text");
  if (langText && translations.langToggle) {
    langText.innerText = translations.langToggle;
  }

  document.querySelectorAll("[data-i18n]").forEach((element) => {
    const key = element.getAttribute("data-i18n");
    if (translations[key]) {
      if (element.tagName === "TITLE") {
        document.title = translations[key];
      } else if (
        element.childNodes.length > 0 &&
        element.childNodes[0].nodeType === 3
      ) {
        element.innerText = translations[key];
      } else {
        element.innerHTML = translations[key];
      }
    }
  });
  localStorage.setItem("medlogic_lang", lang);
}

document.getElementById("lang-toggle-btn")?.addEventListener("click", () => {
  currentLang = currentLang === "ar" ? "en" : "ar";
  loadTranslations(currentLang);
  // Re-render current tab to update dynamically injected texts
  const activeTab = document.querySelector(".tab-btn.active");
  if (activeTab) activeTab.click();
});

loadTranslations(currentLang);

function showToast(message, type = "success") {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const toast = document.createElement("div");
  toast.className = `custom-toast ${type}`;
  const icon =
    type === "success"
      ? '<i class="fas fa-check-circle" style="color:#10b981;font-size:1.2rem;"></i>'
      : '<i class="fas fa-exclamation-circle" style="color:#ef4444;font-size:1.2rem;"></i>';
  toast.innerHTML = `${icon} <span>${message}</span>`;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.animation =
      "toastSlideUp 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275) reverse forwards";
    setTimeout(() => toast.remove(), 400);
  }, 3000);
}
window.showToast = showToast; // Expose globally just in case

// ============================================================
// APP INIT & ROUTING
// ============================================================
document.addEventListener("DOMContentLoaded", () => {
  const params = new URLSearchParams(window.location.search);
  const moduleId = params.get("module");
  const gdId = params.get("gdId");

  if (!moduleId || !gdId) {
    window.location.href = "index.html";
    return;
  }

  const SUPER_ADMINS = [
    "ibrahimmohamed0204@gmail.com",
    "om446334@gmail.com",
  ];
  let userRole = "student";
  let currentUser = null;

  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      window.location.href = "login.html";
      return;
    }
    currentUser = user;
    const userEmail = (user.email || "").toLowerCase();

    try {
      const userDoc = await getDoc(doc(db, "users", user.uid));
      if (userDoc.exists() && userDoc.data().role === "admin") {
        userRole = "admin";
      }
    } catch (e) {}

    if (SUPER_ADMINS.some((admin) => admin.toLowerCase() === userEmail)) {
      userRole = "superadmin";
    }

    initGDDetails(moduleId, gdId, userRole, currentUser);
  });
});

async function initGDDetails(moduleId, gdId, userRole, currentUser) {
  const colName = `${moduleId}_gds`;

  // Fetch GD Meta
  try {
    const gdDoc = await getDoc(doc(db, colName, gdId));
    if (gdDoc.exists()) {
      const data = gdDoc.data();
      document.getElementById("lecture-hero-title").innerText =
        data.title || "Untitled GD";
      document.getElementById("hero-chapter").innerText =
        data.chapter || "General";
      document.getElementById("hero-exam").innerText = data.exam || "Both";
      document.getElementById("hero-week").innerText = data.week
        ? `Week ${data.week}`
        : "-";
    } else {
      document.getElementById("lecture-hero-title").innerText = "GD Not Found";
    }
  } catch (e) {
    console.error("Error fetching GD", e);
  }

  // Back Button
  document.getElementById("back-btn").addEventListener("click", () => {
    const backMap = {
      surgery: "surgery-gds.html",
      internal: "internal-gds.html",
      forensic: "forensic-gds.html",
    };
    window.location.href = backMap[moduleId] || "index.html";
  });

  // Tab Setup
  const tabContentEl = document.getElementById("tab-content");
  const loaderEl = document.getElementById("tab-content-loader");
  const tabs = document.querySelectorAll(".tab-btn");

  let activeCleanup = null;

  async function loadTab(tabKey) {
    if (activeCleanup && typeof activeCleanup === "function") {
      activeCleanup();
      activeCleanup = null;
    }

    tabs.forEach((t) => t.classList.remove("active"));
    const activeBtn = document.querySelector(`.tab-btn[data-tab="${tabKey}"]`);
    if (activeBtn) activeBtn.classList.add("active");

    tabContentEl.innerHTML = "";
    loaderEl.style.display = "flex";

    const props = {
      gdId,
      moduleId,
      userRole,
      user: currentUser,
      db,
    };

    try {
      if (tabKey === "tasks") {
        activeCleanup = await initTasksTab(tabContentEl, props);
      } else if (tabKey === "content") {
        activeCleanup = await initContentTab(tabContentEl, props);
      } else if (tabKey === "notes") {
        activeCleanup = await initNotesTab(tabContentEl, props);
      }
    } catch (e) {
      console.error(e);
      tabContentEl.innerHTML = `<div style="padding:2rem;text-align:center;color:red;">Error loading tab</div>`;
    } finally {
      loaderEl.style.display = "none";
      localStorage.setItem(`gd_last_tab_${gdId}`, tabKey);
    }
  }

  tabs.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.classList.contains("active")) return;
      loadTab(btn.dataset.tab);
    });
  });

  // Init last tab or tasks
  const lastTab = localStorage.getItem(`gd_last_tab_${gdId}`) || "tasks";
  loadTab(lastTab);
}

// ============================================================
// TASKS TAB LOGIC
// ============================================================
async function initTasksTab(container, { gdId, moduleId, userRole, user, db }) {
  const isAdmin = userRole === "admin" || userRole === "superadmin";
  const uid = user.uid;

  const taskRef = doc(db, `users/${uid}/gd_tasks`, gdId);
  const adminRef = doc(db, "gd_admin_flags", gdId);
  const tagHeroEl = document.getElementById("lecture-hero-tag");

  let taskData = { studied: false, studiedAt: null, solved: false, revision: false, tag: "" };
  let adminData = { colleague: false };

  try {
    const snap = await getDoc(taskRef);
    if (snap.exists()) taskData = { ...taskData, ...snap.data() };
  } catch (e) {}

  try {
    const snap = await getDoc(adminRef);
    if (snap.exists()) adminData = { ...adminData, ...snap.data() };
  } catch (e) {}

  const pomoKey = `pomodoro_gd_${gdId}`;
  let pomoState = loadPomoState(pomoKey);

  container.innerHTML = `
    <div class="tasks-container">
        <!-- ===== TO-DO LIST ===== -->
        <div class="tasks-section-card">
            <div class="tasks-section-header">
                <i class="fas fa-tasks"></i>
                <h3 id="todo-heading">${userRole !== "student" ? "المهام (Tasks)" : "المهام"}</h3>
            </div>
            <div class="todo-list" id="todo-list"></div>
        </div>

        <!-- ===== TAG SECTION ===== -->
        <div class="tasks-section-card">
            <div class="tasks-section-header">
                <i class="fas fa-tag"></i>
                <h3>الوسم الخاص (Tag)</h3>
            </div>
            <div class="tag-input-row">
                <input type="text" class="tag-input" id="tag-input" placeholder="#hard, #easy, #important ..." value="${taskData.tag || ""}">
                <button class="tag-save-btn" id="tag-save-btn"><i class="fas fa-save"></i></button>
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
                <div class="pomo-setup" id="pomo-setup">
                    <h4>إعداد الجلسة</h4>
                    <div>
                        <label>عدد الجلسات (Sessions)</label>
                        <input type="number" id="pomo-count" min="1" max="20" value="${pomoState.config.count}">
                    </div>
                    <div>
                        <label>مدة الجلسة (min)</label>
                        <input type="number" id="pomo-duration" min="1" max="120" value="${pomoState.config.duration}">
                    </div>
                    <div>
                        <label>مدة الاستراحة (min)</label>
                        <input type="number" id="pomo-break" min="0" max="60" value="${pomoState.config.breakDur}">
                    </div>
                    <div>
                        <label>أسماء الجلسات</label>
                        <div class="session-names-section" id="session-names-section"></div>
                    </div>
                    <button class="pomo-btn primary" id="pomo-start-btn"><i class="fas fa-play"></i> ابدأ</button>
                    <button class="pomo-btn secondary" id="pomo-reset-btn"><i class="fas fa-redo"></i> إعادة ضبط</button>
                </div>
                <div class="pomo-active" id="pomo-active" style="display:none;">
                    <div class="pomo-clock-wrap">
                        <div class="pomo-clock-face">
                            <svg class="pomo-clock-svg" viewBox="0 0 200 200">
                                <circle class="clock-bg-circle" cx="100" cy="100" r="88"/>
                                <circle class="clock-progress-circle" cx="100" cy="100" r="88" id="pomo-progress" stroke-dasharray="553" stroke-dashoffset="0"/>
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
                            <button class="pomo-btn primary" id="pomo-pause-btn"><i class="fas fa-pause"></i> إيقاف</button>
                            <button class="pomo-btn secondary" id="pomo-stop-btn"><i class="fas fa-stop"></i> إنهاء</button>
                        </div>
                    </div>
                    <div class="pomo-sessions-list" id="pomo-sessions-list"></div>
                </div>
            </div>
        </div>
    </div>`;

  // Render Todos
  function renderTodos() {
    const list = document.getElementById("todo-list");
    if (!list) return;

    const studiedAt = taskData.studiedAt ? new Date(taskData.studiedAt) : null;
    const daysAgo = studiedAt ? Math.floor((Date.now() - studiedAt.getTime()) / 86400000) : null;
    const items = [];

    if (isAdmin || adminData.colleague) {
      items.push({
        id: "colleague",
        label: isAdmin ? "كلية " : "كلية",
        icon: "🏛️",
        checked: adminData.colleague,
        locked: !isAdmin,
        isColleague: true,
      });
    }

    items.push({
      id: "studied",
      label: "تمت المذاكرة",
      sub: studiedAt ? `تمت المذاكرة في: ${studiedAt.toLocaleDateString("ar-EG")}` : "",
      icon: "📚",
      checked: taskData.studied,
    });

    items.push({
      id: "solved",
      label: "تم الحل",
      icon: "✏️",
      checked: taskData.solved,
    });

    items.push({
      id: "revision",
      label: taskData.studied && daysAgo !== null ? `مراجعة — تمت المذاكرة منذ ${daysAgo} يوم` : "مراجعة",
      sub: !taskData.studied ? "(مش لما تذاكر الاول 😢)" : "",
      icon: "🔄",
      checked: taskData.revision,
    });

    list.innerHTML = "";
    items.forEach((item) => {
      const el = document.createElement("div");
      el.className = `todo-item${item.locked ? " locked" : ""}${item.isColleague ? " colleague-item" : ""}`;
      el.innerHTML = `
        <div class="todo-checkbox ${item.checked ? "checked" : ""}">
            <i class="fas fa-check"></i>
        </div>
        <div class="todo-item-content">
            <span class="todo-item-label">${item.label}</span>
            ${item.sub ? `<span class="todo-item-sub">${item.sub}</span>` : ""}
        </div>
        <span class="todo-item-icon">${item.icon}</span>
        ${item.isColleague && isAdmin ? `<span class="colleague-admin-badge">Admin</span>` : ""}
      `;
      if (!item.locked) el.addEventListener("click", () => toggleTodo(item.id));
      list.appendChild(el);
    });
  }

  async function toggleTodo(id) {
    if (id === "colleague") {
      adminData.colleague = !adminData.colleague;
      try {
        await setDoc(adminRef, { colleague: adminData.colleague }, { merge: true });
        showToast(adminData.colleague ? "تم تفعيل مهمة كلية" : "تم إلغاء مهمة كلية", "success");
      } catch (e) { showToast("خطأ في الحفظ", "error"); }
    } else {
      taskData[id] = !taskData[id];
      if (id === "studied") taskData.studiedAt = taskData.studied ? new Date().toISOString() : null;
      try {
        await setDoc(taskRef, taskData, { merge: true });
      } catch (e) { showToast("خطأ في الحفظ", "error"); }
    }
    renderTodos();
  }
  renderTodos();

  // Tag Section
  function getTagClass(tag) {
    const lower = tag.toLowerCase();
    if (lower.includes("hard")) return "hard";
    if (lower.includes("easy")) return "easy";
    if (lower.includes("important")) return "important";
    return "default";
  }

  function renderTag() {
    const preview = document.getElementById("tag-preview");
    if (!preview) return;
    const tag = taskData.tag || "";
    if (!tag) { preview.innerHTML = ""; }
    else {
      preview.innerHTML = `<span class="tag-chip ${getTagClass(tag)}">${tag} <i class="fas fa-times" id="tag-remove" style="cursor:pointer;opacity:0.6;"></i></span>`;
      document.getElementById("tag-remove")?.addEventListener("click", () => {
        document.getElementById("tag-input").value = "";
        saveTag("");
      });
    }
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
    } catch (e) { showToast("خطأ في الحفظ", "error"); }
  }

  document.getElementById("tag-save-btn")?.addEventListener("click", () => saveTag(document.getElementById("tag-input").value.trim()));
  renderTag();

  // Pomodoro
  function loadPomoState(key) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return { config: { count: 4, duration: 25, breakDur: 5, names: [] }, active: false, currentSession: 0, secondsLeft: 0, breakSecondsLeft: 0, isOnBreak: false, startedAt: null, doneSessions: [] };
  }
  function savePomoState() {
    pomoState.secondsLeft = pomoSecondsLeft;
    pomoState.breakSecondsLeft = pomoBreakSecondsLeft;
    pomoState.isOnBreak = isOnBreak;
    localStorage.setItem(pomoKey, JSON.stringify(pomoState));
  }

  let pomoTimer = null, pomoSecondsLeft = 0, pomoBreakSecondsLeft = 0, isOnBreak = false;
  const CIRC = 2 * Math.PI * 88;

  function renderSessionNames() {
    const section = document.getElementById("session-names-section");
    if (!section) return;
    const count = parseInt(document.getElementById("pomo-count")?.value) || 4;
    section.innerHTML = "";
    for (let i = 0; i < count; i++) {
      const name = pomoState.config.names[i] || "";
      const row = document.createElement("div");
      row.className = "session-name-input";
      row.innerHTML = `<span>${i + 1}.</span> <input type="text" placeholder="اسم الجلسة ${i + 1}" value="${name}" data-idx="${i}">`;
      section.appendChild(row);
    }
    section.querySelectorAll("input").forEach(inp => {
      inp.addEventListener("input", () => {
        pomoState.config.names[parseInt(inp.dataset.idx)] = inp.value;
        savePomoState();
      });
    });
  }
  document.getElementById("pomo-count")?.addEventListener("input", renderSessionNames);
  renderSessionNames();

  function formatTime(sec) {
    return `${Math.floor(sec / 60).toString().padStart(2, "0")}:${(sec % 60).toString().padStart(2, "0")}`;
  }
  function updateClock(secLeft, total) {
    const prog = document.getElementById("pomo-progress");
    if (prog) {
      prog.style.strokeDasharray = CIRC;
      prog.style.strokeDashoffset = CIRC * (1 - (total > 0 ? secLeft / total : 0));
    }
    const d = document.getElementById("pomo-time-display");
    if (d) d.innerText = formatTime(secLeft);
  }

  function renderSessionsList() {
    const list = document.getElementById("pomo-sessions-list");
    if (!list) return;
    list.innerHTML = "";
    const names = pomoState.config.names || [];
    for (let i = 0; i < pomoState.config.count; i++) {
      const isDone = pomoState.doneSessions.includes(i);
      const isActive = i === pomoState.currentSession && !isDone;
      list.innerHTML += `<div class="pomo-session-item ${isActive ? "active-session" : ""} ${isDone ? "done-session" : ""}">
          <div class="pomo-session-name">${names[i] || `جلسة ${i + 1}`}</div>
          <div class="pomo-session-meta">${pomoState.config.duration} دقيقة${isDone ? " ✅" : isActive ? " 🎯" : ""}</div>
      </div>`;
    }
  }

  function startTimer() {
    if (pomoTimer) clearInterval(pomoTimer);
    pomoTimer = setInterval(() => {
      if (isOnBreak) {
        pomoBreakSecondsLeft--;
        updateClock(pomoBreakSecondsLeft, pomoState.config.breakDur * 60);
        document.getElementById("pomo-break-time").innerText = formatTime(pomoBreakSecondsLeft);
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
          pomoState.doneSessions.push(pomoState.currentSession);
          pomoState.currentSession++;
          if (pomoState.currentSession >= pomoState.config.count) {
            clearInterval(pomoTimer);
            showToast("🎉 أحسنت! انتهت جميع الجلسات", "success");
            pomoState.active = false;
            savePomoState();
            showSetup();
            return;
          }
          if (pomoState.config.breakDur > 0) {
            isOnBreak = true;
            pomoBreakSecondsLeft = pomoState.config.breakDur * 60;
            document.getElementById("pomo-break-banner").style.display = "block";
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
    document.getElementById("pomo-pause-btn").innerHTML = '<i class="fas fa-pause"></i> إيقاف';
  }

  function updateActiveSessionLabel() {
    const el = document.getElementById("pomo-session-label");
    if (el) el.innerText = isOnBreak ? "استراحة ☕" : (pomoState.config.names[pomoState.currentSession] || `جلسة ${pomoState.currentSession + 1}`);
  }

  function showSetup() {
    document.getElementById("pomo-setup").style.display = "";
    document.getElementById("pomo-active").style.display = "none";
  }
  function showActive() {
    document.getElementById("pomo-setup").style.display = "none";
    document.getElementById("pomo-active").style.display = "flex";
  }

  document.getElementById("pomo-start-btn")?.addEventListener("click", () => {
    const count = parseInt(document.getElementById("pomo-count")?.value) || 4;
    const duration = parseInt(document.getElementById("pomo-duration")?.value) || 25;
    const breakDur = parseInt(document.getElementById("pomo-break")?.value) || 5;
    const names = Array.from(document.querySelectorAll(".session-name-input input")).map(i => i.value.trim());
    pomoState.config = { count, duration, breakDur, names };
    if (!pomoState.active) {
      pomoState.currentSession = 0; pomoState.doneSessions = [];
      pomoSecondsLeft = duration * 60; isOnBreak = false;
    } else {
      pomoSecondsLeft = pomoState.secondsLeft; isOnBreak = pomoState.isOnBreak; pomoBreakSecondsLeft = pomoState.breakSecondsLeft;
    }
    showActive(); updateClock(pomoSecondsLeft, duration * 60);
    renderSessionsList(); updateActiveSessionLabel(); startTimer(); savePomoState();
  });

  document.getElementById("pomo-pause-btn")?.addEventListener("click", () => {
    if (pomoTimer) {
      clearInterval(pomoTimer); pomoTimer = null;
      document.getElementById("pomo-pause-btn").innerHTML = '<i class="fas fa-play"></i> استئناف';
      savePomoState();
    } else {
      startTimer();
    }
  });

  document.getElementById("pomo-stop-btn")?.addEventListener("click", () => {
    clearInterval(pomoTimer); pomoTimer = null; savePomoState(); showSetup(); renderSessionNames();
  });

  document.getElementById("pomo-reset-btn")?.addEventListener("click", () => {
    clearInterval(pomoTimer); pomoTimer = null;
    localStorage.removeItem(pomoKey);
    pomoState = { config: { count: 4, duration: 25, breakDur: 5, names: [] }, active: false, currentSession: 0, secondsLeft: 0, breakSecondsLeft: 0, isOnBreak: false, startedAt: null, doneSessions: [] };
    showSetup(); renderSessionNames(); showToast("تم إعادة الضبط", "info");
  });

  if (pomoState.active) {
    const elapsed = pomoState.startedAt ? Math.floor((Date.now() - pomoState.startedAt) / 1000) : 0;
    pomoSecondsLeft = Math.max(0, pomoState.secondsLeft - elapsed);
    isOnBreak = pomoState.isOnBreak;
    pomoBreakSecondsLeft = pomoState.breakSecondsLeft;
    showActive(); updateClock(pomoSecondsLeft, pomoState.config.duration * 60);
    renderSessionsList(); updateActiveSessionLabel(); startTimer();
  }

  return function cleanup() {
    if (pomoTimer) { clearInterval(pomoTimer); pomoTimer = null; savePomoState(); }
  };
}

// ============================================================
// CONTENT TAB LOGIC (Handouts & Records Only)
// ============================================================
const CONTENT_SECTIONS = [
  {
    key: "handouts",
    icon: "fas fa-file-pdf",
    color: "#f59e0b",
    bgLight: "linear-gradient(135deg,#fef3c7,#fde68a)",
    bgDark: "linear-gradient(135deg,#78350f,#92400e)",
    labelAr: "هاند",
    labelEn: "Handouts",
    type: "link",
  },
  {
    key: "records",
    icon: "fas fa-microphone",
    color: "#7c3aed",
    bgLight: "linear-gradient(135deg,#f3e8ff,#e9d5ff)",
    bgDark: "linear-gradient(135deg,#4c1d95,#6d28d9)",
    labelAr: "ريكوردات",
    labelEn: "Records",
    type: "audio",
  }
];

function normalizeHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  let u = rawUrl.trim();
  if (!u) return null;
  if (u.startsWith("http://")) u = "https://" + u.slice(7);
  return u;
}
function extractGoogleDriveFileId(url) {
  if (!url || typeof url !== "string") return null;
  const u = url.trim();
  const fileD = u.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileD) return fileD[1];
  const ucId = u.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (ucId && /drive\.google\.com|docs\.google\.com/i.test(u)) return ucId[1];
  return null;
}
function fixDropboxDirectLink(u) {
  if (!u || !/dropbox\.com/i.test(u)) return u;
  if (/[?&]dl=0(?:&|$)/.test(u)) return u.replace(/([?&])dl=0(?=&|$)/, "$1dl=1");
  if (!/[?&]dl=/.test(u)) return u + (u.includes("?") ? "&" : "?") + "dl=1";
  return u;
}
function escapeHtmlAttr(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

async function initContentTab(container, { gdId, moduleId, userRole, db }) {
  const isAdmin = userRole === "admin" || userRole === "superadmin";
  const colBase = `${moduleId}_gds/${gdId}`;
  const data = {};

  await Promise.all(CONTENT_SECTIONS.map(async (sec) => {
    try {
      const q = query(collection(db, `${colBase}/content_${sec.key}`), orderBy("addedAt", "desc"));
      const snap = await getDocs(q);
      data[sec.key] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (e) {
      console.error(e);
      data[sec.key] = [];
    }
  }));

  container.innerHTML = `
    <div class="ct-wrapper" id="ct-wrapper">
        <nav class="ct-section-nav" id="ct-section-nav">
            ${CONTENT_SECTIONS.map((sec, i) => `
            <button class="ct-pill ${i === 0 ? "active" : ""}" data-section="${sec.key}" id="ct-pill-${sec.key}">
                <span class="ct-pill-icon" style="background:${sec.bgLight};color:${sec.color}"><i class="${sec.icon}"></i></span>
                <span class="ct-pill-label"><span class="ct-pill-ar">${sec.labelAr}</span><span class="ct-pill-en">${sec.labelEn}</span></span>
                <span class="ct-pill-count ${data[sec.key].length === 0 ? "empty" : ""}">${data[sec.key].length}</span>
            </button>`).join("")}
        </nav>
        <div class="ct-panes" id="ct-panes">
            ${CONTENT_SECTIONS.map((sec, i) => `
            <div class="ct-pane ${i === 0 ? "active" : ""}" id="ct-pane-${sec.key}" data-section="${sec.key}">
                ${isAdmin ? `
                <div class="ct-admin-bar">
                    <div class="ct-admin-bar-icon" style="background:${sec.bgLight};color:${sec.color}"><i class="${sec.icon}"></i></div>
                    <input id="ct-title-${sec.key}" class="ct-admin-input" placeholder="${sec.labelAr} — العنوان / Title" />
                    <input id="ct-url-${sec.key}" class="ct-admin-input ct-url-input" placeholder="${sec.key === 'records' ? 'DropBox Link' : 'URL'}" />
                    <button id="ct-add-btn-${sec.key}" class="ct-admin-add-btn" style="background:${sec.color}"><i class="fas fa-plus"></i> ${getLang() === 'ar' ? 'إضافة' : 'Add'}</button>
                </div>` : ""}
                <div class="ct-items-list" id="ct-items-${sec.key}">
                    ${renderContentItems(sec, data[sec.key], isAdmin, gdId)}
                </div>
            </div>`).join("")}
        </div>
    </div>`;

  container.querySelectorAll(".ct-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      container.querySelectorAll(".ct-pill").forEach(p => p.classList.remove("active"));
      container.querySelectorAll(".ct-pane").forEach(p => p.classList.remove("active"));
      pill.classList.add("active");
      container.querySelector(`#ct-pane-${pill.dataset.section}`)?.classList.add("active");
    });
  });

  if (isAdmin) {
    CONTENT_SECTIONS.forEach((sec) => {
      container.querySelector(`#ct-add-btn-${sec.key}`)?.addEventListener("click", async function() {
        const title = container.querySelector(`#ct-title-${sec.key}`).value.trim();
        const url = container.querySelector(`#ct-url-${sec.key}`).value.trim();
        if (!title || !url) { showToast("أدخل العنوان والرابط", "error"); return; }
        this.disabled = true;
        try {
          const payload = { title, url, addedAt: serverTimestamp() };
          const newDoc = await addDoc(collection(db, `${colBase}/content_${sec.key}`), payload);
          data[sec.key].unshift({ id: newDoc.id, ...payload });
          container.querySelector(`#ct-title-${sec.key}`).value = "";
          container.querySelector(`#ct-url-${sec.key}`).value = "";
          refreshContentList(container, sec, data, isAdmin, gdId, db, colBase);
          container.querySelector(`#ct-pill-${sec.key} .ct-pill-count`).textContent = data[sec.key].length;
          showToast("تمت الإضافة ✅", "success");
        } catch (e) { showToast("خطأ", "error"); }
        this.disabled = false;
      });
    });
  }

  CONTENT_SECTIONS.forEach(sec => bindContentActions(container, sec, data, colBase, isAdmin, gdId, db));
  return null;
}

function renderContentItems(sec, items, isAdmin, gdId) {
  if (!items || items.length === 0) return `<div class="ct-empty"><div class="ct-empty-icon" style="background:${sec.bgLight};color:${sec.color}"><i class="${sec.icon}"></i></div><p>لا يوجد ${sec.labelAr} بعد</p></div>`;
  if (sec.type === "audio") return items.map(i => renderAudioCard(i, sec, isAdmin, gdId)).join("");
  return items.map(i => renderLinkCard(i, sec, isAdmin)).join("");
}

function renderLinkCard(item, sec, isAdmin) {
  return `
    <div class="ct-item-card" id="ct-card-${item.id}">
        <div class="ct-item-left">
            <div class="ct-item-icon" style="background:${sec.bgLight};color:${sec.color}"> <i class="${sec.icon}"></i> </div>
            <div class="ct-item-info"><div class="ct-item-title">${item.title}</div><div class="ct-item-meta">${item.url}</div></div>
        </div>
        <div class="ct-item-actions">
            <a href="${item.url}" target="_blank" class="ct-open-btn" style="background:${sec.bgLight};color:${sec.color}"><i class="fas fa-external-link-alt"></i><span>فتح</span></a>
            ${isAdmin ? `<button class="ct-delete-btn" data-id="${item.id}" data-section="${sec.key}"><i class="fas fa-trash-alt"></i></button>` : ""}
        </div>
    </div>`;
}

function renderAudioCard(item, sec, isAdmin, gdId) {
  const raw = normalizeHttpUrl(item.url) || "";
  const driveId = extractGoogleDriveFileId(raw);
  const header = `
    <div class="ct-audio-header">
        <div class="ct-audio-icon"><i class="fas fa-microphone"></i></div>
        <div class="ct-audio-title-wrap">
            <div class="ct-audio-title">${item.title}</div>
            <div class="ct-audio-subtitle">${driveId ? 'ملف Google Drive' : 'ريكورد صوتي'}</div>
        </div>
        ${isAdmin ? `<button class="ct-delete-btn ct-delete-audio" data-id="${item.id}" data-section="${sec.key}"><i class="fas fa-trash-alt"></i></button>` : ""}
    </div>`;
  
  if (driveId) {
    return `
      <div class="ct-audio-card ct-audio-card--drive" id="ct-card-${item.id}">
          ${header}
          <div class="ct-drive-audio-body">
              <div class="ct-drive-audio-frame-wrap">
                  <iframe class="ct-drive-audio-frame" src="https://drive.google.com/file/d/${encodeURIComponent(driveId)}/preview" allow="autoplay"></iframe>
              </div>
          </div>
      </div>`;
  }
  return `
    <div class="ct-audio-card" id="ct-card-${item.id}">
        ${header}
        <div class="ct-player" id="ct-player-${item.id}">
            <audio id="ct-audio-${item.id}" preload="metadata" playsinline style="display:none;"></audio>
            <button class="ct-play-btn" id="ct-play-${item.id}"> <i class="fas fa-play"></i> </button>
            <div class="ct-progress-wrap">
                <div class="ct-time-display"> <span id="ct-cur-${item.id}">0:00</span> <span id="ct-dur-${item.id}">0:00</span> </div>
                <div class="ct-progress-bar-track">
                    <div class="ct-progress-bar-fill" id="ct-fill-${item.id}"></div>
                    <input type="range" class="ct-seek-range" id="ct-seek-${item.id}" step="0.1" value="0" min="0" max="100"/>
                </div>
            </div>
            <div class="ct-speed-group">
                ${[0.75, 1, 1.25, 1.5, 2].map(s => `<button class="ct-speed-btn ${s === 1 ? 'active' : ''}" data-speed="${s}" data-audio="${item.id}">${s}×</button>`).join('')}
            </div>
        </div>
    </div>`;
}

function refreshContentList(container, sec, data, isAdmin, gdId, db, colBase) {
  const listEl = container.querySelector(`#ct-items-${sec.key}`);
  if (listEl) {
    listEl.innerHTML = renderContentItems(sec, data[sec.key], isAdmin, gdId);
    bindContentActions(container, sec, data, colBase, isAdmin, gdId, db);
  }
}

function bindContentActions(container, sec, data, colBase, isAdmin, gdId, db) {
  if (isAdmin) {
    container.querySelectorAll(`.ct-delete-btn[data-section="${sec.key}"]`).forEach((btn) => {
      btn.onclick = async () => {
        if (!confirm("هل تريد الحذف؟")) return;
        try {
          await deleteDoc(doc(db, `${colBase}/content_${sec.key}`, btn.dataset.id));
          data[sec.key] = data[sec.key].filter((i) => i.id !== btn.dataset.id);
          refreshContentList(container, sec, data, isAdmin, gdId, db, colBase);
          container.querySelector(`#ct-pill-${sec.key} .ct-pill-count`).textContent = data[sec.key].length;
          showToast("تم الحذف", "success");
        } catch (e) { showToast("Error", "error"); }
      };
    });
  }

  if (sec.type === "audio") {
    data[sec.key].forEach(item => {
      const audio = container.querySelector(`#ct-audio-${item.id}`);
      const playBtn = container.querySelector(`#ct-play-${item.id}`);
      const seekEl = container.querySelector(`#ct-seek-${item.id}`);
      const fillEl = container.querySelector(`#ct-fill-${item.id}`);
      const curEl = container.querySelector(`#ct-cur-${item.id}`);
      const durEl = container.querySelector(`#ct-dur-${item.id}`);
      if (!audio || !playBtn) return;

      const raw = normalizeHttpUrl(item.url);
      if (!raw) { playBtn.disabled = true; return; }
      audio.src = fixDropboxDirectLink(raw);
      audio.load();

      const formatTime = (seconds) => {
        if (isNaN(seconds) || !isFinite(seconds)) return "0:00";
        return `${Math.floor(seconds / 60)}:${Math.floor(seconds % 60).toString().padStart(2, "0")}`;
      };

      audio.onloadedmetadata = () => { durEl.textContent = formatTime(audio.duration); if (seekEl) seekEl.max = audio.duration; };
      playBtn.onclick = async () => {
        if (audio.paused) { await audio.play(); playBtn.querySelector("i").className = "fas fa-pause"; playBtn.classList.add("playing"); }
        else { audio.pause(); playBtn.querySelector("i").className = "fas fa-play"; playBtn.classList.remove("playing"); }
      };
      audio.ontimeupdate = () => {
        if (fillEl) fillEl.style.width = `${(audio.currentTime / audio.duration) * 100 || 0}%`;
        if (seekEl) seekEl.value = audio.currentTime;
        if (curEl) curEl.textContent = formatTime(audio.currentTime);
      };
      if (seekEl) seekEl.oninput = () => audio.currentTime = parseFloat(seekEl.value);

      container.querySelectorAll(`.ct-speed-btn[data-audio="${item.id}"]`).forEach(btn => {
        btn.onclick = () => {
          audio.playbackRate = parseFloat(btn.dataset.speed);
          container.querySelectorAll(`.ct-speed-btn[data-audio="${item.id}"]`).forEach(b => b.classList.remove("active"));
          btn.classList.add("active");
        };
      });
    });
  }
}

// ============================================================
// NOTES TAB LOGIC
// ============================================================
async function initNotesTab(container, { gdId, moduleId, userRole, db }) {
  const isAdmin = userRole === "admin" || userRole === "superadmin";
  const colPath = `${moduleId}_gds/${gdId}/content_notes`;
  let notesData = [];
  let editingId = null;

  const loadNotes = async () => {
    try {
      const q = query(collection(db, colPath), orderBy("addedAt", "desc"));
      const snap = await getDocs(q);
      notesData = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      render();
    } catch (e) { console.error(e); }
  };

  const render = () => {
    container.innerHTML = `
      <div class="notes-container">
          ${isAdmin ? `
          <div class="notes-admin-zone" id="notes-admin-zone">
              <div class="notes-admin-header">
                  <i class="fas fa-pen-nib"></i>
                  <h3 id="editor-action-title">${editingId ? " Edit Note" : " New Note"}</h3>
              </div>
              <input type="text" id="note-title" class="notes-title-input" placeholder="Note Title" />
              <div class="notes-toolbar" id="toolbar-root">
                  <div class="notes-toolbar-group">
                      <button class="notes-btn" data-cmd="bold"><i class="fas fa-bold"></i></button>
                      <button class="notes-btn" data-cmd="italic"><i class="fas fa-italic"></i></button>
                      <button class="notes-btn" data-cmd="underline"><i class="fas fa-underline"></i></button>
                  </div>
                  <div class="notes-toolbar-group">
                      <button class="notes-btn" data-cmd="insertUnorderedList"><i class="fas fa-list-ul"></i></button>
                      <button class="notes-btn" data-cmd="justifyCenter"><i class="fas fa-align-center"></i></button>
                      <select class="notes-select" data-cmd="fontSize">
                          <option value="3">Normal</option><option value="5">Large</option><option value="6">Title</option>
                      </select>
                  </div>
                  <div class="notes-toolbar-group">
                      <button class="notes-btn" id="btn-text-color"><i class="fas fa-font"></i></button>
                      <div class="color-picker-dropdown" id="dropdown-text-color"></div>
                      <button class="notes-btn" id="btn-bg-color"><i class="fas fa-highlighter"></i></button>
                      <div class="color-picker-dropdown" id="dropdown-bg-color"></div>
                  </div>
                  <div class="notes-toolbar-actions">
                      <button class="notes-save-btn" id="notes-post-btn"><i class="fas fa-paper-plane"></i> <span>${editingId ? "تحديث" : "نشر"}</span></button>
                      ${editingId ? `<button type="button" class="notes-btn" id="cancel-edit-btn" title="إلغاء"><i class="fas fa-times"></i></button>` : ""}
                  </div>
              </div>
              <div class="notes-editor-wrapper"><div class="notes-editor" id="notes-editor-main" contenteditable="true" spellcheck="false" placeholder="Content..."></div></div>
          </div>` : ""}
          <div class="sticky-note-grid" id="sticky-grid">
              ${notesData.length === 0 ? '<div class="ct-empty" style="grid-column:1/-1;"><p>لا توجد ملاحظات</p></div>' : 
                notesData.map((n, i) => `
                <div class="ct-sticky-card tint-${["yellow","blue","green"][i%3]}" id="card-${n.id}">
                    <div class="ct-sticky-header">
                        <div class="ct-sticky-title">${n.title || "Note"}</div>
                        ${isAdmin ? `<div class="ct-sticky-actions"><button class="ct-sticky-btn edit-note" data-id="${n.id}"><i class="fas fa-edit"></i></button><button class="ct-sticky-btn del-note" data-id="${n.id}"><i class="fas fa-trash-alt"></i></button></div>` : ""}
                    </div>
                    <div class="ct-sticky-body">${n.content}</div>
                </div>`).join("")}
          </div>
      </div>`;

    if (isAdmin) setupEditor();
  };

  const setupEditor = () => {
    const editor = container.querySelector("#notes-editor-main");
    const format = (cmd, val) => { editor.focus(); document.execCommand(cmd, false, val); };
    container.querySelectorAll("[data-cmd]").forEach(el => {
      el.addEventListener(el.tagName === "SELECT" ? "change" : "click", () => format(el.dataset.cmd, el.value || null));
    });

    const colors = ["#000","#ef4444","#f59e0b","#10b981","#3b82f6","#8b5cf6","#fffbeb","#eff6ff","#f0fdf4"];
    const setupCP = (btnId, dropId, cmd) => {
      const drop = container.querySelector(dropId);
      colors.forEach(c => {
        const s = document.createElement("div"); s.className = "color-swatch"; s.style.background = c;
        s.onclick = (e) => { e.stopPropagation(); format(cmd, c); drop.style.display = "none"; };
        drop.appendChild(s);
      });
      container.querySelector(btnId).onclick = (e) => { e.stopPropagation(); const o = drop.style.display === "grid"; closePopups(); if (!o) drop.style.display = "grid"; };
    };
    setupCP("#btn-text-color", "#dropdown-text-color", "foreColor");
    setupCP("#btn-bg-color", "#dropdown-bg-color", "hiliteColor");

    container.querySelector("#notes-post-btn").onclick = async () => {
      const title = container.querySelector("#note-title").value.trim();
      const content = editor.innerHTML.trim();
      if (!content) return;
      try {
        if (editingId) { await updateDoc(doc(db, colPath, editingId), { title, content, updatedAt: serverTimestamp() }); }
        else { await addDoc(collection(db, colPath), { title, content, addedAt: serverTimestamp() }); }
        editingId = null; loadNotes();
      } catch (e) { showToast("Error", "error"); }
    };

    container.querySelectorAll(".del-note").forEach(b => b.onclick = async () => {
      if (!confirm("Delete?")) return;
      await deleteDoc(doc(db, colPath, b.dataset.id)); loadNotes();
    });

    container.querySelectorAll(".edit-note").forEach(b => b.onclick = () => {
      const note = notesData.find(n => n.id === b.dataset.id);
      if (!note) return;
      editingId = note.id; render();
      container.querySelector("#note-title").value = note.title;
      container.querySelector("#notes-editor-main").innerHTML = note.content;
      container.querySelector("#notes-admin-zone").scrollIntoView();
    });

    container.querySelector("#cancel-edit-btn")?.addEventListener("click", () => { editingId = null; render(); });
  };

  const closePopups = () => container.querySelectorAll(".color-picker-dropdown").forEach(d => d.style.display = "none");
  window.addEventListener("click", (e) => { if (!e.target.closest(".notes-toolbar")) closePopups(); });

  await loadNotes();
  return null;
}

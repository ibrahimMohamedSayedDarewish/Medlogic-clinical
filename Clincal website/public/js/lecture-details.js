/* js/lecture-details.js */
import { auth, db } from './firebase-init.js';
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const SUPER_ADMINS = ["ibrahimmohamed0204@gmail.com", "om446334@gmail.com"];

const CHAPTER_ICONS = {
    // Surgery
    "General": "fas fa-stethoscope",
    "Hernia": "fas fa-band-aid",
    "Breast": "fas fa-venus",
    "Thyroid": "fas fa-allergies",
    "Maxillofascial": "fas fa-tooth",
    "Pediatrics surgery": "fas fa-child",
    "Oncology": "fas fa-ribbon",
    // Internal
    "Nephrology": "fas fa-filter",
    "Hematology": "fas fa-tint",
    "Critical": "fas fa-heartbeat"
};

// Global state
window.LECTURE_ID   = null;
window.MODULE_ID    = null;
window.USER_ROLE    = 'student';
window.CURRENT_USER = null;

// Tab → CSS + JS file mapping
const TAB_FILES = {
    tasks:     { css: 'css/tab-tasks.css',     js: 'tab-tasks.js'     },
    content:   { css: 'css/tab-content.css',   js: 'tab-content.js'   },
    mindmap:   { css: 'css/tab-mindmap.css',   js: 'tab-mindmap.js'   },
    notes:     { css: 'css/tab-notes.css',     js: 'tab-notes.js'     },
    questions: { css: 'css/tab-questions.css', js: 'tab-questions.js' }
};

// Track which tab modules are already loaded
const loadedTabs = new Set();
let activeCleaner = null;

// ---- toast utility (global so tabs can use it) ----
window.showToast = function(message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const icons = { success: '✅', error: '❌', info: 'ℹ️' };
    const toast = document.createElement('div');
    toast.className = `custom-toast ${type}`;
    toast.innerHTML = `<span>${icons[type] || '✅'}</span><span>${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(20px)';
        toast.style.transition = 'all 0.4s ease';
        setTimeout(() => toast.remove(), 400);
    }, 3000);
};

document.addEventListener('DOMContentLoaded', async () => {
    // ---- URL Parsing ----
    const params    = new URLSearchParams(window.location.search);
    const moduleId  = params.get('module');
    const lectureId = params.get('lectureId');
    const typeParam = params.get('type');

    if (!moduleId || !lectureId) {
        window.location.href = 'index.html';
        return;
    }

    window.LECTURE_ID = lectureId;
    window.MODULE_ID  = moduleId;

    // ---- Language ----
    let currentLang = localStorage.getItem('medlogic_lang') || 'ar';
    const htmlRoot = document.getElementById('html-root');
    const langToggleBtn = document.getElementById('lang-toggle-btn');
    const langText = document.getElementById('lang-text');

    async function loadTranslations(lang) {
        try {
            const r = await fetch(`locales/${lang}.json`);
            const t = await r.json();
            htmlRoot.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
            htmlRoot.setAttribute('lang', lang);
            if (langText && t.langToggle) langText.innerText = t.langToggle;
            document.querySelectorAll('[data-i18n]').forEach(el => {
                const key = el.getAttribute('data-i18n');
                if (t[key]) el.innerText = t[key];
            });
            localStorage.setItem('medlogic_lang', lang);
        } catch(e) { console.error(e); }
    }

    window.applyCurrentLanguage = () => loadTranslations(currentLang);
    loadTranslations(currentLang);

    if (langToggleBtn) {
        langToggleBtn.addEventListener('click', () => {
            currentLang = currentLang === 'ar' ? 'en' : 'ar';
            loadTranslations(currentLang);
        });
    }

    // ---- Auth Guard ----
    onAuthStateChanged(auth, async (user) => {
        if (!user) { window.location.href = 'login.html'; return; }
        window.CURRENT_USER = user;

        const userEmail = (user.email || '').toLowerCase();
        try {
            const userDoc = await getDoc(doc(db, "users", user.uid));
            if (userDoc.exists()) {
                const data = userDoc.data();
                if (SUPER_ADMINS.some(a => a.toLowerCase() === userEmail)) {
                    window.USER_ROLE = 'superadmin';
                } else if (data.role === 'admin') {
                    window.USER_ROLE = 'admin';
                }
            }
        } catch(e) {}

        if (SUPER_ADMINS.some(a => a.toLowerCase() === userEmail)) {
            window.USER_ROLE = 'superadmin';
        }

        // ---- Load Lecture Data ----
        const collectionSuffix = (typeParam === 'gds') ? '_gds' : '_lectures';
        const colMap = { 
            surgery: 'surgery' + collectionSuffix, 
            internal: 'internal' + collectionSuffix, 
            forensic: 'forensic' + collectionSuffix 
        };
        const colName = colMap[moduleId] || ('internal' + collectionSuffix);
        try {
            const lecDoc = await getDoc(doc(db, colName, lectureId));
            if (lecDoc.exists()) {
                const lec = lecDoc.data();
                document.getElementById('lecture-hero-title').innerText = lec.title || lectureId;

                const heroChapter = document.getElementById('hero-chapter');
                if (moduleId === 'forensic') {
                    // Forensic has no chapters — hide the badge
                    heroChapter.style.display = 'none';
                } else {
                    heroChapter.innerHTML = `<i class="${CHAPTER_ICONS[lec.chapter] || 'fas fa-book'}"></i> ${lec.chapter || '—'}`;
                }

                document.getElementById('hero-exam').innerHTML    = `<i class="fas fa-clipboard-check"></i> ${lec.exam || '—'}`;
                document.getElementById('hero-week').innerHTML    = `<i class="fas fa-calendar-week"></i> Week ${lec.week || '—'}`;

                const iconEl = document.getElementById('lecture-hero-icon');
                if (moduleId === 'forensic') {
                    iconEl.innerHTML = `<i class="fas fa-fingerprint"></i>`;
                } else {
                    iconEl.innerHTML = `<i class="${CHAPTER_ICONS[lec.chapter] || 'fas fa-book-medical'}"></i>`;
                }

                document.title = `MedLogic - ${lec.title || 'Lecture'}`;
            }
        } catch(e) { console.error("Error fetching lecture:", e); }

        // ---- Setup Back Button ----
        document.getElementById('back-btn').addEventListener('click', () => {
            if (typeParam === 'gds') {
                const backMap = { surgery: 'surgery-gds.html', internal: 'internal-gds.html', forensic: 'forensic-gds.html' };
                window.location.href = backMap[moduleId] || 'index.html';
            } else {
                const backMap = { surgery: 'surgery-lectures.html', internal: 'internal-lectures.html', forensic: 'forensic-lectures.html' };
                window.location.href = backMap[moduleId] || 'index.html';
            }
        });

        // ---- Restore last active tab ----
        const savedTab = localStorage.getItem(`tab_${lectureId}`) || 'tasks';
        activateTab(savedTab);

        // ---- Tab Click Handlers ----
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const tab = btn.getAttribute('data-tab');
                activateTab(tab);
            });
        });
    });

    // ---- Tab Activation ----
    async function activateTab(tabName) {
        if (!TAB_FILES[tabName]) tabName = 'tasks';

        // Update tab bar UI
        document.querySelectorAll('.tab-btn').forEach(b => {
            b.classList.toggle('active', b.getAttribute('data-tab') === tabName);
        });

        // Save to localStorage
        localStorage.setItem(`tab_${window.LECTURE_ID}`, tabName);

        // Show loader
        const contentArea = document.getElementById('tab-content');
        const loader      = document.getElementById('tab-content-loader');
        loader.style.display = 'block';
        contentArea.innerHTML = '';

        // Run cleanup from previous tab if any
        if (typeof activeCleaner === 'function') {
            try { activeCleaner(); } catch(e) {}
            activeCleaner = null;
        }

        // Load CSS (once per tab)
        if (!loadedTabs.has(tabName + '_css')) {
            const link = document.createElement('link');
            link.rel  = 'stylesheet';
            link.href = TAB_FILES[tabName].css;
            document.head.appendChild(link);
            loadedTabs.add(tabName + '_css');
        }

        // Load JS module dynamically
        try {
            const module = await import(`./${TAB_FILES[tabName].js}`);
            loader.style.display = 'none';
            if (typeof module.initTab === 'function') {
                activeCleaner = await module.initTab(contentArea, {
                    lectureId: window.LECTURE_ID,
                    moduleId:  window.MODULE_ID,
                    userRole:  window.USER_ROLE,
                    user:      window.CURRENT_USER,
                    db:        db
                });
            }
        } catch(e) {
            console.error(`Error loading tab ${tabName}:`, e);
            loader.style.display = 'none';
            contentArea.innerHTML = `<p style="text-align:center;color:var(--text-muted);padding:40px;">
                <i class="fas fa-exclamation-triangle" style="color:#ef4444;display:block;font-size:2rem;margin-bottom:10px;"></i>
                Tab failed to load.<br><small style="font-size:0.75rem;opacity:0.6;">${e.message}</small>
            </p>`;
        }
    }
});

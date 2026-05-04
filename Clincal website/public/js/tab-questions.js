/* js/tab-questions.js — MCQ bank: legacy format (raw paste), flags, mistakes, stats, quiz modal */
import { db, generateQuestionHash } from "./firebase-init.js";
import {
  collection,
  getDocs,
  addDoc,
  deleteDoc,
  doc,
  updateDoc,
  setDoc,
  getDoc,
  serverTimestamp,
  query,
  orderBy,
  increment,
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

function normalizeQData(raw) {
  if (!raw || typeof raw !== "object") return null;
  const stem = (raw.q || raw.text || "").trim();
  const options = Array.isArray(raw.options) ? raw.options.map(String) : [];
  let correct = raw.correct;
  if (typeof correct === "string") {
    const ch = correct.trim().toUpperCase();
    correct =
      ch.length === 1 && ch >= "A" && ch <= "Z"
        ? ch.charCodeAt(0) - 65
        : parseInt(correct, 10);
  }
  if (typeof correct !== "number" || correct < 0 || correct >= options.length)
    correct = 0;
  return {
    q: stem,
    options,
    correct,
    explanation: (raw.explanation || "").trim(),
  };
}

function getLang() {
  return (document.documentElement.getAttribute("lang") || "ar") === "ar"
    ? "ar"
    : "en";
}
function t(ar, en) {
  return getLang() === "ar" ? ar : en;
}

function toast(msg, type = "info") {
  if (window.showToast) window.showToast(msg, type);
  else console.log(msg);
}

function safeLectureKey(moduleId, lectureId) {
  return `${String(moduleId).replace(/[^\w-]/g, "_")}__${String(lectureId).replace(/[^\w-]/g, "_")}`;
}

function correctCharFromQuestion(q) {
  if (typeof q.correct === "number" && !Number.isNaN(q.correct)) {
    return String.fromCharCode(65 + q.correct);
  }
  const c = String(q.correct || "A")
    .trim()
    .toUpperCase();
  return c.length === 1 && c >= "A" && c <= "Z" ? c : "A";
}

function normalizeQuestionDoc(d) {
  const data = d.data();
  const stem = (data.text || data.q || "").trim();
  const options = Array.isArray(data.options) ? data.options.map(String) : [];
  let correct = data.correct;
  if (typeof correct === "string") {
    const ch = correct.trim().toUpperCase();
    correct = ch.length === 1 ? ch.charCodeAt(0) - 65 : parseInt(correct, 10);
  }
  if (typeof correct !== "number" || correct < 0 || correct >= options.length)
    correct = 0;
  return {
    id: d.id,
    q: stem,
    options,
    correct,
    explanation: (data.explanation || "").trim(),
  };
}

function toFirestoreQuestionPayload(norm) {
  return {
    text: norm.q,
    options: norm.options,
    correct: norm.correct,
    explanation: norm.explanation || "",
  };
}

/* ── Written (flash-style) Q/A — same idea as old “Flashcards / أسئلة مقالية” ── */
function normalizeWrittenDoc(d) {
  const data = d.data();
  const q = (data.q || data.prompt || "").trim();
  const a = (data.a || data.modelAnswer || "").trim();
  return { id: d.id, q, a };
}

function toFirestoreWrittenPayload(card) {
  return { q: card.q, a: card.a };
}

/** Legacy blocks starting with Q: … A: … (multiple cards in one paste). */
function parseWrittenRaw(rawText) {
  const text = (rawText || "").trim();
  if (!text) return [];
  const blocks = text.split(/(?:^|\n)(?=Q:)/gi).filter((b) => b.trim());
  const out = [];
  blocks.forEach((block) => {
    const lines = block.trim().split("\n");
    if (lines.length < 2) return;
    const qText = lines[0].replace(/^Q:\s*/i, "").trim();
    const aText = lines
      .slice(1)
      .join("\n")
      .replace(/^A:\s*/i, "")
      .trim();
    if (qText && aText) out.push({ q: qText, a: aText });
  });
  return out;
}

function convertWrittenToRaw(card) {
  return `Q: ${card.q}\nA: ${card.a}`;
}

/** Legacy raw MCQ block parser (--- separators, * for correct, H: explanation). */
function parseMCQRaw(txt) {
  return txt
    .split("---")
    .map((block) => {
      const lines = block
        .trim()
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) return null;

      let q = lines[0];
      const opts = [];
      let corr = 0;
      let expl = "";

      for (let i = 1; i < lines.length; i++) {
        let l = lines[i];
        if (/^H\s*:/i.test(l)) {
          expl = l.replace(/^H\s*:\s*/i, "").trim();
          continue;
        }
        let isC = l.startsWith("*");
        if (isC) l = l.substring(1).trim();
        const optionRegex = /^[A-Za-z][\.\)]\s*/;
        if (optionRegex.test(l)) {
          l = l.replace(optionRegex, "");
          if (isC) corr = opts.length;
          opts.push(l);
        } else if (opts.length > 0) {
          opts[opts.length - 1] += " " + l;
        } else {
          q += " " + l;
        }
      }
      if (opts.length < 2) return null;
      return { q, options: opts, correct: corr, explanation: expl };
    })
    .filter(Boolean);
}

function convertQuestionsToRaw(list) {
  return list
    .map((q) => {
      let s = q.q + "\n";
      q.options.forEach((o, i) => {
        const char = String.fromCharCode(65 + i);
        const isCorr = i === q.correct;
        s += (isCorr ? "*" : "") + char + ". " + o + "\n";
      });
      if (q.explanation) s += "H : " + q.explanation + "\n";
      return s;
    })
    .join("---\n");
}

function flagDocRef(uid, lk, hash) {
  return doc(db, "users", uid, "questionState", lk, "flags", hash);
}
function mistakeDocRef(uid, lk, hash) {
  return doc(db, "users", uid, "questionState", lk, "mistakes", hash);
}
function flagsCollection(uid, lk) {
  return collection(db, "users", uid, "questionState", lk, "flags");
}
function mistakesCollection(uid, lk) {
  return collection(db, "users", uid, "questionState", lk, "mistakes");
}

export async function initTab(container, props) {
  const { lectureId, moduleId, userRole, user, db: dbRef } = props;
  const dbx = dbRef || db;
  const isAdmin = userRole === "admin" || userRole === "superadmin";
  const uid = user?.uid || null;
  const lk = safeLectureKey(moduleId, lectureId);
  const colPath = `${moduleId}_lectures/${lectureId}/questions`;
  const writtenPath = `${moduleId}_lectures/${lectureId}/written_cards`;

  const storageKeyScore = `nq_score_${lk}`;
  const storageKeyAnswers = `nq_answers_${lk}`;

  let questions = [];
  let writtenCards = [];
  let mistakeCount = 0;
  let flagCount = 0;
  let flaggedHashes = new Set();

  /** Quiz session (modal) */
  let quizOverlay = null;
  let currentQuizQuestions = [];
  let userAnswers = {};
  let isReviewMode = false;
  let quizTimer = null;
  let quizSeconds = 0;

  async function loadQuestions() {
    try {
      const qy = query(collection(dbx, colPath), orderBy("createdAt", "asc"));
      const snap = await getDocs(qy);
      questions = snap.docs.map(normalizeQuestionDoc);
    } catch (e) {
      try {
        const snap = await getDocs(collection(dbx, colPath));
        questions = snap.docs.map(normalizeQuestionDoc);
      } catch (e2) {
        questions = [];
      }
    }
  }

  async function loadWrittenCards() {
    try {
      const qy = query(
        collection(dbx, writtenPath),
        orderBy("createdAt", "asc"),
      );
      const snap = await getDocs(qy);
      writtenCards = snap.docs.map(normalizeWrittenDoc);
    } catch (e) {
      try {
        const snap = await getDocs(collection(dbx, writtenPath));
        writtenCards = snap.docs.map(normalizeWrittenDoc);
      } catch (e2) {
        writtenCards = [];
      }
    }
  }

  async function loadFlaggedHashes() {
    flaggedHashes = new Set();
    if (!uid) return;
    try {
      const snap = await getDocs(flagsCollection(uid, lk));
      snap.forEach((d) => flaggedHashes.add(d.id));
    } catch (e) {
      /* missing index or permission */
    }
  }

  async function refreshCounts() {
    mistakeCount = 0;
    flagCount = 0;
    if (!uid) return;
    try {
      const mSnap = await getDocs(mistakesCollection(uid, lk));
      mistakeCount = mSnap.size;
    } catch (e) {}
    try {
      const fSnap = await getDocs(flagsCollection(uid, lk));
      flagCount = fSnap.size;
    } catch (e) {}
  }

  async function updateQuestionStats(questionText, selectedIndex) {
    if (selectedIndex === null || selectedIndex === undefined) return;
    const qId = generateQuestionHash(questionText.trim());
    const statsRef = doc(dbx, "global_stats", qId);
    const payload = { total: increment(1), text: questionText };
    payload[`opt_${selectedIndex}`] = increment(1);
    try {
      await setDoc(statsRef, payload, { merge: true });
    } catch (e) {
      console.error(e);
    }
  }

  async function showStatsForQuestion(
    questionText,
    containerIndex,
    optionsCount,
  ) {
    const qId = generateQuestionHash(questionText.trim());
    try {
      const snap = await getDoc(doc(dbx, "global_stats", qId));
      if (!snap.exists()) return;
      const data = snap.data();
      const total = data.total || 0;
      if (total === 0) return;
      for (let i = 0; i < optionsCount; i++) {
        const char = String.fromCharCode(65 + i);
        const label = quizOverlay?.querySelector(
          `#nq-opt-label-${containerIndex}-${char}`,
        );
        if (!label) continue;
        const count = data[`opt_${i}`] || 0;
        const percent = Math.round((count / total) * 100);
        label.querySelector(".nq-stat-overlay")?.remove();
        label.querySelector(".nq-stat-pct")?.remove();
        const bar = document.createElement("div");
        bar.className = "nq-stat-overlay";
        bar.style.width = `${percent}%`;
        const txt = document.createElement("span");
        txt.className = "nq-stat-pct";
        txt.textContent = `${percent}%`;
        label.style.position = "relative";
        label.style.overflow = "hidden";
        label.insertBefore(bar, label.firstChild);
        label.appendChild(txt);
      }
    } catch (e) {
      console.error(e);
    }
  }

  async function updateMistakesCenter(newMistakes, correctHashes) {
    if (!uid) return;
    for (const m of newMistakes) {
      await setDoc(mistakeDocRef(uid, lk, m.hash), {
        qData: m.question,
        moduleId,
        lectureId,
        timestamp: serverTimestamp(),
      });
    }
    for (const h of correctHashes) {
      try {
        await deleteDoc(mistakeDocRef(uid, lk, h));
      } catch (e) {
        /* */
      }
    }
    await refreshCounts();
    renderShell();
  }

  window._nqToggleFlag = async (index, hash) => {
    if (!uid) {
      toast(t("سجّل الدخول لحفظ العلامات", "Sign in to save flags"), "error");
      return;
    }
    const btn = quizOverlay?.querySelector(`#nq-flag-${index}`);
    const active = flaggedHashes.has(hash);
    try {
      if (active) {
        flaggedHashes.delete(hash);
        await deleteDoc(flagDocRef(uid, lk, hash));
        btn?.classList.remove("active");
      } else {
        flaggedHashes.add(hash);
        await setDoc(flagDocRef(uid, lk, hash), {
          qData: currentQuizQuestions[index],
          moduleId,
          lectureId,
          timestamp: serverTimestamp(),
        });
        btn?.classList.add("active");
      }
      await refreshCounts();
      renderShell();
    } catch (e) {
      console.error(e);
      toast(t("تعذّر حفظ العلامة", "Could not save flag"), "error");
    }
  };

  window._nqSelectOption = (qIndex, char) => {
    if (isReviewMode) return;
    userAnswers[qIndex] = char;
    try {
      localStorage.setItem(storageKeyAnswers, JSON.stringify(userAnswers));
    } catch (e) {
      /* */
    }
    const item = quizOverlay?.querySelector(`#nq-item-${qIndex}`);
    if (!item) return;
    item
      .querySelectorAll(".nq-opt-label")
      .forEach((l) => l.classList.remove("selected"));
    const lab = quizOverlay.querySelector(`#nq-opt-label-${qIndex}-${char}`);
    lab?.classList.add("selected");
  };

  function revealAnswersInUI() {
    currentQuizQuestions.forEach((q, index) => {
      const item = quizOverlay?.querySelector(`#nq-item-${index}`);
      if (!item) return;
      const userAns = userAnswers[index] ?? userAnswers[String(index)];
      const correctChar = correctCharFromQuestion(q);
      item.querySelectorAll('input[type="radio"]').forEach((i) => {
        i.disabled = true;
      });

      const correctLabel = quizOverlay.querySelector(
        `#nq-opt-label-${index}-${correctChar}`,
      );
      correctLabel?.classList.add("correct");
      if (userAns && userAns !== correctChar) {
        quizOverlay
          .querySelector(`#nq-opt-label-${index}-${userAns}`)
          ?.classList.add("wrong");
        item.classList.add("nq-item-wrong");
      } else if (userAns === correctChar) {
        item.classList.add("nq-item-correct");
      }
      const expl = quizOverlay.querySelector(`#nq-expl-area-${index}`);
      if (expl && q.explanation) expl.classList.add("visible");
      showStatsForQuestion(q.q, index, q.options.length);
    });
  }

  window._nqToggleExplanation = (i) => {
    const box = quizOverlay?.querySelector(`#nq-expl-box-${i}`);
    if (!box) return;
    box.classList.toggle("open");
  };

  window._nqSubmitQuiz = async () => {
    clearInterval(quizTimer);
    quizTimer = null;
    isReviewMode = true;
    let score = 0;
    const mistakesToAdd = [];
    const correctHashes = [];
    const total = currentQuizQuestions.length;

    for (let index = 0; index < total; index++) {
      const q = currentQuizQuestions[index];
      const userAns = userAnswers[index] ?? userAnswers[String(index)];
      const correctChar = correctCharFromQuestion(q);
      const qHash = generateQuestionHash(q.q);
      if (userAns) {
        const ansIndex = userAns.charCodeAt(0) - 65;
        updateQuestionStats(q.q, ansIndex);
      }
      if (userAns === correctChar) {
        score++;
        correctHashes.push(qHash);
      } else {
        mistakesToAdd.push({
          question: {
            q: q.q,
            options: q.options,
            correct: q.correct,
            explanation: q.explanation,
          },
          hash: qHash,
        });
      }
    }

    localStorage.setItem(storageKeyScore, `${score}/${total}`);
    await updateMistakesCenter(mistakesToAdd, correctHashes);

    const body = quizOverlay?.querySelector(".nq-quiz-body");
    const foot = quizOverlay?.querySelector(".nq-quiz-footer");
    const res = quizOverlay?.querySelector(".nq-quiz-result");
    if (body) body.style.display = "none";
    if (foot) foot.style.display = "none";
    if (res) {
      res.style.display = "block";
      res.querySelector(".nq-final-score").textContent = String(score);
      res.querySelector(".nq-total-score").textContent = String(total);
    }
    toast(t("تم تسليم الإجابات", "Answers submitted"), "success");
    renderShell();
  };

  window._nqReviewQuiz = () => {
    const body = quizOverlay?.querySelector(".nq-quiz-body");
    const foot = quizOverlay?.querySelector(".nq-quiz-footer");
    const res = quizOverlay?.querySelector(".nq-quiz-result");
    if (res) res.style.display = "none";
    if (body) {
      body.style.display = "block";
      body.scrollTop = 0;
    }
    if (foot) foot.style.display = "none";
    revealAnswersInUI();
  };

  window._nqCloseQuiz = () => {
    if (quizTimer) clearInterval(quizTimer);
    quizTimer = null;
    quizOverlay?.remove();
    quizOverlay = null;
  };

  function renderQuizScrollable() {
    const list = quizOverlay?.querySelector("#nq-quiz-list");
    if (!list) return;
    list.innerHTML = "";
    currentQuizQuestions.forEach((q, index) => {
      const qHash = generateQuestionHash(q.q);
      const flagged = flaggedHashes.has(qHash);
      const wrap = document.createElement("div");
      wrap.className = "nq-scroll-item";
      wrap.id = `nq-item-${index}`;
      let html = `
                <button type="button" class="nq-flag-btn ${flagged ? "active" : ""}" id="nq-flag-${index}"
                    onclick="window._nqToggleFlag(${index}, '${qHash}')" title="${t("علامة مراجعة", "Flag for review")}">
                    <i class="fas fa-flag"></i>
                </button>
                <div class="nq-q-text"><b>${index + 1}.</b> ${escapeHtml(q.q)}</div>
                <div class="nq-options-list">`;
      q.options.forEach((opt, optIndex) => {
        const char = String.fromCharCode(65 + optIndex);
        const checked = userAnswers[index] === char ? "checked" : "";
        html += `
                    <label class="nq-opt-label" id="nq-opt-label-${index}-${char}">
                        <input type="radio" name="nq_q_${index}" value="${char}" ${checked}
                            onchange="window._nqSelectOption(${index}, '${char}')" ${isReviewMode ? "disabled" : ""}>
                        <span><b>${char}.</b> ${escapeHtml(opt)}</span>
                    </label>`;
      });
      html += "</div>";
      if (q.explanation) {
        html += `
                <div class="nq-expl-area" id="nq-expl-area-${index}">
                    <button type="button" class="nq-expl-toggle" onclick="window._nqToggleExplanation(${index})">
                        <i class="fas fa-lightbulb"></i> ${t("الشرح", "Explanation")}
                    </button>
                    <div class="nq-expl-box" id="nq-expl-box-${index}">${escapeHtml(q.explanation)}</div>
                </div>`;
      }
      wrap.innerHTML = html;
      list.appendChild(wrap);
    });
    currentQuizQuestions.forEach((q, index) => {
      const ua = userAnswers[index] ?? userAnswers[String(index)];
      if (ua) {
        quizOverlay
          .querySelector(`#nq-opt-label-${index}-${ua}`)
          ?.classList.add("selected");
      }
    });
    if (isReviewMode) revealAnswersInUI();
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function openQuizModal(data, reviewOnly, loadStoredAnswers = false) {
    window._nqCloseQuiz();
    currentQuizQuestions = data;
    isReviewMode = reviewOnly;
    userAnswers = {};
    if (reviewOnly && loadStoredAnswers) {
      try {
        userAnswers = JSON.parse(
          localStorage.getItem(storageKeyAnswers) || "{}",
        );
      } catch (e) {}
    }
    quizSeconds = 0;

    quizOverlay = document.createElement("div");
    quizOverlay.className = "nq-overlay";
    quizOverlay.innerHTML = `
            <div class="nq-modal">
                <div class="nq-modal-head">
                    <h2 class="nq-modal-title">${reviewOnly ? t("مراجعة الإجابات", "Answer review") : t("اختبار MCQ", "MCQ quiz")}</h2>
                    <div class="nq-modal-head-meta">
                        <span class="nq-timer" id="nq-timer">00:00</span>
                        <button type="button" class="nq-close-x" onclick="window._nqCloseQuiz()"><i class="fas fa-times"></i></button>
                    </div>
                </div>
                <div class="nq-quiz-body">
                    <div class="nq-quiz-list scrollable" id="nq-quiz-list"></div>
                </div>
                <div class="nq-quiz-footer" id="nq-quiz-footer">
                    <button type="button" class="nq-btn nq-btn-primary" onclick="window._nqSubmitQuiz()">
                        ${t("تسليم الإجابات", "Submit answers")}
                    </button>
                </div>
                <div class="nq-quiz-result" style="display:none;">
                    <div class="nq-result-card">
                        <p class="nq-result-label">${t("النتيجة", "Score")}</p>
                        <p class="nq-result-score"><span class="nq-final-score">0</span> / <span class="nq-total-score">0</span></p>
                        <div class="nq-result-actions">
                            <button type="button" class="nq-btn nq-btn-secondary" onclick="window._nqReviewQuiz()">${t("مراجعة الحل", "Review solutions")}</button>
                            <button type="button" class="nq-btn nq-btn-primary" onclick="window._nqCloseQuiz()">${t("إغلاق", "Close")}</button>
                        </div>
                    </div>
                </div>
            </div>`;
    document.body.appendChild(quizOverlay);

    renderQuizScrollable();

    if (!reviewOnly) {
      quizTimer = setInterval(() => {
        quizSeconds++;
        const m = Math.floor(quizSeconds / 60)
          .toString()
          .padStart(2, "0");
        const s = (quizSeconds % 60).toString().padStart(2, "0");
        const el = document.getElementById("nq-timer");
        if (el) el.textContent = `${m}:${s}`;
      }, 1000);
      const foot = quizOverlay.querySelector(".nq-quiz-footer");
      if (foot) foot.style.display = "block";
    } else {
      const foot = quizOverlay.querySelector(".nq-quiz-footer");
      if (foot) foot.style.display = "none";
      revealAnswersInUI();
    }
  }

  async function startFromMistakes(reviewOnly) {
    if (!uid) {
      toast(t("سجّل الدخول", "Please sign in"), "error");
      return;
    }
    const snap = await getDocs(mistakesCollection(uid, lk));
    if (snap.empty) {
      toast(t("لا توجد أخطاء محفوظة", "No saved mistakes"), "info");
      return;
    }
    const qs = [];
    snap.forEach((d) => {
      const n = normalizeQData(d.data().qData);
      if (n && n.options.length >= 2) qs.push(n);
    });
    if (!qs.length) {
      toast(t("لا توجد أخطاء صالحة", "No valid mistakes"), "info");
      return;
    }
    if (!reviewOnly) {
      try {
        localStorage.removeItem(storageKeyAnswers);
      } catch (e) {
        /* */
      }
    }
    openQuizModal(qs, reviewOnly, false);
  }

  async function startFromFlags() {
    if (!uid) {
      toast(t("سجّل الدخول", "Please sign in"), "error");
      return;
    }
    const snap = await getDocs(flagsCollection(uid, lk));
    if (snap.empty) {
      toast(t("لا توجد أسئلة مُعلّمة", "No flagged questions"), "info");
      return;
    }
    const qs = [];
    snap.forEach((d) => {
      const n = normalizeQData(d.data().qData);
      if (n && n.options.length >= 2) qs.push(n);
    });
    if (!qs.length) {
      toast(t("لا توجد علامات صالحة", "No valid flags"), "info");
      return;
    }
    openQuizModal(qs, true, false);
  }

  /* ── Written practice modal (old “تدريب الأسئلة المقالية”) ── */
  let flashOverlay = null;
  let flashIndex = 0;
  let flashDeck = [];

  function closeFlashModal() {
    flashOverlay?.remove();
    flashOverlay = null;
  }

  function renderFlashStep() {
    const card = flashDeck[flashIndex];
    if (!flashOverlay || !card) return;
    const prog = flashOverlay.querySelector("#nq-flash-progress");
    const qEl = flashOverlay.querySelector("#nq-flash-q");
    const ta = flashOverlay.querySelector("#nq-flash-user");
    const modelWrap = flashOverlay.querySelector("#nq-flash-model-wrap");
    const modelEl = flashOverlay.querySelector("#nq-flash-model");
    const actions = flashOverlay.querySelector("#nq-flash-actions");
    if (prog) prog.textContent = `${flashIndex + 1} / ${flashDeck.length}`;
    if (qEl) qEl.textContent = card.q;
    if (ta) ta.value = "";
    if (modelWrap) modelWrap.style.display = "none";
    if (modelEl) modelEl.textContent = card.a;
    if (actions) {
      actions.innerHTML = `
                <button type="button" class="nq-btn nq-btn-primary" onclick="window._nqRevealWritten()">
                    <i class="fas fa-eye"></i> ${t("إظهار الإجابة النموذجية", "Show model answer")}
                </button>`;
    }
  }

  window._nqRevealWritten = () => {
    if (!flashOverlay) return;
    flashOverlay.querySelector("#nq-flash-model-wrap").style.display = "block";
    flashOverlay.querySelector("#nq-flash-actions").innerHTML = `
            <p class="nq-flash-self-title">${t("كيف كان مستواك؟", "How did it go?")}</p>
            <div class="nq-flash-self-btns">
                <button type="button" class="nq-btn nq-btn-ok" onclick="window._nqSelfAssessWritten(&quot;ok&quot;)">
                    <i class="fas fa-check"></i> ${t("جيد / صحيح", "Good / correct enough")}
                </button>
                <button type="button" class="nq-btn nq-btn-bad" onclick="window._nqSelfAssessWritten(&quot;bad&quot;)">
                    <i class="fas fa-times"></i> ${t("يحتاج مراجعة", "Needs more work")}
                </button>
            </div>
            <div class="nq-flash-nav">
                <button type="button" class="nq-btn nq-btn-secondary" onclick="window._nqFlashPrev()" ${flashIndex === 0 ? "disabled" : ""}>
                    <i class="fas fa-arrow-right"></i> ${t("السابق", "Previous")}
                </button>
                <button type="button" class="nq-btn nq-btn-secondary" onclick="window._nqFlashNext()">
                    ${t("التالي", "Next")} <i class="fas fa-arrow-left"></i>
                </button>
            </div>`;
  };

  window._nqSelfAssessWritten = (_tag) => {
    window._nqFlashNext();
  };

  window._nqFlashPrev = () => {
    if (flashIndex > 0) {
      flashIndex--;
      renderFlashStep();
    }
  };

  window._nqFlashNext = () => {
    if (flashIndex < flashDeck.length - 1) {
      flashIndex++;
      renderFlashStep();
    } else {
      toast(
        t("أتممت جميع البطاقات", "You finished all written cards"),
        "success",
      );
      closeFlashModal();
    }
  };

  window._nqCloseFlash = () => closeFlashModal();

  function openFlashModal() {
    closeFlashModal();
    if (!writtenCards.length) {
      toast(t("لا توجد أسئلة مكتوبة", "No written questions yet"), "info");
      return;
    }
    flashDeck = writtenCards.map((c) => ({ q: c.q, a: c.a }));
    flashIndex = 0;
    flashOverlay = document.createElement("div");
    flashOverlay.className = "nq-modal-overlay active";
    flashOverlay.id = "nq-flash-overlay";
    flashOverlay.innerHTML = `
            <div class="nq-modal-card nq-flash-card">
                <button type="button" class="nq-modal-close" onclick="window._nqCloseFlash()"><i class="fas fa-times"></i></button>
                <div class="nq-flash-head">
                    <h3><i class="fas fa-pen-fancy"></i> ${t("تدريب الأسئلة المكتوبة", "Written question practice")}</h3>
                    <span class="nq-flash-progress" id="nq-flash-progress">1 / 1</span>
                </div>
                <div class="nq-flash-body">
                    <div class="nq-flash-qbox">
                        <h4>${t("السؤال", "Question")}</h4>
                        <p id="nq-flash-q" class="nq-flash-q"></p>
                    </div>
                    <label class="nq-flash-label">${t("إجابتك", "Your answer")}</label>
                    <textarea id="nq-flash-user" class="nq-flash-textarea" rows="6" placeholder="${t("اكتب إجابتك هنا…", "Write your answer here…")}"></textarea>
                    <div id="nq-flash-actions" class="nq-flash-actions"></div>
                    <div id="nq-flash-model-wrap" class="nq-flash-model-wrap" style="display:none;">
                        <h4>${t("الإجابة النموذجية", "Model answer")}</h4>
                        <p id="nq-flash-model" class="nq-flash-model"></p>
                    </div>
                </div>
            </div>`;
    document.body.appendChild(flashOverlay);
    flashOverlay.addEventListener("click", (e) => {
      if (e.target === flashOverlay) closeFlashModal();
    });
    renderFlashStep();
  }

  function attachAdminModals() {
    window._nqOpenRawModal = () => {
      if (document.getElementById("nq-raw-modal")) return;
      const modal = document.createElement("div");
      modal.className = "nq-modal-overlay active";
      modal.id = "nq-raw-modal";
      modal.innerHTML = `
                <div class="nq-modal-card">
                    <button type="button" class="nq-modal-close" onclick="document.getElementById('nq-raw-modal').remove()"><i class="fas fa-times"></i></button>
                    <h3>${t("إضافة أسئلة ", "Add questions ")}</h3>
                    <p class="nq-format-help">${t("", "")}</p>
                    <textarea id="nq-raw-text" class="nq-raw-textarea" rows="14" placeholder="Question...&#10;A. ...&#10;*B. ...&#10;H : ...&#10;---"></textarea>
                    <div class="nq-modal-actions">
                        <button type="button" class="nq-btn nq-btn-secondary" onclick="document.getElementById('nq-raw-modal').remove()">${t("إلغاء", "Cancel")}</button>
                        <button type="button" class="nq-btn nq-btn-primary" id="nq-raw-save">${t("حفظ", "Save")}</button>
                    </div>
                </div>`;
      document.body.appendChild(modal);
      modal.addEventListener("click", (e) => {
        if (e.target === modal) modal.remove();
      });
      modal.querySelector("#nq-raw-save").onclick = async () => {
        const raw = modal.querySelector("#nq-raw-text").value;
        const parsed = parseMCQRaw(raw);
        if (!parsed.length) {
          toast(
            t("لم يُعثر على أسئلة صالحة", "No valid questions found"),
            "error",
          );
          return;
        }
        for (const q of parsed) {
          await addDoc(collection(dbx, colPath), {
            ...toFirestoreQuestionPayload(q),
            createdAt: serverTimestamp(),
          });
        }
        toast(
          t(
            `تمت إضافة ${parsed.length} سؤالًا`,
            `Added ${parsed.length} questions`,
          ),
          "success",
        );
        modal.remove();
        await loadQuestions();
        await refreshCounts();
        renderShell();
      };
    };

    window._nqOpenManageModal = () => {
      if (document.getElementById("nq-manage-modal")) return;
      const modal = document.createElement("div");
      modal.className = "nq-modal-overlay active";
      modal.id = "nq-manage-modal";
      let listHtml = "";
      questions.forEach((q, i) => {
        const preview = q.q.length > 70 ? q.q.slice(0, 70) + "…" : q.q;
        listHtml += `
                    <div class="nq-manage-row">
                        <span class="nq-manage-preview">${i + 1}. ${escapeHtml(preview)}</span>
                        <div class="nq-manage-btns">
                            <button type="button" class="nq-btn-sm nq-btn-edit" data-idx="${i}">${t("تعديل", "Edit")}</button>
                            <button type="button" class="nq-btn-sm nq-btn-del" data-id="${q.id}">${t("حذف", "Delete")}</button>
                        </div>
                    </div>`;
      });
      modal.innerHTML = `
                <div class="nq-modal-card nq-modal-wide">
                    <button type="button" class="nq-modal-close" onclick="document.getElementById('nq-manage-modal').remove()"><i class="fas fa-times"></i></button>
                    <h3>${t("إدارة الأسئلة", "Manage questions")}</h3>
                    <div class="nq-manage-list">${listHtml || `<p>${t("لا توجد أسئلة", "No questions")}</p>`}</div>
                </div>`;
      document.body.appendChild(modal);
      modal.addEventListener("click", (e) => {
        if (e.target === modal) modal.remove();
      });
      modal.querySelectorAll(".nq-btn-edit").forEach((btn) => {
        btn.onclick = () => {
          const idx = parseInt(btn.dataset.idx, 10);
          modal.remove();
          openEditModal(idx);
        };
      });
      modal.querySelectorAll(".nq-btn-del").forEach((btn) => {
        btn.onclick = async () => {
          if (!confirm(t("حذف السؤال؟", "Delete this question?"))) return;
          await deleteDoc(doc(dbx, colPath, btn.dataset.id));
          toast(t("تم الحذف", "Deleted"), "success");
          modal.remove();
          await loadQuestions();
          renderShell();
        };
      });
    };

    function openEditModal(index) {
      const q = questions[index];
      if (!q) return;
      const modal = document.createElement("div");
      modal.className = "nq-modal-overlay active";
      modal.id = "nq-edit-modal";
      modal.innerHTML = `
                <div class="nq-modal-card">
                    <button type="button" class="nq-modal-close" onclick="document.getElementById('nq-edit-modal').remove()"><i class="fas fa-times"></i></button>
                    <h3>${t("تعديل سؤال", "Edit question")}</h3>
                    <textarea id="nq-edit-raw" class="nq-raw-textarea" rows="14"></textarea>
                    <div class="nq-modal-actions">
                        <button type="button" class="nq-btn nq-btn-secondary" onclick="document.getElementById('nq-edit-modal').remove()">${t("إلغاء", "Cancel")}</button>
                        <button type="button" class="nq-btn nq-btn-primary" id="nq-edit-save">${t("حفظ", "Save")}</button>
                    </div>
                </div>`;
      document.body.appendChild(modal);
      modal.querySelector("#nq-edit-raw").value = convertQuestionsToRaw([q]);
      modal.addEventListener("click", (e) => {
        if (e.target === modal) modal.remove();
      });
      modal.querySelector("#nq-edit-save").onclick = async () => {
        const parsed = parseMCQRaw(modal.querySelector("#nq-edit-raw").value);
        if (!parsed[0]) {
          toast(t("صيغة غير صالحة", "Invalid format"), "error");
          return;
        }
        await updateDoc(doc(dbx, colPath, q.id), {
          ...toFirestoreQuestionPayload(parsed[0]),
          updatedAt: serverTimestamp(),
        });
        toast(t("تم الحفظ", "Saved"), "success");
        modal.remove();
        await loadQuestions();
        renderShell();
      };
    }

    window._nqOpenWrittenRawModal = () => {
      if (document.getElementById("nq-written-raw-modal")) return;
      const modal = document.createElement("div");
      modal.className = "nq-modal-overlay active";
      modal.id = "nq-written-raw-modal";
      modal.innerHTML = `
                <div class="nq-modal-card">
                    <button type="button" class="nq-modal-close" onclick="document.getElementById('nq-written-raw-modal').remove()"><i class="fas fa-times"></i></button>
                    <h3>${t("إضافة أسئلة مكتوبة", "Add written questions")}</h3>
                    <p class="nq-format-help">${t(" ", "")}</p>
                    <textarea id="nq-written-raw" class="nq-raw-textarea" rows="14" placeholder="Q: ...&#10;A: ...&#10;&#10;Q: ...&#10;A: ..."></textarea>
                    <div class="nq-modal-actions">
                        <button type="button" class="nq-btn nq-btn-secondary" onclick="document.getElementById('nq-written-raw-modal').remove()">${t("إلغاء", "Cancel")}</button>
                        <button type="button" class="nq-btn nq-btn-primary" id="nq-written-save">${t("حفظ", "Save")}</button>
                    </div>
                </div>`;
      document.body.appendChild(modal);
      modal.addEventListener("click", (e) => {
        if (e.target === modal) modal.remove();
      });
      modal.querySelector("#nq-written-save").onclick = async () => {
        const parsed = parseWrittenRaw(
          modal.querySelector("#nq-written-raw").value,
        );
        if (!parsed.length) {
          toast(t("لم يُعثر على بطاقات", "No cards found"), "error");
          return;
        }
        for (const c of parsed) {
          await addDoc(collection(dbx, writtenPath), {
            ...toFirestoreWrittenPayload(c),
            createdAt: serverTimestamp(),
          });
        }
        toast(
          t(`تمت إضافة ${parsed.length} بطاقة`, `Added ${parsed.length} cards`),
          "success",
        );
        modal.remove();
        await loadWrittenCards();
        renderShell();
      };
    };

    window._nqOpenWrittenManageModal = () => {
      if (document.getElementById("nq-written-manage-modal")) return;
      const modal = document.createElement("div");
      modal.className = "nq-modal-overlay active";
      modal.id = "nq-written-manage-modal";
      let listHtml = "";
      writtenCards.forEach((c, i) => {
        const preview = c.q.length > 60 ? c.q.slice(0, 60) + "…" : c.q;
        listHtml += `
                    <div class="nq-manage-row">
                        <span class="nq-manage-preview">${i + 1}. ${escapeHtml(preview)}</span>
                        <div class="nq-manage-btns">
                            <button type="button" class="nq-btn-sm nq-btn-edit" data-widx="${i}">${t("تعديل", "Edit")}</button>
                            <button type="button" class="nq-btn-sm nq-btn-del" data-wid="${c.id}">${t("حذف", "Delete")}</button>
                        </div>
                    </div>`;
      });
      modal.innerHTML = `
                <div class="nq-modal-card nq-modal-wide">
                    <button type="button" class="nq-modal-close" onclick="document.getElementById('nq-written-manage-modal').remove()"><i class="fas fa-times"></i></button>
                    <h3>${t("إدارة الأسئلة المكتوبة", "Manage written questions")}</h3>
                    <div class="nq-manage-list">${listHtml || `<p>${t("لا يوجد", "None")}</p>`}</div>
                </div>`;
      document.body.appendChild(modal);
      modal.addEventListener("click", (e) => {
        if (e.target === modal) modal.remove();
      });
      modal.querySelectorAll("[data-widx]").forEach((btn) => {
        btn.onclick = () => {
          const idx = parseInt(btn.dataset.widx, 10);
          modal.remove();
          openEditWrittenModal(idx);
        };
      });
      modal.querySelectorAll("[data-wid]").forEach((btn) => {
        btn.onclick = async () => {
          if (!confirm(t("حذف هذه البطاقة؟", "Delete this card?"))) return;
          await deleteDoc(doc(dbx, writtenPath, btn.dataset.wid));
          toast(t("تم الحذف", "Deleted"), "success");
          modal.remove();
          await loadWrittenCards();
          renderShell();
        };
      });
    };

    function openEditWrittenModal(index) {
      const c = writtenCards[index];
      if (!c) return;
      const modal = document.createElement("div");
      modal.className = "nq-modal-overlay active";
      modal.id = "nq-written-edit-modal";
      modal.innerHTML = `
                <div class="nq-modal-card">
                    <button type="button" class="nq-modal-close" onclick="document.getElementById('nq-written-edit-modal').remove()"><i class="fas fa-times"></i></button>
                    <h3>${t("تعديل بطاقة", "Edit card")}</h3>
                    <textarea id="nq-written-edit-raw" class="nq-raw-textarea" rows="14"></textarea>
                    <div class="nq-modal-actions">
                        <button type="button" class="nq-btn nq-btn-secondary" onclick="document.getElementById('nq-written-edit-modal').remove()">${t("إلغاء", "Cancel")}</button>
                        <button type="button" class="nq-btn nq-btn-primary" id="nq-written-edit-save">${t("حفظ", "Save")}</button>
                    </div>
                </div>`;
      document.body.appendChild(modal);
      modal.querySelector("#nq-written-edit-raw").value =
        convertWrittenToRaw(c);
      modal.addEventListener("click", (e) => {
        if (e.target === modal) modal.remove();
      });
      modal.querySelector("#nq-written-edit-save").onclick = async () => {
        const parsed = parseWrittenRaw(
          modal.querySelector("#nq-written-edit-raw").value,
        );
        if (!parsed[0]) {
          toast(t("صيغة غير صالحة", "Invalid format"), "error");
          return;
        }
        await updateDoc(doc(dbx, writtenPath, c.id), {
          ...toFirestoreWrittenPayload(parsed[0]),
          updatedAt: serverTimestamp(),
        });
        toast(t("تم الحفظ", "Saved"), "success");
        modal.remove();
        await loadWrittenCards();
        renderShell();
      };
    }
  }

  function renderShell() {
    const scoreStr = localStorage.getItem(storageKeyScore) || "";
    const [lastS, lastT] = scoreStr.split("/").map((x) => x.trim());

    container.innerHTML = `
        <div class="nq-shell">
            
            <div class="nq-dashboard">
                <div class="nq-dash-card">
                    <div class="nq-dash-icon" style="background:linear-gradient(135deg,#0ea5e9,#0284c7);color:white"><i class="fas fa-chart-line"></i></div>
                    <div>
                        <div class="nq-dash-title">${t("آخر نتيجة (MCQ)", "Last score (MCQ)")}</div>
                        <div class="nq-dash-value">${scoreStr ? `${lastS} / ${lastT}` : "—"}</div>
                    </div>
                </div>
                <div class="nq-dash-card ${mistakeCount ? "" : "nq-dash-muted"}">
                    <div class="nq-dash-icon" style="background:linear-gradient(135deg,#f87171,#dc2626);color:white"><i class="fas fa-times-circle"></i></div>
                    <div>
                        <div class="nq-dash-title">${t("أخطاء MCQ", "MCQ mistakes")}</div>
                        <div class="nq-dash-value">${uid ? mistakeCount : "—"}</div>
                    </div>
                </div>
                <div class="nq-dash-card ${flagCount ? "" : "nq-dash-muted"}">
                    <div class="nq-dash-icon" style="background:linear-gradient(135deg,#fb7185,#e11d48);color:white"><i class="fas fa-flag"></i></div>
                    <div>
                        <div class="nq-dash-title">${t("علامات MCQ", "MCQ flags")}</div>
                        <div class="nq-dash-value">${uid ? flagCount : "—"}</div>
                    </div>
                </div>
            </div>

            <section class="nq-section nq-section-mcq" aria-label="MCQ">
                <header class="nq-section-head">
                    <div class="nq-section-icon nq-sec-mcq"><i class="fas fa-clipboard-list"></i></div>
                    <div>
                        <h2 class="nq-section-title">${t("اختبار MCQ", "MCQ quiz")}</h2>
                        <p class="nq-section-meta">${t("عدد الأسئلة:", "Questions:")} <strong>${questions.length}</strong></p>
                    </div>
                </header>
                <div class="nq-actions">
                    ${
                      questions.length
                        ? `
                        <button type="button" class="nq-btn nq-btn-primary nq-btn-lg" id="nq-start-quiz">
                            <i class="fas fa-play"></i> ${t("فتح بنك الأسئلة / بدء الاختبار", "Open question bank / Start")}
                        </button>
                        ${scoreStr ? `<button type="button" class="nq-btn nq-btn-secondary" id="nq-review-last">${t("مراجعة آخر محاولة", "Review last attempt")}</button>` : ""}
                    `
                        : ""
                    }
                    ${
                      uid && mistakeCount
                        ? `
                        <button type="button" class="nq-btn nq-btn-outline" id="nq-review-mistakes"><i class="fas fa-search"></i> ${t("مراجعة الأخطاء", "Review mistakes")}</button>
                        <button type="button" class="nq-btn nq-btn-outline" id="nq-retake-mistakes"><i class="fas fa-redo"></i> ${t("إعادة الأخطاء", "Retake mistakes")}</button>
                    `
                        : ""
                    }
                    ${
                      uid && flagCount
                        ? `
                        <button type="button" class="nq-btn nq-btn-outline nq-btn-flag" id="nq-review-flags"><i class="fas fa-flag"></i> ${t("مراجعة المُعلّمة", "Review flagged")}</button>
                    `
                        : ""
                    }
                    ${
                      isAdmin
                        ? `
                        <button type="button" class="nq-btn nq-btn-admin" id="nq-add-raw"><i class="fas fa-plus"></i> ${t("إضافة MCQ (نص خام)", "Add MCQ ")}</button>
                        <button type="button" class="nq-btn nq-btn-admin" id="nq-manage"><i class="fas fa-list"></i> ${t("إدارة MCQ", "Manage MCQ")}</button>
                        <button type="button" class="nq-btn nq-btn-secondary" id="nq-preview-admin"><i class="fas fa-eye"></i> ${t("معاينة MCQ", "Preview MCQ")}</button>
                    `
                        : ""
                    }
                </div>
                <div id="nq-main-list" class="nq-section-list"></div>
            </section>

            <section class="nq-section nq-section-written" aria-label="Written">
                <header class="nq-section-head">
                    <div class="nq-section-icon nq-sec-written"><i class="fas fa-bolt"></i></div>
                    <div>
                        <h2 class="nq-section-title">${t("الأسئلة المكتوبة", "Written questions")}</h2>
                        <p class="nq-section-meta">${t(" عدد البطاقات:", " Cards:")} <strong>${writtenCards.length}</strong></p>
                    </div>
                </header>
                <div class="nq-actions">
                    ${
                      writtenCards.length
                        ? `
                        <button type="button" class="nq-btn nq-btn-primary nq-btn-lg" id="nq-start-written" style="background:linear-gradient(135deg,#f59e0b,#d97706)">
                            <i class="fas fa-pen-fancy"></i> ${t("فتح التدريب المقالي", "Open written practice")}
                        </button>
                    `
                        : ""
                    }
                    ${
                      isAdmin
                        ? `
                        <button type="button" class="nq-btn nq-btn-admin" id="nq-add-written"><i class="fas fa-plus"></i> ${t("إضافة مكتوب (Q:/A:)", "Add written (Q:/A:)")}</button>
                        <button type="button" class="nq-btn nq-btn-admin" id="nq-manage-written"><i class="fas fa-list"></i> ${t("إدارة المكتوب", "Manage written")}</button>
                    `
                        : ""
                    }
                </div>
                <div id="nq-written-list" class="nq-section-list"></div>
            </section>
        </div>`;

    const mainList = container.querySelector("#nq-main-list");
    if (!questions.length) {
      mainList.innerHTML = `
                <div class="nq-empty">
                    <i class="fas fa-question-circle"></i>
                    <h3>${t("لا توجد أسئلة MCQ", "No MCQ items yet")}</h3>
                    <p>${isAdmin ? t("استخدم «إضافة MCQ (نص خام)» بنفس صيغة الموقع القديم", "Use “Add MCQ (raw)” like the old site") : t("سيتم إضافة الأسئلة قريبًا", "Questions will be added soon")}</p>
                </div>`;
    } else {
      mainList.innerHTML = questions
        .map(
          (q, idx) => `
                <article class="nq-preview-card">
                    <div class="nq-preview-num">${idx + 1}</div>
                    <div class="nq-preview-body">
                        <p class="nq-preview-q">${escapeHtml(q.q)}</p>
                        <ul class="nq-preview-opts">
                            ${q.options
                              .map(
                                (o, i) => `
                                <li class="${isAdmin && i === q.correct ? "is-correct" : ""}"><b>${String.fromCharCode(65 + i)}.</b> ${escapeHtml(o)}</li>
                            `,
                              )
                              .join("")}
                        </ul>
                        ${q.explanation && isAdmin ? `<p class="nq-preview-exp"><i class="fas fa-lightbulb"></i> ${escapeHtml(q.explanation)}</p>` : ""}
                    </div>
                </article>
            `,
        )
        .join("");
    }

    const wList = container.querySelector("#nq-written-list");
    if (!writtenCards.length) {
      wList.innerHTML = `
                <div class="nq-empty nq-empty-written">
                    <i class="fas fa-bolt"></i>
                    <h3>${t("لا توجد أسئلة مكتوبة", "No written questions yet")}</h3>
                    <p>${isAdmin ? t("أضف بطاقات بصيغة Q: / A: كما في الموقع القديم", "Add cards with Q: / A: blocks like the old site") : t("سيتم إضافتها لاحقًا", "They will be added later")}</p>
                </div>`;
    } else {
      wList.innerHTML = writtenCards
        .map(
          (c, idx) => `
                <article class="nq-written-card">
                    <div class="nq-preview-num">${idx + 1}</div>
                    <div class="nq-preview-body">
                        <p class="nq-preview-q">${escapeHtml(c.q)}</p>
                        ${isAdmin ? `<p class="nq-written-answer-preview"><strong>${t("النموذج:", "Model:")}</strong> ${escapeHtml(c.a)}</p>` : ""}
                    </div>
                </article>
            `,
        )
        .join("");
    }

    container.querySelector("#nq-start-quiz")?.addEventListener("click", () => {
      userAnswers = {};
      try {
        localStorage.removeItem(storageKeyAnswers);
      } catch (e) {}
      openQuizModal(
        questions.map((q) => ({ ...q })),
        false,
      );
    });
    container
      .querySelector("#nq-review-last")
      ?.addEventListener("click", () => {
        openQuizModal(
          questions.map((q) => ({ ...q })),
          true,
          true,
        );
      });
    container
      .querySelector("#nq-review-mistakes")
      ?.addEventListener("click", () => startFromMistakes(true));
    container
      .querySelector("#nq-retake-mistakes")
      ?.addEventListener("click", () => startFromMistakes(false));
    container
      .querySelector("#nq-review-flags")
      ?.addEventListener("click", () => startFromFlags());
    container
      .querySelector("#nq-preview-admin")
      ?.addEventListener("click", () => {
        openQuizModal(
          questions.map((q) => ({ ...q })),
          true,
        );
      });

    container
      .querySelector("#nq-start-written")
      ?.addEventListener("click", () => openFlashModal());

    if (isAdmin) {
      attachAdminModals();
      container
        .querySelector("#nq-add-raw")
        ?.addEventListener("click", () => window._nqOpenRawModal());
      container
        .querySelector("#nq-manage")
        ?.addEventListener("click", () => window._nqOpenManageModal());
      container
        .querySelector("#nq-add-written")
        ?.addEventListener("click", () => window._nqOpenWrittenRawModal());
      container
        .querySelector("#nq-manage-written")
        ?.addEventListener("click", () => window._nqOpenWrittenManageModal());
    }
  }

  await loadQuestions();
  await loadWrittenCards();
  await loadFlaggedHashes();
  await refreshCounts();
  renderShell();

  return () => {
    window._nqCloseQuiz?.();
    closeFlashModal();
    document.getElementById("nq-raw-modal")?.remove();
    document.getElementById("nq-manage-modal")?.remove();
    document.getElementById("nq-edit-modal")?.remove();
    document.getElementById("nq-written-raw-modal")?.remove();
    document.getElementById("nq-written-manage-modal")?.remove();
    document.getElementById("nq-written-edit-modal")?.remove();
    document.getElementById("nq-flash-overlay")?.remove();
  };
}

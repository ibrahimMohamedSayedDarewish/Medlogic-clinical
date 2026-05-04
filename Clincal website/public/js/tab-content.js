/* js/tab-content.js — Content Tab (v2.2) — Added YouTube Videos */
import {
  collection,
  getDocs,
  addDoc,
  deleteDoc,
  doc,
  updateDoc,
  serverTimestamp,
  query,
  orderBy,
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

// ── Section Definitions ───────────────────────────────────────────────────────
const SECTIONS = [
  {
    key: "videos",
    icon: "fab fa-youtube",
    color: "#ef4444",
    bgLight: "linear-gradient(135deg,#fee2e2,#fecaca)",
    bgDark: "linear-gradient(135deg,#7f1d1d,#991b1b)",
    labelAr: "فيديوهات",
    labelEn: "Videos",
    type: "video",
  },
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
  },
  {
    key: "quiz",
    icon: "fas fa-external-link-alt",
    color: "#0284c7",
    bgLight: "linear-gradient(135deg,#e0f2fe,#bae6fd)",
    bgDark: "linear-gradient(135deg,#0c4a6e,#075985)",
    labelAr: "كويز",
    labelEn: "Quiz",
    type: "link",
  },
  {
    key: "books",
    icon: "fas fa-book-open",
    color: "#059669",
    bgLight: "linear-gradient(135deg,#ecfdf5,#d1fae5)",
    bgDark: "linear-gradient(135deg,#064e3b,#065f46)",
    labelAr: "كتب خارجية",
    labelEn: "External Books",
    type: "link",
  },
];

// ── Helpers ───────────────────────────────────────────────────────────────────
function getLang() {
  return (document.documentElement.getAttribute("lang") || "ar") === "ar"
    ? "ar"
    : "en";
}
function t(ar, en) {
  return getLang() === "ar" ? ar : en;
}
function progressKey(lectureId, recordId) {
  return `rec_progress_${lectureId}_${recordId}`;
}
function safeToast(msg, type) {
  if (window.showToast) window.showToast(msg, type);
  else console.log(`Toast: ${msg} (${type})`);
}

function convertToEmbedUrl(url) {
  let videoId = "";
  try {
    if (url.includes("youtu.be/"))
      videoId = url.split("youtu.be/")[1].split("?")[0].split("&")[0];
    else if (url.includes("watch?v="))
      videoId = url.split("watch?v=")[1].split("&")[0];
    else if (url.includes("embed/"))
      videoId = url.split("embed/")[1].split("?")[0].split("&")[0];
    else if (url.includes("v=")) videoId = url.split("v=")[1].split("&")[0];
    if (videoId)
      return `https://www.youtube.com/embed/${videoId}?rel=0&modestbranding=1`;
    return url;
  } catch (e) {
    return url;
  }
}

/** Google Drive "share" / view links are HTML pages — <audio> needs a uc stream URL. */
function extractGoogleDriveFileId(url) {
  if (!url || typeof url !== "string") return null;
  const u = url.trim();
  const fileD = u.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileD) return fileD[1];
  const ucId = u.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (ucId && /drive\.google\.com|docs\.google\.com/i.test(u)) return ucId[1];
  return null;
}

function normalizeHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  let u = rawUrl.trim();
  if (!u) return null;
  if (u.startsWith("http://")) u = "https://" + u.slice(7);
  return u;
}

/** Dropbox preview links must use dl=1 for direct file bytes. */
function fixDropboxDirectLink(u) {
  if (!u || !/dropbox\.com/i.test(u)) return u;
  if (/[?&]dl=0(?:&|$)/.test(u))
    return u.replace(/([?&])dl=0(?=&|$)/, "$1dl=1");
  if (!/[?&]dl=/.test(u)) return u + (u.includes("?") ? "&" : "?") + "dl=1";
  return u;
}

/** Whether admin can save this URL as a record (Drive file link, direct HTTPS, etc.). */
function canSaveAudioRecordUrl(rawUrl) {
  const u = normalizeHttpUrl(rawUrl);
  if (!u) return false;
  if (/youtube\.com|youtu\.be/i.test(u)) return false;
  if (/drive\.google\.com|docs\.google\.com/i.test(u))
    return !!extractGoogleDriveFileId(u);
  return /^https:\/\//i.test(u);
}

/** Minimal escaping for text inside HTML attributes. */
function escapeHtmlAttr(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");
}

// ── Main initTab ──────────────────────────────────────────────────────────────
export async function initTab(container, props) {
  const { lectureId, moduleId, userRole, db } = props;
  const isAdmin = userRole === "admin" || userRole === "superadmin";
  const colBase = `${moduleId}_lectures/${lectureId}`;

  // Fetch data for all sections
  const data = {};
  await Promise.all(
    SECTIONS.map(async (sec) => {
      try {
        const q = query(
          collection(db, `${colBase}/content_${sec.key}`),
          orderBy("addedAt", "desc"),
        );
        const snap = await getDocs(q);
        data[sec.key] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      } catch (e) {
        console.error(`Error fetching ${sec.key}:`, e);
        data[sec.key] = [];
      }
    }),
  );

  // Render Shell
  container.innerHTML = `
    <div class="ct-wrapper" id="ct-wrapper">
        <nav class="ct-section-nav" id="ct-section-nav">
            ${SECTIONS.map(
              (sec, i) => `
            <button class="ct-pill ${i === 0 ? "active" : ""}" data-section="${sec.key}" id="ct-pill-${sec.key}">
                <span class="ct-pill-icon" style="background:${sec.bgLight};color:${sec.color}">
                    <i class="${sec.icon}"></i>
                </span>
                <span class="ct-pill-label">
                    <span class="ct-pill-ar">${sec.labelAr}</span>
                    <span class="ct-pill-en">${sec.labelEn}</span>
                </span>
                <span class="ct-pill-count ${data[sec.key].length === 0 ? "empty" : ""}">${data[sec.key].length}</span>
            </button>`,
            ).join("")}
        </nav>

        <div class="ct-panes" id="ct-panes">
            ${SECTIONS.map(
              (sec, i) => `
            <div class="ct-pane ${i === 0 ? "active" : ""}" id="ct-pane-${sec.key}" data-section="${sec.key}">
                ${isAdmin ? renderAdminBar(sec) : ""}
                <div class="ct-items-list" id="ct-items-${sec.key}">
                    ${renderItems(sec, data[sec.key], isAdmin, lectureId)}
                </div>
            </div>`,
            ).join("")}
        </div>
    </div>`;

  // Pill switching
  container.querySelectorAll(".ct-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      const key = pill.dataset.section;
      container
        .querySelectorAll(".ct-pill")
        .forEach((p) => p.classList.remove("active"));
      container
        .querySelectorAll(".ct-pane")
        .forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      const targetPane = container.querySelector(`#ct-pane-${key}`);
      if (targetPane) targetPane.classList.add("active");
    });
  });

  // Admin Add Logic
  if (isAdmin) {
    SECTIONS.forEach((sec) => {
      const addBtn = container.querySelector(`#ct-add-btn-${sec.key}`);
      const titleInput = container.querySelector(`#ct-title-${sec.key}`);
      const urlInput = container.querySelector(`#ct-url-${sec.key}`);
      if (!addBtn) return;

      addBtn.addEventListener("click", async () => {
        const title = titleInput.value.trim();
        const url = urlInput.value.trim();
        if (!title || !url) {
          safeToast(t("أدخل العنوان والرابط", "Enter title and URL"), "error");
          return;
        }

        addBtn.disabled = true;
        const originalHTML = addBtn.innerHTML;
        addBtn.innerHTML = `<i class="fas fa-spinner fa-spin"></i>`;

        try {
          const payload = { title, url, addedAt: serverTimestamp() };
          if (sec.key === "videos") {
            payload.isMain = false;
            payload.notes = "";
          }
          if (sec.key === "records" && !canSaveAudioRecordUrl(url)) {
            safeToast(
              t(
                "رابط غير صالح. استخدم رابط ملف Google Drive (أي شخص لديه الرابط)، أو رابط MP3/M4A مباشر (ليس YouTube).",
                "Invalid link. Use a Google Drive file share URL (“Anyone with the link”), or a direct MP3/M4A URL (not YouTube).",
              ),
              "error",
            );
            addBtn.disabled = false;
            addBtn.innerHTML = originalHTML;
            return;
          }

          const newDoc = await addDoc(
            collection(db, `${colBase}/content_${sec.key}`),
            payload,
          );
          data[sec.key].unshift({ id: newDoc.id, ...payload }); // Add to top for desc order preview

          titleInput.value = "";
          urlInput.value = "";
          refreshList(container, sec, data, isAdmin, lectureId, db, colBase);
          updatePillCount(container, sec.key, data[sec.key].length);
          safeToast(t("تمت الإضافة ✅", "Added ✅"), "success");
        } catch (e) {
          console.error(e);
          safeToast(t("خطأ في الإضافة", "Failed to add"), "error");
        }
        addBtn.disabled = false;
        addBtn.innerHTML = originalHTML;
      });
    });
  }

  // Initial Bindings
  SECTIONS.forEach((sec) => {
    bindAllButtons(container, sec, data, colBase, isAdmin, lectureId, db);
  });

  return null;
}

// ── Render Helpers ─────────────────────────────────────────────────────────────
function renderAdminBar(sec) {
  const placeholderUrl =
    sec.key === "videos"
      ? "رابط YouTube "
      : sec.key === "records"
        ? "DropBox Link"
        : "";
  return `
    <div class="ct-admin-bar">
        <div class="ct-admin-bar-icon" style="background:${sec.bgLight};color:${sec.color}">
            <i class="${sec.icon}"></i>
        </div>
        <input id="ct-title-${sec.key}" class="ct-admin-input" placeholder="${sec.labelAr} — العنوان / Title" />
        <input id="ct-url-${sec.key}" class="ct-admin-input ct-url-input" placeholder="${placeholderUrl}" />
        <button id="ct-add-btn-${sec.key}" class="ct-admin-add-btn" style="background:${sec.color}">
            <i class="fas fa-plus"></i> ${getLang() === "ar" ? "إضافة" : "Add"}
        </button>
    </div>`;
}

function renderItems(sec, items, isAdmin, lectureId) {
  if (!items || items.length === 0) {
    return `
        <div class="ct-empty">
            <div class="ct-empty-icon" style="background:${sec.bgLight};color:${sec.color}">
                <i class="${sec.icon}"></i>
            </div>
            <p class="ct-empty-ar">لا يوجد ${sec.labelAr} بعد</p>
            <p class="ct-empty-en">No ${sec.labelEn} yet</p>
        </div>`;
  }

  if (sec.key === "videos") {
    const mainVid = items.find((v) => v.isMain);
    return `
            ${mainVid ? renderMainVideoHero(mainVid) : ""}
            <div class="ct-items-list">
                ${items.map((v) => renderVideoCard(v, sec, isAdmin)).join("")}
            </div>
        `;
  }

  if (sec.type === "audio")
    return items
      .map((item) => renderAudioCard(item, sec, isAdmin, lectureId))
      .join("");
  return items.map((item) => renderLinkCard(item, sec, isAdmin)).join("");
}

function renderMainVideoHero(video) {
  const embedUrl = convertToEmbedUrl(video.url);
  const noteHtml = video.notes
    ? `
        <div class="ct-video-notes-alert">
            <i class="fas fa-sticky-note"></i>
            <div class="ct-video-notes-content">
                <span class="ct-video-notes-title" data-i18n="videoNotes">ملاحظات الفيديو</span>
                <div class="ct-video-notes-text">${video.notes}</div>
            </div>
        </div>`
    : "";

  return `
    <div class="ct-video-hero-pane">
        <div class="ct-video-hero">
            <iframe src="${embedUrl}" allowfullscreen></iframe>
        </div>
        ${noteHtml}
    </div>`;
}

function renderVideoCard(item, sec, isAdmin) {
  const hasNote = !!item.notes;
  return `
    <div class="ct-item-card" id="ct-card-${item.id}">
        <div class="ct-item-left">
            <div class="ct-item-icon" style="background:${sec.bgLight};color:${sec.color}">
                <i class="fab fa-youtube"></i>
            </div>
            <div class="ct-item-info">
                <div class="ct-item-title">${item.isMain ? `<i class="fas fa-star" style="color:#eab308;margin-left:5px;"></i>` : ""}${item.title}</div>
                <div class="ct-item-meta">${item.url}</div>
            </div>
        </div>
        <div class="ct-item-actions">
            ${
              isAdmin
                ? `
                <button class="ct-delete-btn ct-btn-star ${item.isMain ? "active" : ""}" data-id="${item.id}" title="رئيسي">
                    <i class="fas fa-star"></i>
                </button>
                <button class="ct-delete-btn ct-btn-note ${hasNote ? "active" : ""}" data-id="${item.id}" title="ملاحظة">
                    <i class="fas fa-sticky-note"></i>
                </button>
                <button class="ct-delete-btn" data-id="${item.id}" data-section="videos" title="حذف">
                    <i class="fas fa-trash-alt"></i>
                </button>
            `
                : hasNote
                  ? `
                <button class="ct-delete-btn ct-btn-note active" data-id="${item.id}" title="ملاحظة">
                    <i class="fas fa-sticky-note"></i>
                </button>
            `
                  : ""
            }
            <a href="${item.url}" target="_blank" class="ct-open-btn" style="background:${sec.bgLight};color:${sec.color}">
                <i class="fas fa-external-link-alt"></i>
            </a>
        </div>
    </div>`;
}

// ... Audio/Link card renders (Same as before) ...
function renderLinkCard(item, sec, isAdmin) {
  return `
    <div class="ct-item-card" id="ct-card-${item.id}">
        <div class="ct-item-left">
            <div class="ct-item-icon" style="background:${sec.bgLight};color:${sec.color}"> <i class="${sec.icon}"></i> </div>
            <div class="ct-item-info">
                <div class="ct-item-title">${item.title}</div>
                <div class="ct-item-meta">${item.url}</div>
            </div>
        </div>
        <div class="ct-item-actions">
            <a href="${item.url}" target="_blank" class="ct-open-btn" style="background:${sec.bgLight};color:${sec.color}">
                <i class="fas fa-external-link-alt"></i>
                <span class="ct-open-ar">فتح</span> <span class="ct-open-en">Open</span>
            </a>
            ${isAdmin ? `<button class="ct-delete-btn" data-id="${item.id}" data-section="${sec.key}"><i class="fas fa-trash-alt"></i></button>` : ""}
        </div>
    </div>`;
}

function renderAudioCard(item, sec, isAdmin, lectureId) {
  const raw = normalizeHttpUrl(item.url) || "";
  const driveId = extractGoogleDriveFileId(raw);

  const header = `
        <div class="ct-audio-header">
            <div class="ct-audio-icon"> <i class="fas fa-microphone"></i> </div>
            <div class="ct-audio-title-wrap">
                <div class="ct-audio-title">${item.title}</div>
                <div class="ct-audio-subtitle">
                    ${
                      driveId
                        ? `<span class="ct-audio-ar">ملف Google Drive</span><span class="ct-audio-en">Google Drive file</span>`
                        : `<span class="ct-audio-ar">ريكورد صوتي</span><span class="ct-audio-en">Audio record</span>`
                    }
                </div>
            </div>
            ${isAdmin ? `<button class="ct-delete-btn ct-delete-audio" data-id="${item.id}" data-section="${sec.key}"><i class="fas fa-trash-alt"></i></button>` : ""}
        </div>`;

  if (driveId) {
    const previewUrl = `https://drive.google.com/file/d/${encodeURIComponent(driveId)}/preview`;
    const viewUrl = `https://drive.google.com/file/d/${encodeURIComponent(driveId)}/view`;
    return `
    <div class="ct-audio-card ct-audio-card--drive" id="ct-card-${item.id}">
        ${header}
        <div class="ct-drive-audio-body">
            <p class="ct-drive-audio-hint">
                <span class="ct-drive-hint-ar"></span>
                <span class="ct-drive-hint-en"></span>
            </p>
            <div class="ct-drive-audio-frame-wrap">
                <iframe class="ct-drive-audio-frame"
                    src="${previewUrl}"
                    title="${escapeHtmlAttr(item.title)}"
                    allow="autoplay *; fullscreen *; encrypted-media *"
                    loading="lazy"
                    referrerpolicy="no-referrer-when-downgrade"></iframe>
            </div>
            <a href="${viewUrl}" target="_blank" rel="noopener noreferrer" class="ct-drive-open-tab">
                <i class="fab fa-google-drive"></i>
                <span class="ct-open-ar">فتح في Google Drive</span>
                <span class="ct-open-en">Open in Google Drive (new tab)</span>
            </a>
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
                <div class="ct-progress-bar-track" id="ct-track-${item.id}">
                    <div class="ct-progress-bar-fill" id="ct-fill-${item.id}"></div>
                    <input type="range" class="ct-seek-range" id="ct-seek-${item.id}" step="0.1" value="0" min="0" max="100"/>
                </div>
            </div>
            <div class="ct-speed-group">
                ${[0.75, 1, 1.25, 1.5, 2].map((s) => `<button class="ct-speed-btn ${s === 1 ? "active" : ""}" data-speed="${s}" data-audio="${item.id}">${s}×</button>`).join("")}
            </div>
        </div>
        <div class="ct-saved-badge" id="ct-saved-${item.id}" style="display:none;"> <i class="fas fa-bookmark"></i> <span class="ct-badge-ar">تم حفظ تقدمك</span> <span class="ct-badge-en">Progress saved</span> </div>
    </div>`;
}

// ── Interaction Bindings ───────────────────────────────────────────────────────
function bindAllButtons(container, sec, data, colBase, isAdmin, lectureId, db) {
  if (isAdmin) {
    // Generic Delete
    container
      .querySelectorAll(`.ct-delete-btn[data-section="${sec.key}"]`)
      .forEach((btn) => {
        btn.onclick = async () => {
          if (!confirm(t("هل تريد الحذف؟", "Delete?"))) return;
          try {
            await deleteDoc(
              doc(db, `${colBase}/content_${sec.key}`, btn.dataset.id),
            );
            data[sec.key] = data[sec.key].filter(
              (i) => i.id !== btn.dataset.id,
            );
            refreshList(container, sec, data, isAdmin, lectureId, db, colBase);
            updatePillCount(container, sec.key, data[sec.key].length);
            safeToast(t("تم الحذف", "Deleted"), "success");
          } catch (e) {
            safeToast("Error", "error");
          }
        };
      });

    // Video Specific: Star (Main)
    if (sec.key === "videos") {
      container.querySelectorAll(`.ct-btn-star`).forEach((btn) => {
        btn.onclick = () =>
          toggleMainVideo(
            btn.dataset.id,
            container,
            sec,
            data,
            colBase,
            isAdmin,
            lectureId,
            db,
          );
      });
      container.querySelectorAll(`.ct-btn-note`).forEach((btn) => {
        btn.onclick = () =>
          openNoteModal(
            btn.dataset.id,
            container,
            sec,
            data,
            colBase,
            isAdmin,
            lectureId,
            db,
          );
      });
    }
  } else {
    // Student: View Note
    if (sec.key === "videos") {
      container.querySelectorAll(`.ct-btn-note`).forEach((btn) => {
        btn.onclick = () =>
          openNoteModal(
            btn.dataset.id,
            container,
            sec,
            data,
            colBase,
            isAdmin,
            lectureId,
            db,
          );
      });
    }
  }

  if (sec.type === "audio") {
    data[sec.key].forEach((item) =>
      setupAudioPlayer(item, lectureId, container),
    );
  }
}

async function toggleMainVideo(
  id,
  container,
  sec,
  data,
  colBase,
  isAdmin,
  lectureId,
  db,
) {
  const item = data[sec.key].find((v) => v.id === id);
  const newStatus = !item.isMain;

  try {
    // If turning on, turn off all others
    if (newStatus) {
      await Promise.all(
        data[sec.key]
          .filter((v) => v.isMain)
          .map((v) =>
            updateDoc(doc(db, `${colBase}/content_videos`, v.id), {
              isMain: false,
            }),
          ),
      );
      data[sec.key].forEach((v) => (v.isMain = false));
    }
    await updateDoc(doc(db, `${colBase}/content_videos`, id), {
      isMain: newStatus,
    });
    item.isMain = newStatus;
    refreshList(container, sec, data, isAdmin, lectureId, db, colBase);
  } catch (e) {
    safeToast("Error", "error");
  }
}

function openNoteModal(
  id,
  container,
  sec,
  data,
  colBase,
  isAdmin,
  lectureId,
  db,
) {
  const item = data[sec.key].find((v) => v.id === id);
  const modal = document.getElementById("ct-note-modal");
  const textarea = document.getElementById("ct-note-textarea");
  const viewText = document.getElementById("ct-note-view-text");
  const saveBtn = document.getElementById("ct-note-save");
  const cancelBtn = document.getElementById("ct-note-cancel");
  const closeBtn = document.getElementById("ct-modal-close");

  if (!modal) return;
  modal.style.display = "flex";

  if (isAdmin) {
    textarea.style.display = "block";
    viewText.style.display = "none";
    saveBtn.style.display = "block";
    textarea.value = item.notes || "";
  } else {
    textarea.style.display = "none";
    viewText.style.display = "block";
    saveBtn.style.display = "none";
    viewText.innerText =
      item.notes || (getLang() === "ar" ? "لا توجد ملاحظات" : "No notes");
  }

  const close = () => {
    modal.style.display = "none";
  };
  closeBtn.onclick = close;
  cancelBtn.onclick = close;

  saveBtn.onclick = async () => {
    const val = textarea.value.trim();
    saveBtn.disabled = true;
    try {
      await updateDoc(doc(db, `${colBase}/content_videos`, id), { notes: val });
      item.notes = val;
      close();
      refreshList(container, sec, data, isAdmin, lectureId, db, colBase);
      safeToast(t("تم الحفظ", "Saved"), "success");
    } catch (e) {
      safeToast("Error", "error");
    }
    saveBtn.disabled = false;
  };
}

function refreshList(container, sec, data, isAdmin, lectureId, db, colBase) {
  const listEl = container.querySelector(`#ct-items-${sec.key}`);
  if (listEl) {
    listEl.innerHTML = renderItems(sec, data[sec.key], isAdmin, lectureId);
    bindAllButtons(container, sec, data, colBase, isAdmin, lectureId, db);
  }
}

// ── Audio Player Core (Same as before) ──────────────────────────────────────────
function setupAudioPlayer(item, lectureId, container) {
  const audio = container.querySelector(`#ct-audio-${item.id}`);
  const playBtn = container.querySelector(`#ct-play-${item.id}`);
  const seekEl = container.querySelector(`#ct-seek-${item.id}`);
  const fillEl = container.querySelector(`#ct-fill-${item.id}`);
  const curEl = container.querySelector(`#ct-cur-${item.id}`);
  const durEl = container.querySelector(`#ct-dur-${item.id}`);
  const savedBadge = container.querySelector(`#ct-saved-${item.id}`);

  if (!audio || !playBtn) return;

  const raw = normalizeHttpUrl(item.url);
  if (!raw) {
    playBtn.disabled = true;
    playBtn.classList.add("ct-play-btn--disabled");
    playBtn.title = t("رابط غير صالح", "Invalid audio link");
    if (durEl) durEl.textContent = "—";
    return;
  }
  if (/youtube\.com|youtu\.be/i.test(raw)) {
    playBtn.disabled = true;
    playBtn.classList.add("ct-play-btn--disabled");
    playBtn.title = t(
      "YouTube لا يعمل في مشغل الصوت",
      "YouTube is not supported in the audio player",
    );
    if (durEl) durEl.textContent = "—";
    return;
  }

  audio.innerHTML = "";
  audio.src = fixDropboxDirectLink(raw);
  audio.load();

  const pKey = progressKey(lectureId, item.id);
  const savedTime = parseFloat(localStorage.getItem(pKey) || "0");

  const playbackErrorMsg = () =>
    t(
      "تعذّر تشغيل الملف من الرابط المباشر. جرّب رابط MP3/M4A مباشر (مثل Firebase Storage)، أو استخدم رابط ملف Google Drive ليُعرض داخل مشغل Drive.",
      "Could not play this direct link. Try a true MP3/M4A URL (e.g. Firebase Storage), or use a Google Drive file link so the Drive player is used instead.",
    );

  audio.onerror = () => {
    playBtn.disabled = true;
    playBtn.classList.add("ct-play-btn--disabled");
    playBtn.classList.remove("playing");
    const icon = playBtn.querySelector("i");
    if (icon) icon.className = "fas fa-play";
    safeToast(playbackErrorMsg(), "error");
  };

  audio.onloadedmetadata = () => {
    durEl.textContent = formatTime(audio.duration);
    if (savedTime > 0 && savedTime < audio.duration - 2) {
      audio.currentTime = savedTime;
      if (savedBadge) savedBadge.style.display = "flex";
    }
    if (seekEl) seekEl.max = audio.duration;
  };
  playBtn.onclick = async () => {
    if (audio.paused) {
      try {
        await audio.play();
        playBtn.querySelector("i").className = "fas fa-pause";
        playBtn.classList.add("playing");
      } catch (err) {
        safeToast(playbackErrorMsg(), "error");
      }
    } else {
      audio.pause();
      playBtn.querySelector("i").className = "fas fa-play";
      playBtn.classList.remove("playing");
    }
  };
  audio.ontimeupdate = () => {
    const pct = (audio.currentTime / audio.duration) * 100 || 0;
    if (fillEl) fillEl.style.width = `${pct}%`;
    if (seekEl) seekEl.value = audio.currentTime;
    if (curEl) curEl.textContent = formatTime(audio.currentTime);
  };
  if (seekEl)
    seekEl.oninput = () => {
      audio.currentTime = parseFloat(seekEl.value);
    };

  let saveInterval = null;
  audio.onplay = () => {
    saveInterval = setInterval(() => {
      if (audio.currentTime > 0) {
        localStorage.setItem(pKey, audio.currentTime.toString());
        if (savedBadge) savedBadge.style.display = "flex";
      }
    }, 5000);
  };
  audio.onpause = () => {
    clearInterval(saveInterval);
    if (audio.currentTime > 0)
      localStorage.setItem(pKey, audio.currentTime.toString());
  };

  container
    .querySelectorAll(`.ct-speed-btn[data-audio="${item.id}"]`)
    .forEach((btn) => {
      btn.onclick = () => {
        audio.playbackRate = parseFloat(btn.dataset.speed);
        container
          .querySelectorAll(`.ct-speed-btn[data-audio="${item.id}"]`)
          .forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
      };
    });
}

function formatTime(seconds) {
  if (isNaN(seconds) || !isFinite(seconds)) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60)
    .toString()
    .padStart(2, "0");
  return `${m}:${s}`;
}
function updatePillCount(container, key, count) {
  const badge = container.querySelector(`#ct-pill-${key} .ct-pill-count`);
  if (badge) {
    badge.textContent = count;
    badge.classList.toggle("empty", count === 0);
  }
}

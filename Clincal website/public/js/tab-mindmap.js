/* js/tab-mindmap.js — Mindmap Tab v2.2 — Hero + Iframe Support */
import { db } from "./firebase-init.js";
import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

export async function initTab(container, props) {
  const { lectureId, moduleId, userRole } = props;
  const isAdmin = userRole === "admin" || userRole === "superadmin";
  const mmDocRef = doc(
    db,
    `${moduleId}_lectures/${lectureId}/mindmap`,
    "image",
  );

  let mmData = null;
  try {
    const snap = await getDoc(mmDocRef);
    if (snap.exists()) mmData = snap.data();
  } catch (e) {}

  const render = () => {
    container.innerHTML = `
        <div class="mindmap-container">
            ${mmData ? renderHero(mmData) : renderEmpty()}
            ${isAdmin ? renderAdminBar(mmData) : ""}
        </div>`;
    bindActions();
  };

  const renderHero = (data) => `
    <div class="mindmap-hero">
        <div class="mm-hero-icon"><i class="fas fa-brain"></i></div>
        <div class="mm-hero-content">
            <h3>  Mindmap</h3>
            <p>  المايند ماب لهذه المحاضرة متاحة .</p>
        </div>
        <button class="mm-main-btn" id="mm-open-btn">
            <i class="fas fa-expand-arrows-alt"></i> فتح المايند ماب
        </button>
    </div>`;

  const renderEmpty = () => `
    <div class="mindmap-hero" style="opacity: 0.7; filter: grayscale(1);">
        <div class="mm-hero-icon" style="background: #94a3b8;"><i class="fas fa-project-diagram"></i></div>
        <div class="mm-hero-content">
            <h3>لا توجد مايند ماب بعد</h3>
            <p></p>
        </div>
    </div>`;

  const renderAdminBar = (data) => `
    <div class="notes-admin-zone mm-admin-panel">
        <h4 class="mm-admin-title">للعاملين فيها فقط (أدمن)</h4>
        <div class="mm-admin-rows">
            <div class="mm-admin-row">
                <input type="text" id="mm-img-url" class="notes-title-input" placeholder="رابط صورة مباشر (Direct Image URL)" value="${data?.url && !data.isEmbed ? data.url : ""}" />
                <button type="button" class="notes-save-btn" id="mm-save-img">حفظ </button>
            </div>
            <div class="mm-admin-row mm-admin-row--stack">
                <textarea id="mm-embed-code" class="notes-title-input" rows="4" placeholder="مكان لابراهيم بس ">${data?.url && data.isEmbed ? data.url : ""}</textarea>
                <button type="button" class="notes-save-btn" id="mm-save-embed">حفظ  </button>
            </div>
            ${data ? `<button type="button" class="notes-btn danger mm-admin-delete" id="mm-delete-all">حذف الحالية / Delete</button>` : ""}
        </div>
    </div>`;

  const bindActions = () => {
    container.querySelector("#mm-open-btn")?.addEventListener("click", () => {
      const modal = document.getElementById("mm-modal");
      const viewport = document.getElementById("mm-modal-viewport");
      const img = document.getElementById("mm-modal-img");
      const download = document.getElementById("mm-modal-download");

      if (!mmData || !modal) return;

      if (mmData.isEmbed) {
        img.style.display = "none";
        viewport.innerHTML = mmData.url; // Inject iframe
        const iframe = viewport.querySelector("iframe");
        if (iframe) {
          iframe.style.width = "100%";
          iframe.style.height = "100%";
          iframe.style.borderRadius = "12px";
        }
        download.style.display = "none";
      } else {
        viewport.innerHTML = "";
        viewport.appendChild(img);
        img.style.display = "block";
        img.src = mmData.url;
        download.style.display = "flex";
        download.href = mmData.url;
      }

      modal.style.display = "flex";

      // Re-setup modal scale logic
      let scale = 1;
      const updateScale = () => {
        if (!mmData.isEmbed) img.style.transform = `scale(${scale})`;
      };
      document.getElementById("mm-modal-zoom-in").onclick = () => {
        if (!mmData.isEmbed) {
          scale += 0.25;
          updateScale();
        }
      };
      document.getElementById("mm-modal-zoom-out").onclick = () => {
        if (!mmData.isEmbed && scale > 0.25) {
          scale -= 0.25;
          updateScale();
        }
      };
      document.getElementById("mm-modal-reset").onclick = () => {
        scale = 1;
        updateScale();
      };
      document.getElementById("mm-modal-close-btn").onclick = () => {
        modal.style.display = "none";
        viewport.innerHTML = "";
      };
    });

    if (isAdmin) {
      const save = async (url, isEmbed) => {
        if (!url) return;
        try {
          await setDoc(mmDocRef, {
            url,
            isEmbed,
            uploadedAt: new Date().toISOString(),
          });
          mmData = { url, isEmbed };
          render();
          if (window.showToast) window.showToast("تم الحفظ ✅", "success");
        } catch (e) {
          console.error(e);
        }
      };

      container
        .querySelector("#mm-save-img")
        ?.addEventListener("click", () =>
          save(container.querySelector("#mm-img-url").value, false),
        );
      container
        .querySelector("#mm-save-embed")
        ?.addEventListener("click", () =>
          save(container.querySelector("#mm-embed-code").value, true),
        );
      container
        .querySelector("#mm-delete-all")
        ?.addEventListener("click", async () => {
          if (!confirm("Delete?")) return;
          await deleteDoc(mmDocRef);
          mmData = null;
          render();
        });
    }
  };

  render();
  return null;
}

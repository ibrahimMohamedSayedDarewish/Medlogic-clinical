/* js/tab-notes.js — Shared Sticky Notes v3.1 */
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

export async function initTab(container, props) {
  const { lectureId, moduleId, userRole, db } = props;
  const isAdmin = userRole === "admin" || userRole === "superadmin";
  const colBase = `${moduleId}_lectures/${lectureId}`;
  const colPath = `${colBase}/content_notes`;

  let notesData = [];
  let editingId = null;

  // Load Notes
  const loadNotes = async () => {
    try {
      const q = query(collection(db, colPath), orderBy("addedAt", "desc"));
      const snap = await getDocs(q);
      notesData = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      render();
    } catch (e) {
      console.error(e);
    }
  };

  const render = () => {
    container.innerHTML = `
        <div class="notes-container">
            ${isAdmin ? renderAdminEditor() : ""}
            <div class="sticky-note-grid" id="sticky-grid">
                ${renderNotesList()}
            </div>
        </div>`;

    if (isAdmin) setupEditorToolbar();
    bindActions();
  };

  const renderAdminEditor = () => `
    <div class="notes-admin-zone" id="notes-admin-zone">
        <div class="notes-admin-header">
            <i class="fas fa-pen-nib"></i>
            <h3 id="editor-action-title">${editingId ? " Edit Note" : "    New Note"}</h3>
        </div>
        <input type="text" id="note-title" class="notes-title-input" placeholder="  Note Title" />
        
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
                    <option value="3">Normal</option>
                    <option value="5">Large</option>
                    <option value="6">Title</option>
                </select>
            </div>
            <div class="notes-toolbar-group">
                <button class="notes-btn" id="btn-text-color"><i class="fas fa-font"></i></button>
                <div class="color-picker-dropdown" id="dropdown-text-color"></div>
                <button class="notes-btn" id="btn-bg-color"><i class="fas fa-highlighter"></i></button>
                <div class="color-picker-dropdown" id="dropdown-bg-color"></div>
                <button class="notes-btn" id="btn-table-trigger"><i class="fas fa-table"></i></button>
                <div class="table-picker-dropdown" id="dropdown-table-picker">
                    <div class="table-picker-status" id="table-status-text">1 x 1</div>
                    <div class="table-picker-grid" id="table-picker-grid"></div>
                </div>
            </div>
            <div class="notes-toolbar-actions">
                <button class="notes-save-btn" id="notes-post-btn">
                    <i class="fas fa-paper-plane"></i> <span>${editingId ? "تحديث" : "نشر الملاحظة"}</span>
                </button>
                ${editingId ? `<button type="button" class="notes-btn" id="cancel-edit-btn" title="إلغاء"><i class="fas fa-times"></i></button>` : ""}
            </div>
        </div>
        
        <div class="notes-editor-wrapper">
            <div class="notes-editor" id="notes-editor-main" contenteditable="true" spellcheck="false" placeholder="  Content..."></div>
        </div>
    </div>`;

  const renderNotesList = () => {
    if (notesData.length === 0)
      return `<div class="ct-empty" style="grid-column: 1/-1;"><p style="color:var(--text-muted);">لا توجد ملاحظات مضافة بعد.</p></div>`;
    const colors = ["yellow", "blue", "green"];
    return notesData
      .map(
        (n, i) => `
        <div class="ct-sticky-card tint-${colors[i % 3]}" id="card-${n.id}">
            <div class="ct-sticky-header">
                <div class="ct-sticky-title">${n.title || "Note"}</div>
                ${
                  isAdmin
                    ? `
                <div class="ct-sticky-actions">
                    <button class="ct-sticky-btn edit-note" data-id="${n.id}"><i class="fas fa-edit"></i></button>
                    <button class="ct-sticky-btn del del-note" data-id="${n.id}"><i class="fas fa-trash-alt"></i></button>
                </div>`
                    : ""
                }
            </div>
            <div class="ct-sticky-body">${n.content}</div>
            <div class="ct-sticky-footer">${n.addedAt?.toDate ? n.addedAt.toDate().toLocaleDateString() : ""}</div>
        </div>`,
      )
      .join("");
  };

  // ── Editor Logic ──
  const setupEditorToolbar = () => {
    const editor = container.querySelector("#notes-editor-main");
    const format = (cmd, val = null) => {
      editor.focus();
      document.execCommand(cmd, false, val);
    };

    container.querySelectorAll("[data-cmd]").forEach((el) => {
      el.addEventListener(el.tagName === "SELECT" ? "change" : "click", () => {
        format(el.dataset.cmd, el.tagName === "SELECT" ? el.value : null);
      });
    });

    const colorList = [
      "#000",
      "#ef4444",
      "#f59e0b",
      "#10b981",
      "#3b82f6",
      "#8b5cf6",
      "#fffbeb",
      "#eff6ff",
      "#f0fdf4",
    ];
    const setupCP = (btnId, dropId, cmd) => {
      const drop = container.querySelector(dropId);
      colorList.forEach((c) => {
        const s = document.createElement("div");
        s.className = "color-swatch";
        s.style.background = c;
        s.onclick = (e) => {
          e.stopPropagation();
          format(cmd, c);
          drop.style.display = "none";
        };
        drop.appendChild(s);
      });
      container.querySelector(btnId).onclick = (e) => {
        e.stopPropagation();
        const isO = drop.style.display === "grid";
        closeAllPopups();
        if (!isO) drop.style.display = "grid";
      };
    };
    setupCP("#btn-text-color", "#dropdown-text-color", "foreColor");
    setupCP("#btn-bg-color", "#dropdown-bg-color", "hiliteColor");

    // Table Picker
    const tGrid = container.querySelector("#table-picker-grid");
    const tStatus = container.querySelector("#table-status-text");
    for (let r = 1; r <= 6; r++) {
      for (let c = 1; c <= 6; c++) {
        const cell = document.createElement("div");
        cell.className = "grid-cell";
        cell.onmouseover = () => {
          tStatus.innerText = `${r}x${c}`;
          container.querySelectorAll(".grid-cell").forEach((gc, idx) => {
            const gr = Math.floor(idx / 6) + 1,
              gc_ = (idx % 6) + 1;
            gc.classList.toggle("active", gr <= r && gc_ <= c);
          });
        };
        cell.onclick = (e) => {
          e.stopPropagation();
          let h =
            '<table border="1" style="width:100%; border-collapse:collapse;"><tbody>';
          for (let i = 0; i < r; i++) {
            h += "<tr>";
            for (let j = 0; j < c; j++) h += "<td>&nbsp;</td>";
            h += "</tr>";
          }
          h += "</tbody></table><p></p>";
          format("insertHTML", h);
          container.querySelector("#dropdown-table-picker").style.display =
            "none";
        };
        tGrid.appendChild(cell);
      }
    }
    container.querySelector("#btn-table-trigger").onclick = (e) => {
      e.stopPropagation();
      const isO =
        container.querySelector("#dropdown-table-picker").style.display ===
        "flex";
      closeAllPopups();
      if (!isO)
        container.querySelector("#dropdown-table-picker").style.display =
          "flex";
    };
  };

  const bindActions = () => {
    const postBtn = container.querySelector("#notes-post-btn");
    if (postBtn)
      postBtn.onclick = async () => {
        const title = container.querySelector("#note-title").value.trim();
        const content = container
          .querySelector("#notes-editor-main")
          .innerHTML.trim();
        if (!content) return;
        postBtn.disabled = true;
        try {
          if (editingId) {
            await updateDoc(doc(db, colPath, editingId), {
              title,
              content,
              updatedAt: serverTimestamp(),
            });
          } else {
            await addDoc(collection(db, colPath), {
              title,
              content,
              addedAt: serverTimestamp(),
            });
          }
          editingId = null;
          loadNotes();
        } catch (e) {
          console.error(e);
        }
        postBtn.disabled = false;
      };

    container.querySelectorAll(".del-note").forEach(
      (b) =>
        (b.onclick = async () => {
          if (!confirm("Delete note?")) return;
          await deleteDoc(doc(db, colPath, b.dataset.id));
          loadNotes();
        }),
    );

    container.querySelectorAll(".edit-note").forEach(
      (b) =>
        (b.onclick = () => {
          const note = notesData.find((n) => n.id === b.dataset.id);
          if (!note) return;
          editingId = note.id;
          render(); // Rerender to show editor in edit mode
          container.querySelector("#note-title").value = note.title;
          container.querySelector("#notes-editor-main").innerHTML =
            note.content;
          container
            .querySelector("#notes-admin-zone")
            .scrollIntoView({ behavior: "smooth" });
        }),
    );

    container
      .querySelector("#cancel-edit-btn")
      ?.addEventListener("click", () => {
        editingId = null;
        render();
      });
  };

  const closeAllPopups = () => {
    container
      .querySelectorAll(".color-picker-dropdown, .table-picker-dropdown")
      .forEach((d) => (d.style.display = "none"));
  };
  window.onclick = (e) => {
    if (!e.target.closest(".notes-toolbar")) closeAllPopups();
  };

  await loadNotes();
  return null;
}

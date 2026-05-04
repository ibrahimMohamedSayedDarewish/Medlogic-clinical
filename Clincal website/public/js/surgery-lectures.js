/* js/surgery-lectures.js */
import { auth, db } from './firebase-init.js';
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { doc, getDoc, collection, getDocs, setDoc, updateDoc, deleteDoc, addDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const SUPER_ADMINS = [
    "ibrahimmohamed0204@gmail.com",
    "om446334@gmail.com"
];

const CHAPTER_ICONS = {
    "General": "fas fa-stethoscope",
    "Hernia": "fas fa-band-aid",
    "Breast": "fas fa-venus",
    "Thyroid": "fas fa-allergies",
    "Maxillofascial": "fas fa-tooth",
    "Pediatrics surgery": "fas fa-child",
    "Oncology": "fas fa-ribbon"
};

document.addEventListener('DOMContentLoaded', () => {
    
    // Populate weeks
    const weekSelect = document.getElementById('lecture-edit-week');
    if (weekSelect) {
        for (let i = 1; i <= 18; i++) {
            const opt = document.createElement('option');
            opt.value = i.toString();
            opt.innerText = `Week ${i}`;
            weekSelect.appendChild(opt);
        }
    }

    // --- LANGUAGE SETUP ---
    let currentLang = localStorage.getItem('medlogic_lang') || 'ar';
    let translations = {};

    const htmlRoot = document.getElementById('html-root');
    const langToggleBtn = document.getElementById('lang-toggle-btn');
    const langText = document.getElementById('lang-text');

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
        htmlRoot.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
        htmlRoot.setAttribute('lang', lang);
        
        if (langText && translations.langToggle) {
            langText.innerText = translations.langToggle;
        }

        document.querySelectorAll('[data-i18n]').forEach(element => {
            const key = element.getAttribute('data-i18n');
            if (translations[key]) {
                if (element.tagName === 'TITLE') {
                    document.title = translations[key];
                } else if(element.childNodes.length > 0 && element.childNodes[0].nodeType === 3) {
                    element.innerText = translations[key];
                } else {
                    element.innerHTML = translations[key]; 
                }
            }
        });

        localStorage.setItem('medlogic_lang', lang);
    }
    
    window.applyCurrentLanguage = () => applyLanguage(currentLang);
    loadTranslations(currentLang);

    if (langToggleBtn) {
        langToggleBtn.addEventListener('click', () => {
            currentLang = currentLang === 'ar' ? 'en' : 'ar';
            loadTranslations(currentLang);
        });
    }

    // --- AUTHENTICATION & ROLE MANAGEMENT ---
    let userRole = 'student';
    let currentUserData = null;

    onAuthStateChanged(auth, async (user) => {
        if (!user) {
            window.location.href = 'login.html';
            return;
        } 
        
        const userEmail = (user.email || '').toLowerCase();
        
        try {
            const userDoc = await getDoc(doc(db, "users", user.uid));
            if (userDoc.exists()) {
                currentUserData = userDoc.data();
            }
        } catch (error) {}

        if (SUPER_ADMINS.some(admin => admin.toLowerCase() === userEmail)) {
            userRole = 'superadmin';
        } else if (currentUserData && currentUserData.role === 'admin') {
            userRole = 'admin';
        }

        if (userRole === 'admin' || userRole === 'superadmin') {
            const addBtn = document.getElementById('add-lecture-btn');
            if (addBtn) {
                addBtn.style.display = 'flex';
                addBtn.addEventListener('click', () => openEditModal(null));
            }
        }

        await fetchLectures();
    });

    // --- LECTURES CRUDS ---
    let lecturesList = [];
    const lecturesGrid = document.getElementById('lectures-grid');
    const modal = document.getElementById('lecture-edit-modal');
    const closeBtn = document.getElementById('close-lecture-edit-btn');
    const form = document.getElementById('lecture-edit-form');
    
    if (closeBtn) closeBtn.addEventListener('click', () => modal.classList.remove('active'));
    if (modal) modal.addEventListener('click', (e) => { if(e.target === modal) modal.classList.remove('active'); });

    async function fetchLectures() {
        try {
            const snapshot = await getDocs(collection(db, "surgery_lectures"));
            lecturesList = snapshot.docs.map(doc => ({ docId: doc.id, ...doc.data() }));
            
            // Sort by week as generic fallback sorting
            lecturesList.sort((a,b) => parseInt(a.week) - parseInt(b.week));
            
            renderLectures();
        } catch (error) {
            console.error("Error fetching lectures:", error);
            // fallback
            lecturesList = [];
            renderLectures();
        }
    }

    function showToast(message, type = 'success') {
        const container = document.getElementById('toast-container');
        if (!container) return;
        const toast = document.createElement('div');
        toast.className = `custom-toast ${type}`;
        
        const icon = type === 'success' ? '<i class="fas fa-check-circle" style="color:#10b981;font-size:1.2rem;"></i>' : '<i class="fas fa-exclamation-circle" style="color:#ef4444;font-size:1.2rem;"></i>';
        
        toast.innerHTML = `${icon} <span>${message}</span>`;
        container.appendChild(toast);
        
        setTimeout(() => {
            toast.style.animation = 'toastSlideUp 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275) reverse forwards';
            setTimeout(() => toast.remove(), 400);
        }, 3000);
    }

    function renderLectures() {
        lecturesGrid.innerHTML = '';

        if (lecturesList.length === 0) {
            lecturesGrid.innerHTML = '<p style="text-align:center;width:100%;color:var(--text-muted);">No lectures added yet.</p>';
            return;
        }

        lecturesList.forEach(lec => {
            const card = document.createElement('div');
            card.className = 'lecture-card';
            
            const icon = CHAPTER_ICONS[lec.chapter] || 'fas fa-book-medical';

            let titleHtml = `<h3 class="lecture-title">${lec.title}</h3>`;
            
            // Setup title inline edit logic if admin
            if (userRole === 'admin' || userRole === 'superadmin') {
                titleHtml = `
                    <div class="lecture-title-editable" id="title-wrapper-${lec.docId}">
                        <h3 class="lecture-title" style="cursor:pointer;" title="Click to edit Name" id="title-display-${lec.docId}">${lec.title}</h3>
                        <span class="edit-hint">(Press on name to edit)</span>
                    </div>
                `;
            }

            card.innerHTML = `
                ${(userRole === 'admin' || userRole === 'superadmin') ? `
                    <div class="admin-controls">
                        <button class="edit-btn" title="Edit Properties"><i class="fas fa-cog"></i></button>
                        <button class="delete-btn" title="Delete Lecture"><i class="fas fa-trash"></i></button>
                    </div>
                ` : ''}
                
                <div class="lecture-card-content">
                    <div class="lecture-big-icon">
                        <i class="${icon}"></i>
                    </div>
                    
                    <div class="lecture-card-footer" style="padding:0; border:none; background:transparent; margin-bottom: 20px;">
                        <div class="chapter-badge"><span>${lec.chapter}</span></div>
                        <div class="exam-badge"><span>${lec.exam}</span></div>
                        <div class="week-badge"><span>Week ${lec.week}</span></div>
                    </div>
                    
                    ${titleHtml}
                </div>
            `;

            if (userRole === 'admin' || userRole === 'superadmin') {
                const editBtn = card.querySelector('.edit-btn');
                const deleteBtn = card.querySelector('.delete-btn');
                
                editBtn.addEventListener('click', (e) => { e.stopPropagation(); openEditModal(lec); });
                deleteBtn.addEventListener('click', async (e) => {
                    e.stopPropagation();
                    if(confirm(`Delete ${lec.title}?`)) {
                        await deleteDoc(doc(db, "surgery_lectures", lec.docId));
                        await fetchLectures();
                    }
                });

                // Inline editing logic
                const titleDisplay = card.querySelector(`#title-display-${lec.docId}`);
                titleDisplay.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const wrapper = card.querySelector(`#title-wrapper-${lec.docId}`);
                    
                    const input = document.createElement('input');
                    input.type = 'text';
                    input.className = 'lecture-title-input';
                    input.value = lec.title;
                    
                    wrapper.innerHTML = '';
                    wrapper.appendChild(input);
                    input.focus();

                    const saveInline = async () => {
                        const newTitle = input.value.trim();
                        if (newTitle && newTitle !== lec.title) {
                            try {
                                await updateDoc(doc(db, "surgery_lectures", lec.docId), { title: newTitle });
                                lec.title = newTitle;
                                showToast("Title updated successfully!", "success");
                            } catch (error) {
                                console.error("Error updating title:", error);
                                showToast("Error updating title.", "error");
                            }
                        }
                        wrapper.innerHTML = `<h3 class="lecture-title" style="cursor:pointer;" title="Click to edit Name" id="title-display-${lec.docId}">${lec.title}</h3><span class="edit-hint">(Press on name to edit)</span>`;
                        // Re-attach listener
                        wrapper.querySelector('h3').addEventListener('click', (ev) => {
                            ev.stopPropagation();
                            titleDisplay.click(); // Re-trigger closure manually
                        });
                        // Safer to just re-render to attach fresh listeners cleanly
                        renderLectures(); 
                    };

                    input.addEventListener('blur', saveInline);
                    input.addEventListener('keydown', (ev) => {
                        if (ev.key === 'Enter') {
                            input.blur();
                        }
                    });
                });
            }

            lecturesGrid.appendChild(card);

            // Click on card body navigates to lecture detail (but not if clicking admin controls)
            card.addEventListener('click', (e) => {
                if (!e.target.closest('.admin-controls')) {
                    window.location.href = `lecture-details.html?module=surgery&lectureId=${lec.docId}`;
                }
            });
        });
    }

    function openEditModal(lec) {
        const titleSpan = document.getElementById('lecture-modal-title');
        if (lec) {
            titleSpan.innerText = "تعديل محاضرة (Edit Lecture)";
            document.getElementById('lecture-edit-doc-id').value = lec.docId;
            document.getElementById('lecture-edit-title').value = lec.title || '';
            document.getElementById('lecture-edit-chapter').value = lec.chapter || 'General';
            document.getElementById('lecture-edit-exam').value = lec.exam || 'Mid';
            document.getElementById('lecture-edit-week').value = lec.week || '1';
        } else {
            titleSpan.innerText = "إضافة محاضرة (Add Lecture)";
            document.getElementById('lecture-edit-form').reset();
            document.getElementById('lecture-edit-doc-id').value = '';
        }
        modal.classList.add('active');
    }

    if (form) {
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const submitBtn = form.querySelector('button[type="submit"]');
            submitBtn.disabled = true;
            submitBtn.innerText = "Saving...";

            const docId = document.getElementById('lecture-edit-doc-id').value;
            const newData = {
                title: document.getElementById('lecture-edit-title').value.trim(),
                chapter: document.getElementById('lecture-edit-chapter').value,
                exam: document.getElementById('lecture-edit-exam').value,
                week: document.getElementById('lecture-edit-week').value
            };

            try {
                if (docId) {
                    await updateDoc(doc(db, "surgery_lectures", docId), newData);
                } else {
                    await addDoc(collection(db, "surgery_lectures"), newData);
                }
                modal.classList.remove('active');
                await fetchLectures();
                showToast("Lecture saved successfully!", "success");
            } catch (error) {
                console.error("Error saving lecture:", error);
                showToast("Error saving. Please check your permissions.", "error");
            } finally {
                submitBtn.disabled = false;
                submitBtn.innerText = "حفظ (Save)";
            }
        });
    }
});

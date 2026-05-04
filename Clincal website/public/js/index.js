/* js/index.js */

import { auth, db } from './firebase-init.js';
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { doc, getDoc, collection, getDocs, setDoc, updateDoc, deleteDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

// --- SECURITY PROTOCOL: Define Super Admins ---
const SUPER_ADMINS = [
    "ibrahimmohamed0204@gmail.com", // Replace with your actual email
    "om446334@gmail.com" // Add any co-founders here
];

document.addEventListener('DOMContentLoaded', () => {
    
    // --- 1. LANGUAGE & TRANSLATION SETUP ---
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
                } else {
                    element.innerText = translations[key];
                }
            }
        });

        localStorage.setItem('medlogic_lang', lang);
        
        if (typeof updateGreeting === 'function') {
            updateGreeting();
        }
    }
    
    // Expose for theme.js
    window.applyCurrentLanguage = () => applyLanguage(currentLang);

    // Initialize Language
    loadTranslations(currentLang);

    if (langToggleBtn) {
        langToggleBtn.addEventListener('click', () => {
            currentLang = currentLang === 'ar' ? 'en' : 'ar';
            loadTranslations(currentLang);
        });
    }

    // --- 2. FIREBASE AUTHENTICATION & ROLE GUARD ---
    let currentUserData = null;
    let userRole = 'student'; // Default fallback

    function updateGreeting() {
        const headerTitle = document.querySelector('h1[data-i18n="heroTitle"]');
        if (!headerTitle) return;

        let userName = "";
        if (currentUserData && currentUserData.displayName) {
            userName = currentUserData.displayName;
        } else if (auth.currentUser && auth.currentUser.displayName) {
            userName = auth.currentUser.displayName;
        }

        if (!userName) return; // Wait for info if unavailable

        const hour = new Date().getHours();
        const isMorning = hour >= 5 && hour < 17; // Morning rules

        if (currentLang === 'ar') {
            if (isMorning) {
                headerTitle.innerText = `ثبح ثبح يا د. ${userName}`;
            } else {
                headerTitle.innerText = `سالخير يا د. ${userName}`;
            }
        } else {
            if (isMorning) {
                headerTitle.innerText = `Good morning Dr. ${userName}`;
            } else {
                headerTitle.innerText = `Good evening Dr. ${userName}`;
            }
        }
    }

    onAuthStateChanged(auth, async (user) => {
        if (!user) {
            window.location.href = 'login.html';
            return;
        } 

        // Always fetch user custom data to ensure we have displayName
        try {
            const userDoc = await getDoc(doc(db, "users", user.uid));
            if (userDoc.exists()) {
                currentUserData = userDoc.data();
            }
        } catch (error) {
            console.error("Error fetching user data:", error);
        }

        // Check if user is a Super Admin
        const userEmail = (user.email || '').toLowerCase();
        if (SUPER_ADMINS.some(admin => admin.toLowerCase() === userEmail)) {
            userRole = 'superadmin';
        } else if (currentUserData && currentUserData.role === 'admin') {
            userRole = 'admin';
        }

        console.log("Logged in as:", userRole);

        // Update customized dynamic greeting
        updateGreeting();

        // Fetch and build modules UI
        await initializeModules(userRole);

        // Reveal Admin Button if authorized
        if (userRole === 'admin' || userRole === 'superadmin') {
            const adminBtn = document.getElementById('admin-panel-btn');
            if (adminBtn) {
                adminBtn.style.display = 'flex';
                adminBtn.addEventListener('click', () => {
                    window.location.href = 'admin-dashboard.html';
                });
            }
        }
    });

    // --- 3. UI LOGIC (MODALS, TABS, CARDS) ---
    
    // Modal Toggling Logic
    const modal = document.getElementById('schedule-modal');
    const openScheduleBtn = document.getElementById('open-schedule-btn');
    const closeScheduleBtn = document.getElementById('close-schedule-btn');

    if (openScheduleBtn) {
        openScheduleBtn.addEventListener('click', () => modal.classList.add('active'));
    }
    if (closeScheduleBtn) {
        closeScheduleBtn.addEventListener('click', () => modal.classList.remove('active'));
    }
    if (modal) {
        modal.addEventListener('click', (e) => { 
            if (e.target === modal) modal.classList.remove('active'); 
        });
    }

    // Handle Schedule Tabs
    const scheduleTabs = document.querySelectorAll('.s-tab-btn');
    const scheduleContents = document.querySelectorAll('.schedule-content');
    scheduleTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            scheduleTabs.forEach(t => t.classList.remove('active'));
            scheduleContents.forEach(c => c.classList.remove('active'));
            
            tab.classList.add('active');
            const targetId = tab.getAttribute('data-target');
            if (document.getElementById(targetId)) {
                document.getElementById(targetId).classList.add('active');
            }
        });
    });

    // --- MODULES DYNAMIC LOGIC ---
    let globalModules = [];
    const modulesGrid = document.getElementById('modules-grid');
    const moduleEditModal = document.getElementById('module-edit-modal');
    const closeModuleEditBtn = document.getElementById('close-module-edit-btn');
    const moduleEditForm = document.getElementById('module-edit-form');

    if (closeModuleEditBtn) closeModuleEditBtn.addEventListener('click', () => moduleEditModal.classList.remove('active'));
    if (moduleEditModal) {
        moduleEditModal.addEventListener('click', (e) => { 
            if (e.target === moduleEditModal) moduleEditModal.classList.remove('active'); 
        });
    }

    async function initializeModules(role) {
        if (!modulesGrid) return;
        
        const fallbackModules = [
            { id: "internal", name: "Internal Medicine", iconType: "icon", iconValue: "fas fa-stethoscope", color: "medicine-icon" },
            { id: "surgery", name: "General Surgery", iconType: "icon", iconValue: "fas fa-syringe", color: "surgery-icon" },
            { id: "forensic", name: "Forensic Med & Toxicology", iconType: "icon", iconValue: "fas fa-fingerprint", color: "forensic-icon" },
            { id: "vertical", name: "Vertical Modules", iconType: "icon", iconValue: "fas fa-project-diagram", color: "vertical-icon" }
        ];

        try {
            const querySnapshot = await getDocs(collection(db, "modules"));
            
            // Seed modules if empty
            if (querySnapshot.empty) {
                console.log("No modules found in DB. Falling back to default data...");
                
                if (role === 'superadmin') {
                    for (const mod of fallbackModules) {
                        try {
                            await setDoc(doc(db, "modules", mod.id), mod);
                        } catch (e) {
                            console.error("Permission denied to seed database. Modules will remain ephemeral.", e);
                        }
                    }
                    
                    // Refetch after seeding if it worked
                    try {
                        const newSnapshot = await getDocs(collection(db, "modules"));
                        if (!newSnapshot.empty) {
                            globalModules = newSnapshot.docs.map(d => ({ docId: d.id, ...d.data() }));
                            renderModules(role);
                            return;
                        }
                    } catch (e) {}
                }
                
                globalModules = fallbackModules.map(d => ({ docId: d.id, ...d }));
            } else {
                globalModules = querySnapshot.docs.map(d => ({ docId: d.id, ...d.data() }));
            }

            // Sort modules based on existing order or let Firestore order them
            const sortedDefaults = ["internal", "surgery", "forensic", "vertical"];
            globalModules.sort((a, b) => {
                let indexA = sortedDefaults.indexOf(a.id);
                let indexB = sortedDefaults.indexOf(b.id);
                if(indexA === -1) indexA = 999;
                if(indexB === -1) indexB = 999;
                return indexA - indexB;
            });

            renderModules(role);
        } catch (error) {
            console.error("Error fetching modules (possibly permission denied):", error);
            // If it fails completely, fallback to default ui so the app doesn't break
            globalModules = fallbackModules.map(d => ({ docId: d.id, ...d }));
            renderModules(role);
        }
    }

    function renderModules(role) {
        modulesGrid.innerHTML = '';

        globalModules.forEach(mod => {
            const card = document.createElement('div');
            card.className = 'module-card';
            card.style.position = 'relative'; // for absolute buttons

            // Check if color is hex or class
            const isHex = mod.color && typeof mod.color === 'string' && mod.color.startsWith('#');
            const iconBgStyle = isHex ? `background-color: ${mod.color};` : '';
            const iconClass = !isHex ? (mod.color || 'medicine-icon') : '';

            let iconHtml = '';
            if (mod.iconType === 'image') {
                iconHtml = `<img src="${mod.iconValue}" alt="${mod.name}" style="width:100%;height:100%;object-fit:cover;border-radius:10px;">`;
            } else {
                iconHtml = `<i class="${mod.iconValue || 'fas fa-book-medical'}"></i>`;
            }

            card.innerHTML = `
                <div class="card-bg-glow" style="${isHex ? `background: ${mod.color}; opacity: 0.1;` : ''}"></div>
                <div class="card-content-wrapper">
                    <div class="card-icon ${iconClass}" style="${iconBgStyle}; ${mod.iconType === 'image' ? 'padding: 0; background: transparent; box-shadow: none;' : ''}">
                        ${iconHtml}
                    </div>
                    <h3 class="card-title">${mod.name}</h3>
                    <div class="card-action">
                        <span data-i18n="exploreModule">Open Module</span>
                        <i class="fas fa-arrow-left"></i>
                    </div>
                </div>
            `;

            // Superadmin edit controls
            if (role === 'superadmin') {
                const controls = document.createElement('div');
                controls.style.position = 'absolute';
                controls.style.top = '10px';
                controls.style.right = '10px';
                controls.style.display = 'flex';
                controls.style.gap = '8px';
                controls.style.zIndex = '10';
                
                const editBtn = document.createElement('button');
                editBtn.innerHTML = '<i class="fas fa-edit"></i>';
                editBtn.style.cssText = 'background: rgba(245, 158, 11, 0.9); color: white; border: none; padding: 6px 8px; border-radius: 4px; cursor: pointer; transition: background 0.2s;';
                editBtn.onmouseenter = () => editBtn.style.background = 'rgba(245, 158, 11, 1)';
                editBtn.onmouseleave = () => editBtn.style.background = 'rgba(245, 158, 11, 0.9)';
                editBtn.onclick = (e) => { e.stopPropagation(); openEditModal(mod); };

                const delBtn = document.createElement('button');
                delBtn.innerHTML = '<i class="fas fa-trash"></i>';
                delBtn.style.cssText = 'background: rgba(239, 68, 68, 0.9); color: white; border: none; padding: 6px 8px; border-radius: 4px; cursor: pointer; transition: background 0.2s;';
                delBtn.onmouseenter = () => delBtn.style.background = 'rgba(239, 68, 68, 1)';
                delBtn.onmouseleave = () => delBtn.style.background = 'rgba(239, 68, 68, 0.9)';
                delBtn.onclick = async (e) => { 
                    e.stopPropagation(); 
                    if(confirm('Are you sure you want to delete this module? (' + mod.name + ')')) {
                        await deleteDoc(doc(db, "modules", mod.docId));
                        await initializeModules(role);
                    }
                };

                controls.appendChild(editBtn);
                controls.appendChild(delBtn);
                card.appendChild(controls);
            }

            // Normal click to navigate
            card.addEventListener('click', () => {
                window.location.href = `module-dashboard.html?module=${mod.id}`;
            });

            modulesGrid.appendChild(card);
        });

        // Add new button for superadmin
        if (role === 'superadmin') {
            const addCard = document.createElement('div');
            addCard.className = 'module-card';
            addCard.style.cssText = 'border: 2px dashed #9ca3af; display: flex; justify-content: center; align-items: center; cursor: pointer; background: transparent; box-shadow: none; min-height: 180px;';
            addCard.innerHTML = `
                <div style="text-align: center; color: #6b7280; font-weight: 500;">
                    <i class="fas fa-plus fa-2x" style="margin-bottom: 12px; display: block; color: #4b5563;"></i>
                    Add New Module
                </div>
            `;
            addCard.addEventListener('click', () => {
                openEditModal(null); // null means new
            });
            modulesGrid.appendChild(addCard);
        }
    }

    function openEditModal(mod) {
        const titleSpan = document.getElementById('module-modal-title');
        
        if (mod) {
            titleSpan.innerText = "تعديل قسم (Edit Module)";
            document.getElementById('module-edit-doc-id').value = mod.docId;
            document.getElementById('module-edit-id').value = mod.id || '';
            document.getElementById('module-edit-name').value = mod.name || '';
            document.getElementById('module-edit-icon-type').value = mod.iconType || 'icon';
            document.getElementById('module-edit-icon-val').value = mod.iconValue || '';
            document.getElementById('module-edit-color').value = mod.color || '';
        } else {
            titleSpan.innerText = "إضافة قسم (Add Module)";
            document.getElementById('module-edit-form').reset();
            document.getElementById('module-edit-doc-id').value = '';
            document.getElementById('module-edit-icon-type').value = 'icon';
        }
        moduleEditModal.classList.add('active');
    }

    if (moduleEditForm) {
        moduleEditForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const docId = document.getElementById('module-edit-doc-id').value;
            const newMod = {
                id: document.getElementById('module-edit-id').value.trim(),
                name: document.getElementById('module-edit-name').value.trim(),
                iconType: document.getElementById('module-edit-icon-type').value,
                iconValue: document.getElementById('module-edit-icon-val').value.trim(),
                color: document.getElementById('module-edit-color').value.trim()
            };

            if(!newMod.id || !newMod.name) {
                alert("Please fill required fields (ID, Name)");
                return;
            }

            const submitBtn = moduleEditForm.querySelector('button[type="submit"]');
            submitBtn.disabled = true;
            const originalText = submitBtn.innerText;
            submitBtn.innerText = "Saving...";

            try {
                if (docId) {
                    await updateDoc(doc(db, "modules", docId), newMod);
                } else {
                    // Use ID as doc id for simplicity
                    await setDoc(doc(db, "modules", newMod.id), newMod);
                }
                moduleEditModal.classList.remove('active');
                await initializeModules(userRole);
            } catch (error) {
                console.error("Error saving module:", error);
                alert("Error saving module. Make sure you have permission.");
            } finally {
                submitBtn.disabled = false;
                submitBtn.innerText = originalText;
            }
        });
    }

    // Handle Logout
    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', () => {
            // Using a fallback ternary just in case the translation key isn't added yet
            const confirmMsg = translations.logoutConfirm || 
                (currentLang === 'ar' ? 'هل أنت متأكد من تسجيل الخروج؟' : 'Are you sure you want to log out?');
                
            if (confirm(confirmMsg)) {
                signOut(auth).then(() => { 
                    window.location.href = 'login.html'; 
                }).catch(error => {
                    console.error("Logout error:", error);
                });
            }
        });
    }
});
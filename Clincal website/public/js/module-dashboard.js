/* js/module-dashboard.js */
import { auth, db } from './firebase-init.js';
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

document.addEventListener('DOMContentLoaded', () => {
    const urlParams = new URLSearchParams(window.location.search);
    const moduleId = urlParams.get('module');

    if (!moduleId) {
        window.location.href = 'index.html';
        return;
    }

    // --- LANGUAGE & TRANSLATION SETUP ---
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
        
        updateModuleUI();
    }
    
    window.applyCurrentLanguage = () => applyLanguage(currentLang);
    loadTranslations(currentLang);

    if (langToggleBtn) {
        langToggleBtn.addEventListener('click', () => {
            currentLang = currentLang === 'ar' ? 'en' : 'ar';
            loadTranslations(currentLang);
        });
    }

    // --- AUTHENTICATION ---
    onAuthStateChanged(auth, async (user) => {
        if (!user) {
            window.location.href = 'login.html';
            return;
        } 
        
        // Fetch module data from DB to get the title
        let moduleName = moduleId;
        try {
            const moduleDoc = await getDoc(doc(db, "modules", moduleId));
            if (moduleDoc.exists()) {
                moduleName = moduleDoc.data().name;
                document.getElementById('module-title-display').innerText = moduleName;
            } else {
                // fallback
                const fallbackNames = {
                    internal: "Internal Medicine",
                    surgery: "General Surgery",
                    forensic: "Forensic Med & Toxicology",
                    vertical: "Vertical Modules"
                };
                if(fallbackNames[moduleId]) {
                    document.getElementById('module-title-display').innerText = fallbackNames[moduleId];
                } else {
                    document.getElementById('module-title-display').innerText = moduleId.charAt(0).toUpperCase() + moduleId.slice(1);
                }
            }
        } catch (error) {
            console.error("Error fetching module:", error);
            document.getElementById('module-title-display').innerText = moduleId;
        }

        updateModuleUI();
    });

    function updateModuleUI() {
        const grid = document.getElementById('module-details-grid');
        if (!grid) return;
        
        grid.innerHTML = '';
        
        // Wait for translations to load
        if (!translations.lectures) return;

        let cardsData = [];

        if (moduleId === 'surgery' || moduleId === 'internal') {
            cardsData = [
                {
                    id: 'lectures',
                    title: translations.lectures,
                    icon: 'fas fa-chalkboard-teacher',
                    color: '#0284c7', // medicine-icon like
                    desc: null
                },
                {
                    id: 'gds',
                    title: translations.gds,
                    icon: 'fas fa-users',
                    color: '#059669', // vertical like
                    desc: null
                },
                {
                    id: 'ospe',
                    title: translations.ospe,
                    icon: 'fas fa-microscope',
                    color: '#9333ea', // forensic like
                    desc: translations.ospeDesc
                },
                {
                    id: 'osce',
                    title: translations.osce,
                    icon: 'fas fa-clipboard-list',
                    color: '#dc2626', // surgery like
                    desc: translations.osceDesc
                }
            ];
        } else if (moduleId === 'forensic') {
            cardsData = [
                {
                    id: 'lectures',
                    title: translations.lectures,
                    icon: 'fas fa-chalkboard-teacher',
                    color: '#0284c7',
                    desc: null
                },
                {
                    id: 'gds',
                    title: translations.gds,
                    icon: 'fas fa-users',
                    color: '#059669',
                    desc: null
                },
                {
                    id: 'sections',
                    title: translations.sections,
                    icon: 'fas fa-layer-group',
                    color: '#9333ea',
                    desc: null
                }
            ];
        } else {
            // Default fallback
            cardsData = [
                {
                    id: 'coming_soon',
                    title: currentLang === 'ar' ? 'قريباً' : 'Coming Soon',
                    icon: 'fas fa-clock',
                    color: '#64748b',
                    desc: null
                }
            ];
        }

        cardsData.forEach(cardData => {
            const card = document.createElement('div');
            card.className = cardData.desc ? 'module-card with-desc' : 'module-card';
            
            const isDark = document.documentElement.className.includes('dark-theme');
            const bgOpacity = isDark ? '0.15' : '0.1';
            
            let descHtml = cardData.desc ? `<p class="card-description">${cardData.desc}</p>` : '';

            card.innerHTML = `
                <div class="card-bg-glow" style="background: ${cardData.color}; opacity: ${bgOpacity};"></div>
                <div class="card-content-wrapper">
                    <div class="card-icon" style="background: ${cardData.color}15; color: ${cardData.color}; margin-bottom: 20px;">
                        <i class="${cardData.icon}"></i>
                    </div>
                    <h3 class="card-title">${cardData.title}</h3>
                    ${descHtml}
                    <div class="card-action">
                        <span>${currentLang === 'ar' ? 'عرض المحتوى' : 'View Content'}</span>
                        <i class="fas fa-arrow-left"></i>
                    </div>
                </div>
            `;

            card.addEventListener('click', () => {
                if (cardData.id === 'lectures') {
                    if (moduleId === 'surgery') {
                        window.location.href = 'surgery-lectures.html';
                    } else if (moduleId === 'internal') {
                        window.location.href = 'internal-lectures.html';
                    } else if (moduleId === 'forensic') {
                        window.location.href = 'forensic-lectures.html';
                    } else {
                        console.log(`Lectures clicked for ${moduleId}`);
                    }
                } else if (cardData.id === 'gds') {
                    if (moduleId === 'surgery') {
                        window.location.href = 'surgery-gds.html';
                    } else if (moduleId === 'internal') {
                        window.location.href = 'internal-gds.html';
                    } else if (moduleId === 'forensic') {
                        window.location.href = 'forensic-gds.html';
                    } else {
                        console.log(`GDs clicked for ${moduleId}`);
                    }
                } else {
                    console.log(`Clicked ${cardData.id}`);
                }
            });

            grid.appendChild(card);
        });
    }
});

/* js/signup.js */
import { auth, db } from './firebase-init.js';
import { createUserWithEmailAndPassword, updateProfile } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { doc, setDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

document.addEventListener('DOMContentLoaded', () => {
    
    let currentLang = localStorage.getItem('medlogic_lang') || 'ar';
    let translations = {};

    const htmlRoot = document.getElementById('html-root');
    const langToggleBtn = document.getElementById('lang-toggle-btn');
    const langText = document.getElementById('lang-text');
    const errorMsg = document.getElementById('error-message');
    const signupBtn = document.getElementById('signup-btn');

    // 1. Fetch Translations from JSON
    async function loadTranslations(lang) {
        try {
            const response = await fetch(`locales/${lang}.json`);
            translations = await response.json();
            applyLanguage(lang);
        } catch (error) {
            console.error("Error loading translations:", error);
        }
    }

    // 2. Apply Translations to HTML
    function applyLanguage(lang) {
        htmlRoot.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
        htmlRoot.setAttribute('lang', lang);
        if (langText && translations.langToggle) langText.innerText = translations.langToggle;

        document.querySelectorAll('[data-i18n]').forEach(el => {
            const key = el.getAttribute('data-i18n');
            if (translations[key]) {
                if (el.tagName === 'TITLE') document.title = translations[key];
                else el.innerText = translations[key];
            }
        });

        document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
            const key = el.getAttribute('data-i18n-placeholder');
            if (translations[key]) el.placeholder = translations[key];
        });

        localStorage.setItem('medlogic_lang', lang);
    }

    // Expose for theme.js
    window.applyCurrentLanguage = () => applyLanguage(currentLang);

    loadTranslations(currentLang);

    // 3. Handle Language Toggle
    if (langToggleBtn) {
        langToggleBtn.addEventListener('click', () => {
            currentLang = currentLang === 'ar' ? 'en' : 'ar';
            loadTranslations(currentLang);
        });
    }

    // 4. Firebase Signup Logic
    const signupForm = document.getElementById('signup-form');
    signupForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const name = document.getElementById('signup-name').value.trim();
        const email = document.getElementById('signup-email').value.trim();
        const password = document.getElementById('signup-password').value;
        const system = document.getElementById('signup-system').value;
        
        if (!system) {
            errorMsg.style.display = 'block';
            errorMsg.innerText = translations.errorSystemRequired || "الرجاء اختيار نظام الدراسة.";
            return;
        }

        errorMsg.style.display = 'none';
        signupBtn.disabled = true;
        signupBtn.innerText = translations.signupLoading || "جاري الإنشاء...";

        try {
            const userCredential = await createUserWithEmailAndPassword(auth, email, password);
            const user = userCredential.user;

            await updateProfile(user, { displayName: name });

            await setDoc(doc(db, "users", user.uid), {
                displayName: name,
                email: email,
                role: "student",
                systemType: system,
                createdAt: Date.now()
            });

            window.location.href = 'index.html';

        } catch (error) {
            console.error("Signup Error:", error);
            errorMsg.style.display = 'block';
            
            if (error.code === 'auth/weak-password') errorMsg.innerText = translations.errorWeakPassword;
            else if (error.code === 'auth/email-already-in-use') errorMsg.innerText = translations.errorEmailInUse;
            else if (error.code === 'auth/invalid-email') errorMsg.innerText = translations.errorInvalidEmail;
            else errorMsg.innerText = translations.errorDefault;
            
            signupBtn.disabled = false;
            signupBtn.innerText = translations.signupBtn || "إنشاء الحساب";
        }
    });
});
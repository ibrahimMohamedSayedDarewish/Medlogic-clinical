/* js/login.js */
import { auth } from './firebase-init.js';
import { signInWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";

document.addEventListener('DOMContentLoaded', () => {
    
    let currentLang = localStorage.getItem('medlogic_lang') || 'ar';
    let translations = {};

    const htmlRoot = document.getElementById('html-root');
    const langToggleBtn = document.getElementById('lang-toggle-btn');
    const langText = document.getElementById('lang-text');
    const errorMsg = document.getElementById('error-message');
    const loginBtn = document.getElementById('login-btn');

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

    // 4. Firebase Login Logic
    const loginForm = document.getElementById('login-form');
    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const email = document.getElementById('login-email').value.trim();
        const password = document.getElementById('login-password').value;
        
        errorMsg.style.display = 'none';
        loginBtn.disabled = true;
        loginBtn.innerText = translations.loginLoading || "جاري الدخول...";

        try {
            await signInWithEmailAndPassword(auth, email, password);
            window.location.href = 'index.html';
        } catch (error) {
            console.error("Login Error:", error);
            errorMsg.style.display = 'block';
            
            if (error.code === 'auth/invalid-email') errorMsg.innerText = translations.errorInvalidEmail;
            else if (error.code === 'auth/wrong-password') errorMsg.innerText = translations.errorWrongPassword;
            else if (error.code === 'auth/user-not-found') errorMsg.innerText = translations.errorUserNotFound;
            else errorMsg.innerText = translations.errorDefault;
            
            loginBtn.disabled = false;
            loginBtn.innerText = translations.loginBtn || "تسجيل الدخول";
        }
    });
});
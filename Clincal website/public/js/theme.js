/* js/theme.js */

// Run this as early as possible to prevent flash of wrong theme
(function() {
    let savedTheme = localStorage.getItem('medlogic_theme');
    
    // Default to system preference if no saved theme
    if (!savedTheme) {
        if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
            savedTheme = 'dark';
        } else {
            savedTheme = 'light';
        }
    }

    if (savedTheme === 'dark') {
        document.documentElement.classList.add('dark-theme');
    }
})();

document.addEventListener('DOMContentLoaded', () => {
    const themeToggleBtn = document.getElementById('theme-toggle-btn');
    const themeIcon = document.getElementById('theme-icon');
    
    function updateThemeUI() {
        const isDark = document.documentElement.classList.contains('dark-theme');
        if (themeToggleBtn) {
            // Re-apply localization attribute dynamically based on theme
            const span = themeToggleBtn.querySelector('span');
            if (span) {
                span.setAttribute('data-i18n', isDark ? 'themeLight' : 'themeDark');
            }
            if (themeIcon) {
                themeIcon.className = isDark ? 'fas fa-sun' : 'fas fa-moon';
            }
        }
    }
    
    if (themeToggleBtn) {
        themeToggleBtn.addEventListener('click', () => {
            document.documentElement.classList.toggle('dark-theme');
            const isDark = document.documentElement.classList.contains('dark-theme');
            localStorage.setItem('medlogic_theme', isDark ? 'dark' : 'light');
            
            updateThemeUI();
            
            // Trigger translation refresh if the function is available on the current page
            if (window.applyCurrentLanguage && typeof window.applyCurrentLanguage === 'function') {
               window.applyCurrentLanguage(); 
            } else {
                // Workaround: reload the page to apply new translation token if applyLanguage isn't exposed globally.
                // However, doing a location.reload is annoying. We'll simply let the user see the new text translated if we expose applyLanguage.
                location.reload(); 
            }
        });
        
        // Initial UI setup
        updateThemeUI();
    }
});

/* js/firebase-init.js */

// 1. Import necessary Firebase modules
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

// 2. Your NEW Web App's Firebase Configuration
// TODO: Replace these with the keys from your new Firebase Project
const firebaseConfig = {
   apiKey: "AIzaSyBS9Wse0R6qHRmR-wHRdO1RA09bAXxyMJs",
  authDomain: "medlogic-clinical.firebaseapp.com",
  projectId: "medlogic-clinical",
  storageBucket: "medlogic-clinical.firebasestorage.app",
  messagingSenderId: "848546473821",
  appId: "1:848546473821:web:bb5b87a17ed02d65a3aab4",
  measurementId: "G-P0NHV6GMEY"
};

// 3. Initialize Firebase
const app = initializeApp(firebaseConfig);

// 4. Initialize Core Services
const auth = getAuth(app);
const db = getFirestore(app);

/** Stable id from question stem (flags, mistakes, global_stats) — same algorithm as legacy MedLogic. */
export function generateQuestionHash(str) {
    const s = String(str || '');
    let hash = 0;
    if (s.length === 0) return 'q_0';
    for (let i = 0; i < s.length; i++) {
        const char = s.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash;
    }
    return 'q_' + Math.abs(hash).toString();
}

// 5. Export for use in other files
export { auth, db };
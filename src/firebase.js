import { initializeApp } from "firebase/app";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import { getStorage, connectStorageEmulator } from "firebase/storage";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";

// `npm run dev:emu` sets this so the app talks to local Firebase emulators
// under a demo project ID; it never touches production data in that mode.
const useEmulators = import.meta.env.VITE_USE_EMULATORS === "true";

const firebaseConfig = {
  projectId: "workshop2026-foodlink",
  appId: "1:109473462352:web:45bf3f301a89642f4c3955",
  storageBucket: "workshop2026-foodlink.firebasestorage.app",
  apiKey: "AIzaSyDbZ8qpXEEo1RrqtO0fnbR-fqTSpe2AHhE",
  authDomain: "workshop2026-foodlink.firebaseapp.com",
  messagingSenderId: "109473462352",
};
if (useEmulators) {
  firebaseConfig.projectId = "demo-sisaniaga";
  firebaseConfig.storageBucket = "demo-sisaniaga.appspot.com";
}

export const app = initializeApp(firebaseConfig);
// This public site key only proves requests came from the SisaNiaga web app.
// Gemini credentials remain behind Firebase AI Logic's protected gateway.
if (!useEmulators) {
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider("6Lf9igMuAAAAALor523WYyFe7QP0Fr3yi8WDYWon"),
    isTokenAutoRefreshEnabled: true,
  });
}
export const db = getFirestore(app);
export const auth = getAuth(app);
export const storage = getStorage(app);

if (useEmulators) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
  connectStorageEmulator(storage, "127.0.0.1", 9199);
}

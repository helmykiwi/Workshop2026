import { initializeApp } from "firebase/app";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import { getStorage, connectStorageEmulator } from "firebase/storage";
// `npm run dev:emu` sets this so the app talks to local Firebase emulators
// under a demo project ID; it never touches production data in that mode.
const useEmulators = import.meta.env.VITE_USE_EMULATORS === "true";

// Public web config: safe to commit; access is enforced by security rules.
const firebaseConfig = {
  apiKey: "AIzaSyDMcyilodkL4mRIfFIPHVLJYjGOtu0vFNE",
  authDomain: "sisaniaga.firebaseapp.com",
  projectId: "sisaniaga",
  storageBucket: "sisaniaga.firebasestorage.app",
  messagingSenderId: "1063701253706",
  appId: "1:1063701253706:web:254937da2807ea048220b3",
};
if (useEmulators) {
  firebaseConfig.projectId = "demo-sisaniaga";
  firebaseConfig.storageBucket = "demo-sisaniaga.appspot.com";
}

// shortcut: no App Check, so any client using this config can call Gemini on
// the project's quota; add App Check (reCAPTCHA) before a public launch.
export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
export const storage = getStorage(app);

if (useEmulators) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
  connectStorageEmulator(storage, "127.0.0.1", 9199);
}

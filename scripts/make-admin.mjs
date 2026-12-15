// Promote an existing Sisaniaga account to the first administrator.
// Set GOOGLE_APPLICATION_CREDENTIALS to a trusted service-account key for
// workshop2026-foodlink. The script refuses keys from every other project.
import { readFileSync } from "node:fs";
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

const PROJECT = "workshop2026-foodlink";
const email = process.argv[2];
const keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;

if (!email || email.startsWith("--")) {
  throw new Error("Usage: node scripts/make-admin.mjs <existing-account-email>");
}
if (!keyPath) {
  throw new Error("Set GOOGLE_APPLICATION_CREDENTIALS to a trusted Sisaniaga service-account key.");
}

const keyProject = JSON.parse(readFileSync(keyPath, "utf8")).project_id;
if (keyProject !== PROJECT) {
  throw new Error(`This key belongs to "${keyProject}". Expected "${PROJECT}".`);
}

initializeApp({ credential: applicationDefault(), projectId: PROJECT });
const account = await getAuth().getUserByEmail(email);
const profile = getFirestore().doc(`users/${account.uid}`);
if (!(await profile.get()).exists) {
  throw new Error(`${email} does not have a Sisaniaga profile yet. Sign in and finish profile setup first.`);
}
await profile.update({
  role: "admin",
  status: "active",
  updatedAt: FieldValue.serverTimestamp(),
});
console.log(`${email} is now a Sisaniaga admin.`);

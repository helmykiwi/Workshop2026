"use strict";
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");
const { deleteAccount } = require("./delete-account");
initializeApp();
exports.deleteUserAccount = onCall({ region: "asia-southeast1", maxInstances: 2, timeoutSeconds: 300 }, async request => {
  try {
    return await deleteAccount({
      actorId: request.auth?.uid, targetId: request.data?.uid,
      db: getFirestore(), auth: getAuth(),
      fail: (code, message) => new HttpsError(code, message)
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    console.error("Account deletion failed", { code: error.code });
    throw new HttpsError("internal", "Account removal did not finish. Retry Delete to complete it.");
  }
});

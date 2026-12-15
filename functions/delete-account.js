"use strict";

async function deleteAccount({ actorId, targetId, db, auth, fail }) {
  if (!actorId) throw fail("unauthenticated", "Sign in as an administrator.");
  if (typeof targetId !== "string" || !targetId || targetId.length > 128 || targetId.includes("/"))
    throw fail("invalid-argument", "Select a valid user.");
  if (targetId === actorId) throw fail("failed-precondition", "You cannot delete your own account.");
  const profile = db.doc("users/" + targetId);
  const tombstone = db.doc("deletedAccounts/" + targetId);
  await db.runTransaction(async tx => {
    const actor = await tx.get(db.doc("users/" + actorId));
    if (!actor.exists || actor.data().role !== "admin" || (actor.data().status || "active") !== "active")
      throw fail("permission-denied", "Administrator access is required.");
    tx.set(tombstone, { deletedBy: actorId, state: "pending" }, { merge: true });
    tx.set(profile, { status: "deleted" }, { merge: true });
  });
  // Retried deletion succeeds even if Auth deletion completed before a previous failure.
  try {
    await auth.updateUser(targetId, { disabled: true });
    await auth.revokeRefreshTokens(targetId);
    await auth.deleteUser(targetId);
  } catch (error) {
    if (error.code !== "auth/user-not-found") throw error;
  }
  for (const [name, field] of [["listings", "sellerId"], ["groupBuys", "ownerId"], ["savedReports", "ownerId"]]) {
    // Paginate deletions so large accounts do not exceed Firestore write limits.
    for (;;) {
      const snapshot = await db.collection(name).where(field, "==", targetId).limit(200).get();
      if (snapshot.empty) break;
      const batch = db.batch();
      snapshot.docs.forEach(doc => batch.delete(doc.ref));
      await batch.commit();
    }
  }
  const batch = db.batch();
  batch.delete(profile);
  batch.delete(db.doc("businessLocations/" + targetId));
  batch.delete(db.doc("buyerPreferences/" + targetId));
  batch.set(tombstone, { deletedBy: actorId, state: "completed" });
  await batch.commit();
  return { deleted: true };
}
module.exports = { deleteAccount };

// Writes scripts/sample-data.json into the LIVE sisaniaga Firestore, or removes it.
//
//   node scripts/seed-live.mjs            dry run: prints what it would write, writes nothing
//   node scripts/seed-live.mjs --write    writes the sample documents
//   node scripts/seed-live.mjs --delete   deletes every sample document again
//   node scripts/seed-live.mjs --make-admin you@example.com
//                                         gives an existing account (signed up through the app) the admin role
//
// Needs a service account key (Firebase console > Project settings > Service accounts >
// Generate new private key). Point GOOGLE_APPLICATION_CREDENTIALS at it. The key gives
// full admin access: keep it out of git (see .gitignore) and delete it when done.
// The Admin SDK skips security rules, so this script keeps the data consistent itself.
import { readFileSync } from "node:fs";
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

const PROJECT = "sisaniaga";
const adminEmail = process.argv[process.argv.indexOf("--make-admin") + 1];
const mode = process.argv.includes("--make-admin") ? "make-admin"
  : process.argv.includes("--write") ? "write" : process.argv.includes("--delete") ? "delete" : "dry";
const data = JSON.parse(readFileSync(new URL("./sample-data.json", import.meta.url), "utf8"));
const prices = JSON.parse(readFileSync(new URL("./price-records.json", import.meta.url), "utf8"));

const key = process.env.GOOGLE_APPLICATION_CREDENTIALS;
if (mode !== "dry") {
  if (!key) throw new Error("Set GOOGLE_APPLICATION_CREDENTIALS to the service account key file.");
  const keyProject = JSON.parse(readFileSync(key, "utf8")).project_id;
  if (keyProject !== PROJECT) throw new Error(`Key is for "${keyProject}", expected "${PROJECT}".`);
}

if (mode === "make-admin") {
  if (!adminEmail || adminEmail.startsWith("--")) throw new Error("Usage: --make-admin you@example.com");
  initializeApp({ credential: applicationDefault(), projectId: PROJECT });
  const { getAuth } = await import("firebase-admin/auth");
  const { uid } = await getAuth().getUserByEmail(adminEmail); // fails if the account does not exist
  const ref = getFirestore().doc(`users/${uid}`);
  if (!(await ref.get()).exists) throw new Error(`${adminEmail} has no profile yet: finish onboarding in the app first.`);
  await ref.update({ role: "admin", status: "active", updatedAt: FieldValue.serverTimestamp() });
  console.log(`${adminEmail} (${uid}) is now an admin.`);
  process.exit(0);
}

// Build every document first, so the dry run shows exactly what --write sends.
const now = FieldValue.serverTimestamp();
const docs = [];
for (const [id, c] of Object.entries(data.categories)) docs.push([`categories/${id}`, c]);
for (const [id, u] of Object.entries(data.users))
  docs.push([`users/${id}`, { ...u, photoURL: "", onboarded: true, createdAt: now, updatedAt: now }]);

const sold = {};
for (const o of Object.values(data.orders)) sold[o.listingId] = (sold[o.listingId] || 0) + o.quantity;

for (const [id, l] of Object.entries(data.listings)) {
  const seller = data.users[l.sellerId];
  if (!seller) throw new Error(`Listing ${id}: unknown seller ${l.sellerId}`);
  const remainingQuantity = l.quantity - (sold[id] || 0);
  if (remainingQuantity < 0) throw new Error(`Listing ${id}: orders exceed stock`);
  docs.push([`listings/${id}`, {
    ...l, remainingQuantity, place: l.location, seller: seller.businessName, business: seller.businessName,
    imageURL: "", status: remainingQuantity ? "available" : "sold", createdAt: now,
  }]);
}
for (const [id, o] of Object.entries(data.orders)) {
  const l = data.listings[o.listingId], buyer = data.users[o.buyerId];
  if (!l || !buyer) throw new Error(`Order ${id}: unknown listing or buyer`);
  if (o.buyerId === l.sellerId) throw new Error(`Order ${id}: buyer is the seller`);
  docs.push([`orders/${id}`, {
    listingId: o.listingId, itemName: l.name, buyerId: o.buyerId, buyerName: buyer.businessName,
    sellerId: l.sellerId, sellerName: data.users[l.sellerId].businessName,
    quantity: o.quantity, unit: l.unit, unitPrice: l.price, total: +(l.price * o.quantity).toFixed(2),
    status: "confirmed", createdAt: now,
  }]);
}
for (const [i, [category, unit, condition, quantity, pricePerUnit]] of prices.records.entries())
  docs.push([`priceRecords/sample-price-${i + 1}`, { category, unit, condition, quantity, pricePerUnit, source: prices.source, createdAt: now }]);
if (docs.some(([path]) => !path.split("/")[1].startsWith("sample-"))) throw new Error("Every ID must start with sample-");

if (mode === "dry") {
  for (const [path, d] of docs) console.log(path, JSON.stringify(d, (k, v) => (k === "createdAt" || k === "updatedAt" ? "<server time>" : v)));
  console.log(`\nDry run: ${docs.length} documents. Nothing written. Use --write or --delete.`);
} else {
  initializeApp({ credential: applicationDefault(), projectId: PROJECT });
  // Sample users get a real login (uid = their sample- document ID) so you can sign in as them.
  // shortcut: one weak shared password, fine for sample accounts holding no real data; run --delete when done.
  const { getAuth } = await import("firebase-admin/auth");
  const ids = Object.keys(data.users);
  if (mode === "write") {
    for (const uid of ids) {
      const u = data.users[uid], login = { email: u.email, password: data.samplePassword, displayName: u.name };
      await getAuth().createUser({ uid, ...login }).catch((e) =>
        e.code === "auth/uid-already-exists" ? getAuth().updateUser(uid, login) : Promise.reject(e));
    }
  } else {
    await getAuth().deleteUsers(ids);
  }
  const batch = getFirestore().batch();
  for (const [path, d] of docs) {
    const ref = getFirestore().doc(path);
    mode === "write" ? batch.set(ref, d) : batch.delete(ref);
  }
  await batch.commit();
  console.log(`${mode === "write" ? "Wrote" : "Deleted"} ${docs.length} documents and ${ids.length} logins in ${PROJECT}.`);
  if (mode === "write") for (const uid of ids) console.log(`  login: ${data.users[uid].email} / ${data.samplePassword}`);
}

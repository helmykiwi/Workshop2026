// Seeds the local Firebase emulators (project demo-workshop2026-foodlink) with test
// accounts, listings. Run `npm run emulators` first.
// Refuses to run against anything but 127.0.0.1.
import { readFileSync } from "node:fs";

const PROJECT = "demo-workshop2026-foodlink";
const AUTH = "http://127.0.0.1:9099";
const FS = "http://127.0.0.1:8080";
const users = JSON.parse(
  readFileSync(new URL("./emulator-users.json", import.meta.url), "utf8"),
);
const prices = JSON.parse(readFileSync(new URL("./price-records.json", import.meta.url), "utf8"));

async function call(url, init = {}) {
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer owner",
      ...init.headers,
    },
  });
  if (!res.ok) throw new Error(`${init.method || "GET"} ${url} -> ${res.status} ${await res.text()}`);
  return res.json().catch(() => ({}));
}

const value = (v) => {
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(value) } };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number")
    return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (v && typeof v === "object")
    return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, value(x)])) } };
  return { stringValue: String(v ?? "") };
};

const put = (path, data) =>
  call(`${FS}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`, {
    method: "PATCH",
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, value(v)])) }),
  });

async function signUp({ email, password, name }) {
  const r = await call(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo`, {
    method: "POST",
    body: JSON.stringify({ email, password, displayName: name, returnSecureToken: true }),
  });
  return r.localId;
}

// Start clean so the script can be re-run.
await call(`${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: "DELETE" });
await call(`${FS}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });

const s = users.seller;
const sellerId = await signUp(s);
const testerId = await signUp(users.tester); // left un-onboarded on purpose
const a = users.admin;
const adminId = await signUp(a);
// Categories are left empty on purpose: the admin saves them from Admin > Categories.
await put(`users/${adminId}`, {
  name: a.name, businessName: a.businessName, region: a.region, category: a.category,
  phone: "", lookingFor: "", email: a.email, photoURL: "", onboarded: true,
  role: "admin", status: "active", createdAt: new Date(), updatedAt: new Date(),
});

await put(`users/${sellerId}`, {
  name: s.name,
  businessName: s.businessName,
  region: s.region,
  category: s.category,
  phone: "012-345 6789",
  lookingFor: "Packaging, Cooking oil",
  email: s.email,
  photoURL: "",
  onboarded: true,
  role: "user",
  status: "active",
  createdAt: new Date(),
  updatedAt: new Date(),
});

const now = new Date();
const listings = [
  ["Grade B tomatoes", "Food surplus", 60, "kg", "Selangor", 2.8, "damaged"],
  ["Fresh bread surplus", "Food surplus", 23, "packs", "Selangor", 3.5, "new"],
  ["Arabica coffee grounds", "By-product", 40, "kg", "W.P. Kuala Lumpur", 0, "used"],
  ["Clean kraft cartons", "Packaging", 180, "units", "Pulau Pinang", 0.45, "used"],
  ["Used cooking oil drums", "Industrial waste", 12, "drums", "Johor", 15, "used"],
];
for (const [i, [name, category, quantity, unit, location, price, condition]] of listings.entries()) {
  await put(`listings/seed-${i + 1}`, {
    name, category, condition, quantity, remainingQuantity: quantity, unit, location, place: location, price,
    sellerId, seller: s.businessName, business: s.businessName,
    imageURL: "", status: "available", createdAt: now,
  });
}

for (const [i, [category, unit, condition, quantity, pricePerUnit]] of prices.records.entries()) {
  await put(`priceRecords/seed-price-${i + 1}`, {
    category, unit, condition, quantity, pricePerUnit, source: prices.source, createdAt: now,
  });
}

console.log(`${prices.records.length} price records. Seeded: 3 users (admin ${adminId}, seller ${sellerId}, tester ${testerId}), ${listings.length} listings.`);

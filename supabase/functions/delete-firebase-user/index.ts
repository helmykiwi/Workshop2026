import { removeUserPhotos } from "./photos.js";
import { createRemoteJWKSet, jwtVerify, importPKCS8, SignJWT } from "npm:jose@5.10.0";

const PROJECT = "workshop2026-foodlink";
const PREFIX = "projects/" + PROJECT + "/databases/(default)/documents";
const ORIGINS = new Set(["https://workshop2026-foodlink.web.app", "https://workshop2026-foodlink.firebaseapp.com"]);
const jwks = createRemoteJWKSet(new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"));
let access: { token: string; expires: number } | undefined;

class Failure extends Error {
  constructor(public status: number, message: string) { super(message); }
}
async function oauth() {
  if (access && access.expires > Date.now()) return access.token;
  const raw = Deno.env.get("FIREBASE_SERVICE_ACCOUNT");
  if (!raw) throw new Failure(503, "Account deletion setup is not complete.");
  const account = JSON.parse(raw);
  if (account.project_id !== PROJECT) throw new Failure(503, "Backend project configuration is invalid.");
  const key = await importPKCS8(account.private_key, "RS256");
  const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/cloud-platform" })
    .setProtectedHeader({ alg: "RS256" }).setIssuer(account.client_email)
    .setAudience("https://oauth2.googleapis.com/token").setIssuedAt().setExpirationTime("1h").sign(key);
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    signal: AbortSignal.timeout(15000)
  });
  const result = await response.json();
  if (!response.ok) throw new Failure(503, "Backend credentials could not be verified.");
  access = { token: result.access_token, expires: Date.now() + 3000000 };
  return access.token;
}
async function google(host: string, path: string, body?: unknown, method?: string) {
  const response = await fetch("https://" + host + ".googleapis.com/v1/" + path, {
    method: method || (body === undefined ? "GET" : "POST"),
    headers: { Authorization: "Bearer " + await oauth(), "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000)
  });
  const result = response.status === 204 ? {} : await response.json();
  if (!response.ok) {
    if (response.status === 404) throw new Failure(404, "Record does not exist.");
    throw new Failure(502, "Firebase operation failed. Retry Delete to complete removal.");
  }
  return result;
}
const field = (value: string) => ({ stringValue: value });
const commit = (writes: unknown[]) => google("firestore", PREFIX + ":commit", { writes });
async function removeUser(actor: string, uid: string) {
  if (!/^[A-Za-z0-9:_-]{1,128}$/.test(uid)) throw new Failure(400, "Select a valid user.");
  if (actor === uid) throw new Failure(409, "You cannot delete your own account.");
  const admin = await google("firestore", PREFIX + "/users/" + actor);
  if (admin.fields?.role?.stringValue !== "admin" || (admin.fields?.status?.stringValue || "active") !== "active")
    throw new Failure(403, "Administrator access is required.");
  // Mark access blocked before touching Auth. Retried operations can complete partial deletions.
  await commit([
    { update: { name: PREFIX + "/deletedAccounts/" + uid, fields: { deletedBy: field(actor), state: field("pending") } } },
    { update: { name: PREFIX + "/users/" + uid, fields: { status: field("deleted") } }, updateMask: { fieldPaths: ["status"] } }
  ]);
  const found = await google("identitytoolkit", "projects/" + PROJECT + "/accounts:lookup", { localId: [uid] });
  if (found.users?.length) {
    await google("identitytoolkit", "projects/" + PROJECT + "/accounts:update",
      { localId: uid, disableUser: true, validSince: String(Math.floor(Date.now() / 1000)) });
    await google("identitytoolkit", "projects/" + PROJECT + "/accounts:delete", { localId: uid });
  }
  const photosDeleted = await removeUserPhotos(uid, {
    bucket: "workshop2026-foodlink.firebasestorage.app",
    request: async (method: string, path: string) => {
      const response = await fetch("https://storage.googleapis.com/storage/v1" + path, {
        method, headers: {Authorization: "Bearer " + await oauth()}, signal: AbortSignal.timeout(15000)
      });
      return {status: response.status, body: response.status === 204 ? {} : await response.json()};
    }
  });
  for (const [collection, owner] of [["listings", "sellerId"], ["groupBuys", "ownerId"], ["savedReports", "ownerId"]]) {
    for (;;) {
      const result = await google("firestore", PREFIX + ":runQuery", {
        structuredQuery: { from: [{ collectionId: collection }], select: { fields: [] },
          where: { fieldFilter: { field: { fieldPath: owner }, op: "EQUAL", value: field(uid) } }, limit: 100 }
      });
      const docs = result.filter((r: { document?: unknown }) => r.document).map((r: {document:{name:string}}) => r.document);
      if (!docs.length) break;
      await commit(docs.map((d: {name:string}) => ({ delete: d.name })));
    }
  }
  await commit([
    ...["users", "businessLocations", "buyerPreferences"].map(c => ({ delete: PREFIX + "/" + c + "/" + uid })),
    { update: { name: PREFIX + "/deletedAccounts/" + uid, fields: { deletedBy: field(actor), state: field("completed") } } }
  ]);
  return { deleted: true, photosDeleted };
}
Deno.serve(async req => {
  const origin = req.headers.get("origin");
  const headers: Record<string,string> = { "Content-Type": "application/json", "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
  if (origin && ORIGINS.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  const respond = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers });
  if (origin && !ORIGINS.has(origin)) return respond({ error: "Origin is not allowed." }, 403);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return respond({ error: "Use POST." }, 405);
  try {
    const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) throw new Failure(401, "Sign in as an administrator.");
    let payload;
    try { ({ payload } = await jwtVerify(token, jwks, { audience: PROJECT, issuer: "https://securetoken.google.com/" + PROJECT })); }
    catch { throw new Failure(401, "Your login expired. Sign in again."); }
    if (typeof payload.sub !== "string" || !payload.sub) throw new Failure(401, "Invalid login.");
    if (Number(req.headers.get("content-length") || 0) > 1024) throw new Failure(413, "Request is too large.");
    let body;
    try { body = await req.json(); } catch { throw new Failure(400, "Invalid request."); }
    if (!body || typeof body.uid !== "string") throw new Failure(400, "Select a valid user.");
    const caller = await google("identitytoolkit", "projects/" + PROJECT + "/accounts:lookup", { localId: [payload.sub] });
    const identity = caller.users?.[0];
    if (!identity || identity.disabled || Number(payload.iat || 0) < Number(identity.validSince || 0))
      throw new Failure(401, "Your login expired. Sign in again.");
    return respond(await removeUser(payload.sub, body.uid));
  } catch (error) {
    if (error instanceof Failure) return respond({ error: error.message }, error.status);
    console.error("delete-firebase-user failed");
    return respond({ error: "Deletion did not finish. Retry to complete removal." }, 500);
  }
});

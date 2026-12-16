import { createRemoteJWKSet, jwtVerify, importPKCS8, SignJWT } from "npm:jose@5.10.0";

export const PROJECT = "workshop2026-foodlink";
export const PREFIX = "projects/" + PROJECT + "/databases/(default)/documents";
export const ORIGINS = new Set(["https://workshop2026-foodlink.web.app", "https://workshop2026-foodlink.firebaseapp.com"]);
const jwks = createRemoteJWKSet(new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"));
let access: { token: string; expires: number } | undefined;

export class Failure extends Error {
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
export async function google(host: string, path: string, body?: unknown, method?: string) {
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

export async function authenticate(req: Request) {
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) throw new Failure(401, "Sign in to continue.");
  let payload;
  try { ({ payload } = await jwtVerify(token, jwks, { audience: PROJECT, issuer: "https://securetoken.google.com/" + PROJECT })); }
  catch { throw new Failure(401, "Your login expired. Sign in again."); }
  if (typeof payload.sub !== "string" || !/^[A-Za-z0-9:_-]{1,128}$/.test(payload.sub)) throw new Failure(401,"Invalid login.");
  const caller = await google("identitytoolkit", "projects/" + PROJECT + "/accounts:lookup", {localId:[payload.sub]});
  const identity = caller.users?.[0];
  if (!identity || identity.disabled || Number(payload.iat || 0) < Number(identity.validSince || 0))
    throw new Failure(401, "Your login expired. Sign in again.");
  return payload.sub;
}
export async function mayUpload(uid: string) {
  try {
    await google("firestore", PREFIX + "/deletedAccounts/" + uid);
    throw new Failure(403,"This account has been removed.");
  } catch(error) { if (!(error instanceof Failure) || error.status !== 404) throw error; }
  try {
    const profile = await google("firestore",PREFIX + "/users/" + uid);
    if ((profile.fields?.status?.stringValue || "active") !== "active") throw new Failure(403,"This account is inactive.");
  } catch(error) { if (!(error instanceof Failure) || error.status !== 404) throw error; }
}
export function cors(req: Request) {
  const origin = req.headers.get("origin");
  const headers: Record<string,string> = {"Content-Type":"application/json","Vary":"Origin",
    "Access-Control-Allow-Headers":"authorization, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
  if(origin && ORIGINS.has(origin))headers["Access-Control-Allow-Origin"]=origin;
  return {headers,allowed:!origin||ORIGINS.has(origin)};
}

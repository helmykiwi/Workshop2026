import {auth} from "./firebase";
const endpoint = "https://tfpovaymjiopqxgwibck.supabase.co/functions/v1/delete-firebase-user";
export async function deleteFirebaseUser(uid) {
  if (!auth.currentUser) throw Error("Sign in as an administrator.");
  const token = await auth.currentUser.getIdToken();
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {Authorization: "Bearer " + token, "Content-Type": "application/json"},
    body: JSON.stringify({uid}),
    signal: AbortSignal.timeout(120000)
  });
  const result = await response.json();
  if (!response.ok || !result.deleted) throw Error(result.error || "Account removal failed. Retry Delete.");
  return result;
}

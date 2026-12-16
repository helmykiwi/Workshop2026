import { PROJECT, PREFIX, Failure, google, authenticate, cors } from "../_shared/firebase.ts";
import { removeSupabasePhotos } from "../_shared/storage.ts";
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
  const photosDeleted = await removeSupabasePhotos(uid);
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
 const {headers,allowed}=cors(req);
 const respond=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
 if(!allowed)return respond({error:"Origin is not allowed."},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return respond({error:"Use POST."},405);
 try {
   const actor=await authenticate(req);
   if(Number(req.headers.get("content-length")||0)>1024)throw new Failure(413,"Request is too large.");
   let body;try{body=await req.json()}catch{throw new Failure(400,"Invalid request.")}
   if(!body||typeof body.uid!=="string")throw new Failure(400,"Select a valid user.");
   return respond(await removeUser(actor,body.uid));
 }catch(error){
   if(error instanceof Failure)return respond({error:error.message},error.status);
   console.error("delete-firebase-user failed");
   return respond({error:"Deletion did not finish. Retry to complete removal."},500);
 }
});

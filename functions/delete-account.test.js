const {test}=require("node:test");
const assert=require("node:assert/strict");
const {deleteAccount}=require("./delete-account");
function fixture(admin=true,missing=false,failDelete=false){
 const log=[];
 const ref=path=>({path});
 const db={
 doc:ref,
 runTransaction:async fn=>fn({get:async()=>({exists:true,data:()=>({role:admin?"admin":"user"})}),set:(r,d)=>log.push(["set",r.path,d])}),
 collection:()=>({where:()=>({limit:()=>({get:async()=>({empty:true})})})}),
 batch:()=>({delete:r=>log.push(["delete",r.path]),set:(r,d)=>log.push(["set",r.path,d]),commit:async()=>{}})
 };
 const auth={updateUser:async()=>{log.push("disable");if(missing)throw {code:"auth/user-not-found"}},revokeRefreshTokens:async()=>log.push("revoke"),deleteUser:async()=>{log.push("auth-delete");if(failDelete)throw {code:"auth/internal-error"}}};
 return {log,db,auth,actorId:"admin",targetId:"target",fail:(code,message)=>Object.assign(Error(message),{code})};
}
test("requires authentication and rejects non-admins",async()=>{
 for(const f of [{...fixture(),actorId:null},fixture(false)]) {
 await assert.rejects(deleteAccount(f),e=>["unauthenticated","permission-denied"].includes(e.code));
 assert.equal(f.log.length,0);
 }
});
test("rejects self-deletion and invalid identifiers",async()=>{
 for(const targetId of ["admin","bad/path",null]){
 const f={...fixture(),targetId};await assert.rejects(deleteAccount(f));assert.equal(f.log.length,0)
 }
});
test("deletes auth and profile, retaining a tombstone for old tokens",async()=>{
 const f=fixture();assert.deepEqual(await deleteAccount(f),{deleted:true});
 assert.ok(f.log.indexOf("disable")<f.log.indexOf("auth-delete"));
 assert.ok(f.log.some(x=>x[0]==="delete"&&x[1]==="users/target"));
 assert.ok(f.log.some(x=>x[0]==="set"&&x[1]==="deletedAccounts/target"&&x[2].state==="completed"));
});
test("completes cleanup when auth was already removed",async()=>{
 assert.deepEqual(await deleteAccount(fixture(true,true)),{deleted:true});
});
test("retains blocked profile for safe retry after auth failure",async()=>{
 const f=fixture(true,false,true);await assert.rejects(deleteAccount(f));
 assert.ok(f.log.some(x=>x[0]==="set"&&x[1]==="users/target"&&x[2].status==="deleted"));
 assert.ok(!f.log.some(x=>x[0]==="delete"&&x[1]==="users/target"));
});

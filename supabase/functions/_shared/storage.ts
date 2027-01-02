class Failure extends Error {constructor(public status:number,message:string){super(message)}}
export const BUCKET = "sisaniaga-photos";
export function storageBase() {
  const url = Deno.env.get("SUPABASE_URL");
  if(!url)throw new Failure(503,"Photo storage is not configured.");
  return url + "/storage/v1";
}
export async function storage(path:string, method="GET", body?:BodyInit, type="application/json") {
 const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")||"{}").default;
 if(!key)throw new Failure(503,"Photo storage is not configured.");
 return fetch(storageBase()+path,{method,headers:{Authorization:"Bearer "+key,apikey:key,
   "Content-Type":type,"cache-control":"max-age=0"},body,signal:AbortSignal.timeout(20000)});
}
export async function removeSupabasePhotos(uid:string) {
 let count=0;
 for(const kind of ["profilePhotos","listingPhotos"]) {
   const prefix=kind+"/"+uid+"/";
   let done=false;
   for(let page=0;page<100;page++){
     const listed=await storage("/object/list/"+BUCKET,"POST",JSON.stringify({prefix,limit:100,offset:0,sortBy:{column:"name",order:"asc"}}));
     if(!listed.ok)throw new Failure(502,"Unable to list photos. Retry Delete.");
     const items=await listed.json();
     if(!Array.isArray(items))throw new Failure(502,"Invalid photo storage response.");
     if(!items.length){done=true;break;}
     const paths=items.map((item:{name:string,id:string})=>{
       if(!item.id || !item.name || item.name.includes("/") || item.name==="." || item.name==="..")
         throw new Failure(502,"Unexpected photo path. Removal stopped.");
       return prefix+item.name;
     });
     const removed=await storage("/object/"+BUCKET,"DELETE",JSON.stringify({prefixes:paths}));
     if(!removed.ok)throw new Failure(502,"Unable to remove photos. Retry Delete.");
     count+=paths.length;
   }
   if(!done)throw new Failure(503,"Photo removal is incomplete. Retry Delete.");
 }
 return count;
}

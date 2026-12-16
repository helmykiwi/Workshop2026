import { imageExtension } from "./image.ts";
import { removeSupabasePhotos } from "./storage.ts";
const assert=(ok:boolean)=>{if(!ok)throw Error("Assertion failed")};
Deno.test("allows supported signatures and rejects disguised files",()=>{
 assert(imageExtension(new Uint8Array([137,80,78,71,13,10,26,10]),"image/png")==="png");
 assert(imageExtension(new Uint8Array([255,216,255]),"image/jpeg")==="jpg");
 assert(imageExtension(new TextEncoder().encode("RIFF1234WEBP"),"image/webp")==="webp");
 assert(imageExtension(new TextEncoder().encode("<svg/>"),"image/png")===null);
 assert(imageExtension(new Uint8Array([255,216,255]),"image/png")===null);
});
Deno.test("deletes paginated owned photos and preserves other users",async()=>{
 const oldFetch=globalThis.fetch;
 Deno.env.set("SUPABASE_URL","https://test.example");Deno.env.set("SUPABASE_SERVICE_ROLE_KEY","test");
 const objects=Array.from({length:105},(_,i)=>"listingPhotos/alice/"+i+".png");
 objects.push("profilePhotos/alice/a.png","listingPhotos/bob/keep.png");
 globalThis.fetch=async(_url,init)=>{
  const body=JSON.parse(String(init?.body));
  if(String(_url).includes("/object/list/"))return Response.json(objects.filter(p=>p.startsWith(body.prefix)).slice(0,100).map(p=>({name:p.slice(body.prefix.length),id:p})));
  for(const path of body.prefixes){const idx=objects.indexOf(path);if(idx>=0)objects.splice(idx,1)}
  return Response.json({});
 };
 try{assert(await removeSupabasePhotos("alice")===106);assert(objects.length===1&&objects[0].includes("bob"))}
 finally{globalThis.fetch=oldFetch;Deno.env.delete("SUPABASE_URL");Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY")}
});
Deno.test("photo storage errors prevent a successful cleanup",async()=>{
 const oldFetch=globalThis.fetch;
 Deno.env.set("SUPABASE_URL","https://test.example");Deno.env.set("SUPABASE_SERVICE_ROLE_KEY","test");
 globalThis.fetch=async()=>new Response("denied",{status:403});
 try{let failed=false;try{await removeSupabasePhotos("alice")}catch{failed=true}assert(failed)}
 finally{globalThis.fetch=oldFetch;Deno.env.delete("SUPABASE_URL");Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY")}
});

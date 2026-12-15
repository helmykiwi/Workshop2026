import { removeUserPhotos } from "./photos.js";

const assert = (ok, message = "Assertion failed") => { if (!ok) throw Error(message); };
Deno.test("removes every generation in both folders while preserving other users", async () => {
  const objects = Array.from({length: 105}, (_, i) => ({name: "listingPhotos/alice/" + i + ".png", generation: String(i + 1)}));
  objects.push({name:"profilePhotos/alice/logo.png",generation:"500"}, {name:"listingPhotos/alice-other/keep.png",generation:"600"});
  const request = async (method, path) => {
    const url = new URL("https://example.test" + path);
    if (method === "GET") return {status:200,body:{items:objects.filter(o=>o.name.startsWith(url.searchParams.get("prefix"))).slice(0,100)}};
    const name = decodeURIComponent(url.pathname.split("/o/")[1]),generation = url.searchParams.get("generation");
    assert(url.searchParams.get("ifGenerationMatch") === generation);
    const i = objects.findIndex(o=>o.name===name&&o.generation===generation);
    if(i<0)return {status:404,body:{}};
    objects.splice(i,1);return {status:204,body:{}};
  };
  assert(await removeUserPhotos("alice",{bucket:"photos",request})===106);
  assert(objects.length===1&&objects[0].name.includes("alice-other"));
});
Deno.test("missing bucket and repeated deletion succeed with zero photos",async()=>{
  for(const result of [{status:404,body:{}},{status:200,body:{}}])
    assert(await removeUserPhotos("alice",{bucket:"photos",request:async()=>result})===0);
});
Deno.test("permission failures and unexpected paths stop cleanup",async()=>{
  for(const request of [
    async()=>({status:403,body:{}}),
    async()=>({status:200,body:{items:[{name:"profilePhotos/bob/private.png",generation:"1"}]}}),
    async method=>method==="GET"?{status:200,body:{items:[{name:"profilePhotos/alice/a.png",generation:"1"}]}}:{status:403,body:{}}
  ]) {
    let rejected=false;try{await removeUserPhotos("alice",{bucket:"photos",request})}catch{rejected=true}
    assert(rejected);
  }
});

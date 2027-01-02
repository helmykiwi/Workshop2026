import {afterEach,expect,it,vi} from "vitest";
import {suggestListingPrice,recommendBuyers,recommendSupplies} from "./ai";
vi.mock("./backend",()=>({client:{auth:{getSession:async()=>({data:{session:{access_token:"fixture"}}})}}}));
afterEach(()=>vi.unstubAllGlobals());
function answer(data){
 const send=vi.fn(async()=>Response.json({text:JSON.stringify(data)}));
 vi.stubGlobal("fetch",send);
 return send;
}
it("sends a signed request for a unit estimate without multiplying by quantity",async()=>{
 const send=answer({price:0.5,reason:"Each"});
 expect((await suggestListingPrice({name:"boxes",quantity:100,unit:"units"})).price).toBe(0.5);
 expect(send).toHaveBeenCalledWith("/api/gemini",expect.objectContaining({headers:expect.objectContaining({Authorization:"Bearer fixture"})}));
});
it("handles an array response and excludes unknown buyers",async()=>{
 answer([{id:"shop",reason:"Needs boxes"},{id:"unknown"}]);
 const result=await recommendBuyers({},[{id:"shop"}]);
 expect(result.recommendations.map(r=>r.id)).toEqual(["shop"]);
});
it("retains only known supply matches",async()=>{
 answer({recommendations:[{id:"a"},{id:"b"}]});
 expect((await recommendSupplies({},[{id:"b"}])).recommendations.map(r=>r.id)).toEqual(["b"]);
});
it("shows quota feedback without inventing a price",async()=>{
 vi.stubGlobal("fetch",async()=>Response.json({error:"Daily AI limit reached."},{status:429}));
 await expect(suggestListingPrice({})).rejects.toThrow("Daily AI limit reached.");
});

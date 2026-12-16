import {mayViewBuyer} from "./access.js";
const assert=(ok)=>{if(!ok)throw Error("Assertion failed")};
Deno.test("seller can view contact details for their own order",()=>assert(mayViewBuyer("seller",{sellerId:"seller"},{role:"user",status:"active"})));
Deno.test("buyer and unrelated users cannot access buyer contacts",()=>{
 assert(!mayViewBuyer("buyer",{sellerId:"seller"},{role:"user"}));
 assert(!mayViewBuyer("other",{sellerId:"seller"},{role:"user"}));
});
Deno.test("inactive seller or admin is denied",()=>{
 assert(!mayViewBuyer("seller",{sellerId:"seller"},{status:"deleted"}));
 assert(!mayViewBuyer("admin",{sellerId:"seller"},{role:"admin",status:"deactivated"}));
 assert(mayViewBuyer("admin",{sellerId:"seller"},{role:"admin",status:"active"}));
});

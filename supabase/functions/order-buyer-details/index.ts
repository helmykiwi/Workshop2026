import { PROJECT, PREFIX, Failure, google, authenticate, cors } from "../_shared/firebase.ts";
import { mayViewBuyer } from "./access.js";
const values=(doc:any)=>Object.fromEntries(Object.entries(doc.fields||{}).map(([key,value]:any)=>[key,value.stringValue]));
Deno.serve(async req=>{
 const {headers,allowed}=cors(req);
 headers["Cache-Control"]="no-store";
 const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
 if(!allowed)return reply({error:"Origin is not allowed."},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return reply({error:"Use POST."},405);
 try{
  const actor=await authenticate(req);
  if(Number(req.headers.get("content-length")||0)>1024)throw new Failure(413,"Request too large.");
  let body;try{body=await req.json()}catch{throw new Failure(400,"Select a valid order.")}
  const id=body?.orderId;
  if(typeof id!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(id))throw new Failure(400,"Select a valid order.");
  const order=values(await google("firestore",PREFIX+"/orders/"+id));
  const profile=values(await google("firestore",PREFIX+"/users/"+actor));
  if(!mayViewBuyer(actor,order,profile))throw new Failure(403,"Only the seller for this order can view buyer details.");
  if(!/^[A-Za-z0-9:_-]{1,128}$/.test(order.buyerId||""))throw new Failure(404,"Buyer details are unavailable.");
  let buyer;
  try{buyer=values(await google("firestore",PREFIX+"/users/"+order.buyerId))}
  catch(e){if(e instanceof Failure&&e.status===404)return reply({available:false,name:order.buyerName||"Customer"});throw e}
  if(buyer.status==="deleted")return reply({available:false,name:order.buyerName||"Customer"});
  const account=await google("identitytoolkit","projects/"+PROJECT+"/accounts:lookup",{localId:[order.buyerId]});
  return reply({available:true,name:buyer.name||order.buyerName||"Customer",business:buyer.businessName||"",
    phone:buyer.phone||"",email:account.users?.[0]?.email||"",area:buyer.region||""});
 }catch(e){
  if(e instanceof Failure)return reply({error:e.message},e.status);
  return reply({error:"Could not load buyer details. Please try again."},500);
 }
});

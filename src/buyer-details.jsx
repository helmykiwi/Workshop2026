import React,{useState} from "react";
import {auth} from "./firebase";
export default function BuyerDetails({order}) {
 const [open,setOpen]=useState(false),[data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 async function show(){
  if(open){setOpen(false);return}setOpen(true);
  if(data)return;
  setBusy(true);setError("");
  try{
   if(!auth.currentUser)throw Error("Sign in to view buyer details.");
   const response=await fetch("https://tfpovaymjiopqxgwibck.supabase.co/functions/v1/order-buyer-details",{
    method:"POST",headers:{Authorization:"Bearer "+await auth.currentUser.getIdToken(),"Content-Type":"application/json"},
    body:JSON.stringify({orderId:order.id}),signal:AbortSignal.timeout(30000)});
   const result=await response.json();if(!response.ok)throw Error(result.error||"Buyer details unavailable.");
   setData(result);
  }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 return <div className="buyer-contact">
  <button className="button small buyer-details-toggle" type="button" aria-expanded={open} onClick={show}>{open?"Hide buyer details":"Buyer details"}</button>
  {open&&<div className="buyer-details-panel">
   {busy&&<p role="status">Loading buyer details…</p>}
   {error&&<p role="alert">{error} Close and reopen to retry.</p>}
   {data&&(data.available?<><h3>Buyer contact</h3><dl>
    <div><dt>Name</dt><dd>{data.name}</dd></div>
    <div><dt>Business</dt><dd>{data.business||"Not provided"}</dd></div>
    <div><dt>Phone</dt><dd>{data.phone?<a href={"tel:"+data.phone.replace(/[^+0-9]/g,"")}>{data.phone}</a>:"Not provided"}</dd></div>
    <div><dt>Email</dt><dd>{data.email?<a href={"mailto:"+encodeURIComponent(data.email)}>{data.email}</a>:"Not provided"}</dd></div>
    <div><dt>Area</dt><dd>{data.area||"Not provided"}</dd></div>
   </dl><small>Use these details to arrange payment and collection for this order.</small></>:<p>This buyer account is no longer available. Order history is retained.</p>)}
  </div>}
 </div>
}

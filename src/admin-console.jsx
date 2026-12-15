import React, {useEffect, useState} from "react";
import {collection,onSnapshot,doc,updateDoc,deleteDoc,addDoc,serverTimestamp,setDoc} from "firebase/firestore";
import {deleteFirebaseUser} from "./admin-api";
import {db,app} from "./firebase";
import {initializeApp,deleteApp} from "firebase/app";
import {getAuth,createUserWithEmailAndPassword} from "firebase/auth";

export default function AdminConsole({user,categories,ping}) {
 const [tab,setTab]=useState("Users"),[records,setRecords]=useState({users:[],listings:[],groupBuys:[]}),[q,setQ]=useState(""),[role,setRole]=useState(""),[status,setStatus]=useState(""),[edit,setEdit]=useState(null),[busy,setBusy]=useState(false);
 useEffect(()=>{const stops=Object.keys(records).map(name=>onSnapshot(collection(db,name),s=>setRecords(r=>({...r,[name]:s.docs.map(d=>({...d.data(),id:d.id}))})),()=>ping("Unable to load "+name)));return()=>stops.forEach(s=>s())},[]);
 const run=async(fn)=>{setBusy(true);try{await fn();setEdit(null);ping("Saved.")}catch(e){ping(e.message||"Unable to save.")}finally{setBusy(false)}};
 const source=tab==="Users"?"users":tab==="Listings"?"listings":"groupBuys";
 const list=(tab==="Categories"?categories:records[source]).filter(r=>JSON.stringify([r.name,r.businessName,r.email,r.item,r.category]).toLowerCase().includes(q.toLowerCase())&&(!role||(r.role||"user")===role)&&(!status||(r.status||"active")===status));
 const remove=r=>{if(tab==="Categories" && [...records.listings].some(l=>l.category===r.name))return ping("Category is in use. Edit active to false instead.");if(!confirm("Delete "+(r.businessName||r.name||r.item)+"? "+(tab==="Users"?"This permanently deletes the Firebase login, user profile, owned listings and group buys. Order history is retained.":"This cannot be undone.")))return;run(()=>tab==="Users"?deleteFirebaseUser(r.id):deleteDoc(doc(db,tab==="Categories"?"categories":source,r.id)))};
 const begin=r=>setEdit({...r,type:tab});
 const fields=edit?.newUser?["name","businessName","email","password"]:edit?.type==="Users"?["name","businessName","phone"]:edit?.type==="Listings"?(edit.newListing?["name","category","condition","price","quantity","unit","location","sellerId","business"]:["name","category","condition","price","quantity"]):edit?.type==="Group buys"?["item","quantity","unit","deadline","status"]:["name","active"];
 const save=e=>{e.preventDefault();if(edit.newUser){return run(async()=>{const secondary=initializeApp(app.options,"create-user-"+Date.now());let credential;try{credential=await createUserWithEmailAndPassword(getAuth(secondary),edit.email,edit.password);await setDoc(doc(db,"users",credential.user.uid),{name:edit.name.trim(),businessName:edit.businessName.trim(),email:edit.email.trim(),role:"user",status:"active",onboarded:true,region:"Selangor",category:"Other",phone:"",lookingFor:"",photoURL:"",createdAt:serverTimestamp()})}catch(e){if(credential)await credential.user.delete();throw e}finally{await deleteApp(secondary)}})}const data=Object.fromEntries(fields.map(k=>[k,["price","quantity"].includes(k)?Number(edit[k]):k==="active"?edit[k]==="true"||edit[k]===true:String(edit[k]||"").trim()]));
 if(("name" in data&&!data.name)||("item" in data&&!data.item)||("price" in data&&(!Number.isFinite(data.price)||data.price<0))||("quantity" in data&&(!Number.isFinite(data.quantity)||data.quantity<=0)))return ping("Check the required values.");
 if(edit.type==="Listings"){if(edit.newListing){if(!records.users.some(u=>u.id===data.sellerId&&(u.role||"user")==="user"&&(u.status||"active")==="active"))return ping("Choose an active seller account.");return run(()=>addDoc(collection(db,"listings"),{...data,remainingQuantity:data.quantity,status:"available",createdAt:serverTimestamp(),imageURL:""}))}const original=records.listings.find(l=>l.id===edit.id);data.remainingQuantity=original.remainingQuantity+(data.quantity-original.quantity);if(data.remainingQuantity<0)return ping("Quantity cannot be lower than existing reservations.");}
 run(()=>edit.id?updateDoc(doc(db,tab==="Categories"?"categories":source,edit.id),data):addDoc(collection(db,tab==="Categories"?"categories":"groupBuys"),tab==="Categories"?{...data,priceModel:false}:{...data,ownerId:user.uid,ownerName:"Admin",region:"",memberIds:[user.uid],createdAt:serverTimestamp()}))};
 return <main className="workspace-page admin-console">
 <h1>Admin</h1><p>Manage people, stock, group buys and material categories.</p>
 <div className="filters workspace-filters">{["Users","Listings","Group buys","Categories"].map(t=><button key={t} onClick={()=>{setTab(t);setQ("");setRole("");setStatus("");setEdit(null)}} aria-pressed={tab===t}>{t}</button>)}</div>
 <form className="module-form" onSubmit={e=>e.preventDefault()}>
 <label className="field">Search name, business, email or item<input value={q} onChange={e=>setQ(e.target.value)}/></label>
 {tab==="Users"&&<div className="form-grid two"><label className="field">Role<select value={role} onChange={e=>setRole(e.target.value)}><option value="">All roles</option><option>user</option><option>admin</option></select></label><label className="field">Status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{["active","deactivated","deleted"].map(s=><option key={s}>{s}</option>)}</select></label></div>}
 </form>
 {tab==="Listings"&&<button className="button ink" onClick={()=>begin({name:"",category:"Packaging",condition:"used",price:0,quantity:1,unit:"kg",location:"Selangor",sellerId:"",business:"",newListing:true})}>Create listing for seller</button>}
 {tab==="Users"&&<button className="button ink" onClick={()=>begin({name:"",businessName:"",email:"",password:"",newUser:true})}>Create user</button>}
 {tab==="Group buys"&&<button className="button ink" onClick={()=>begin({item:"",quantity:1,unit:"kg",deadline:new Date().toISOString().slice(0,10),status:"open"})}>Add group buy</button>}
 {tab==="Categories"&&<button className="button ink" onClick={()=>begin({name:"",active:true})}>Add category</button>}
 {edit&&<form className="module-form" onSubmit={save}><h2>Edit {tab}</h2>{fields.map(k=><label key={k} className="field">{k}{k==="sellerId"?<select required value={edit[k]} onChange={e=>setEdit({...edit,sellerId:e.target.value,business:records.users.find(u=>u.id===e.target.value)?.businessName||""})}><option value="">Choose seller</option>{records.users.filter(u=>(u.role||"user")==="user"&&(u.status||"active")==="active").map(u=><option key={u.id} value={u.id}>{u.businessName||u.email}</option>)}</select>:<input required type={k==="password"?"password":k==="email"?"email":"text"} minLength={k==="password"?6:undefined} value={String(edit[k]??"")} onChange={e=>setEdit({...edit,[k]:e.target.value})}/>}</label>)}<button disabled={busy} className="button ink">Save changes</button><button type="button" onClick={()=>setEdit(null)}>Cancel edit</button></form>}
 <p role="status">{list.length} records</p>
 <div className="seller-order-table-wrap"><table className="seller-order-table"><thead><tr><th>Name / business</th><th>Details</th><th>Actions</th></tr></thead><tbody>{list.map(r=><tr key={r.id}><td><b>{r.businessName||r.name||r.item}</b><br/>{r.email||r.category||r.region}</td><td>{tab==="Users"? (r.role||"user")+" · "+(r.status||"active"):tab==="Listings"?r.remainingQuantity+" "+r.unit+" · RM "+r.price:tab==="Group buys"?r.quantity+" "+r.unit+" · "+r.status:r.active?"Active":"Inactive"}</td><td><div className="admin-record-actions">
 {r.id===user.uid&&tab==="Users"? "Your account":<><button disabled={busy} onClick={()=>begin(r)}>Edit</button>{" "}
 {tab==="Users"&&<><button disabled={busy} onClick={()=>run(()=>updateDoc(doc(db,"users",r.id),{role:r.role==="admin"?"user":"admin",updatedAt:serverTimestamp()}))}>{r.role==="admin"?"Remove admin":"Make admin"}</button>{" "}</>}
 <button className="text-danger" disabled={busy} onClick={()=>remove(r)}>Delete</button></>}
 </div></td></tr>)}</tbody></table></div>
 {tab==="Users"&&<p>Delete permanently removes the Firebase login and profile, along with owned listings and group buys. Transaction history is retained. Use Create user to add accounts and assign their role here.</p>}
 </main>
}

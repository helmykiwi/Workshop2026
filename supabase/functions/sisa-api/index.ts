import {createClient} from "npm:@supabase/supabase-js@2"
import {BUCKET,storageBase,storage,removeSupabasePhotos} from "../_shared/storage.ts"
import {imageExtension} from "../_shared/image.ts"
const url=Deno.env.get("SUPABASE_URL")!
const db=createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}})
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Cache-Control":"no-store"}
const reply=(body:unknown,status=200)=>Response.json(body,{headers,status})
const fail=(error:string,status=403)=>reply({error},status)
async function record(kind:string,id:string){
 const {data,error}=await db.from("sisa_records").select("data").eq("kind",kind).eq("id",id).maybeSingle()
 if(error)throw error
 return data?.data
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers})
 if(req.method!=="POST")return fail("POST only",405)
 try{
 const token=req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1]
 if(!token)return fail("Sign in first",401)
 const {data:{user},error}=await db.auth.getUser(token)
 if(error||!user)return fail("Session expired",401)
 const uid=user.app_metadata.sisa_id||user.id
 const scoped=createClient(url,Deno.env.get("SUPABASE_ANON_KEY")!,{global:{headers:{Authorization:"Bearer "+token}}})
 const {data:row,error:err}=await scoped.from("sisa_records").select("data").eq("kind","users").eq("id",uid).maybeSingle()
 const profile=row?.data
 if(err||(profile?.status||"active")!=="active")return fail("Inactive account")
 const admin=profile?.role==="admin"
 if(req.headers.get("content-type")?.startsWith("multipart/form-data")){
 const form=await req.formData(),file=form.get("file")
 if(form.get("kind")!=="profilePhotos"||!(file instanceof File)||file.size>=5242880)return fail("Invalid profile photo",400)
 const bytes=new Uint8Array(await file.arrayBuffer()),ext=imageExtension(bytes,file.type)
 if(!ext)return fail("Invalid image",400)
 const path="profilePhotos/"+uid+"/"+crypto.randomUUID()+"."+ext
 const uploaded=await storage("/object/"+BUCKET+"/"+path,"POST",bytes,file.type)
 if(!uploaded.ok)throw Error()
 const check=await db.auth.getUser(token)
 if(!check.data.user||((await record("users",uid))?.status||"active")!=="active"){
 await storage("/object/"+BUCKET,"DELETE",JSON.stringify({prefixes:[path]}))
 return fail("Inactive account")
 }
 return reply({url:storageBase()+"/object/public/"+BUCKET+"/"+path})
 }
 if(!profile)return fail("Please complete onboarding")
 const b=await req.json()
 if(b.action==="buyer"){
 const o=await record("orders",b.orderId)
 if(!o||(!admin&&o.sellerId!==uid))return fail("Not your order")
 const p=await record("users",o.buyerId)
 return reply(p&&(p.status||"active")==="active"?{available:true,name:p.name,business:p.businessName,phone:p.phone,email:p.email,area:p.region}:{available:false})
 }
 if(b.action==="ai"){
 const key=Deno.env.get("GEMINI_API_KEY")
 if(!key)return fail("Gemini key is not configured.",503)
 if(typeof b.prompt!=="string"||b.prompt.length>24000||! /^(You are Sisaniaga|Match this surplus|You are helping a Malaysian SME|Suggest a cautious indicative)/.test(b.prompt))return fail("Unsupported request",400)
 const parts:unknown[]=[{text:b.prompt}]
 if(b.image){
 const {data,mimeType}=b.image.inlineData
 if(typeof data!=="string"||data.length>7000000||!["image/jpeg","image/png","image/webp"].includes(mimeType))return fail("Invalid image",400)
 parts.push({inlineData:{data,mimeType}})
 }
 const quota=await db.rpc("sisa_allow_ai",{target:uid})
 if(!quota.data)return fail("Daily AI limit reached",429)
 const model=Deno.env.get("GEMINI_MODEL")||"gemini-3.5-flash-lite"
 const r=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+model+":generateContent",{method:"POST",headers:{"x-goog-api-key":key,"Content-Type":"application/json"},body:JSON.stringify({contents:[{parts}],generationConfig:{responseMimeType:"application/json",temperature:0.2,maxOutputTokens:2048}}),signal:AbortSignal.timeout(30000)})
 const text=(await r.json()).candidates?.[0]?.content?.parts?.[0]?.text
 return text?reply({text}):fail("Gemini is unavailable",502)
 }
 if(!admin)return fail("Admin only")
 if(b.action==="create"){
 const {data,error}=await db.auth.admin.createUser({email:b.email,password:b.password,email_confirm:true})
 if(error)return fail("Check email and password",400)
 const saved=await db.from("sisa_records").insert({kind:"users",id:data.user.id,data:{name:b.name,businessName:b.businessName,email:data.user.email,role:"user",status:"active",onboarded:true,region:"Selangor",category:"Other",phone:"",lookingFor:"",photoURL:"",createdAt:{seconds:Date.now()/1000}}})
 if(saved.error){await db.auth.admin.deleteUser(data.user.id);throw saved.error}
 return reply({created:true})
 }
 if(b.action==="delete"&&typeof b.uid==="string"&&/^[a-zA-Z0-9_-]{1,128}$/.test(b.uid)&&b.uid!==uid){
 const target=b.uid,previous=await record("users",target)
 if(!previous)return fail("Account not found",404)
 const account=await db.rpc("sisa_account",{target})
 if(account.error)throw account.error
 const blocked=await db.from("sisa_records").update({data:{...previous,status:"deleted"}}).eq("kind","users").eq("id",target)
 if(blocked.error)throw blocked.error
 if(account.data&&(await db.auth.admin.deleteUser(account.data)).error)throw Error()
 const photosDeleted=await removeSupabasePhotos(target)
 if((await db.rpc("sisa_cleanup",{target})).error)throw Error()
 return reply({deleted:true,photosDeleted})
 }
 return fail("Invalid action")
 }catch{return fail("Operation failed. Please retry.",500)}
})

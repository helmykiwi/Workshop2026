import { Failure, authenticate, mayUpload, cors } from "../_shared/firebase.ts";
import { BUCKET, storage, storageBase } from "../_shared/storage.ts";
import { imageExtension } from "../_shared/image.ts";
Deno.serve(async req=>{
 const {headers,allowed}=cors(req);
 const respond=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
 if(!allowed)return respond({error:"Origin is not allowed."},403);
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST")return respond({error:"Use POST."},405);
 let path:string|undefined;
 try{
   const uid=await authenticate(req);
   await mayUpload(uid);
   if(Number(req.headers.get("content-length")||0)>5300000)throw new Failure(413,"Choose an image smaller than 5 MB.");
   const form=await req.formData(),kind=form.get("kind"),file=form.get("file");
   if(!["profilePhotos","listingPhotos"].includes(String(kind)) || !(file instanceof File))throw new Failure(400,"Choose a profile or listing photo.");
   if(!file.size||file.size>=5242880)throw new Failure(413,"Choose an image smaller than 5 MB.");
   const bytes=new Uint8Array(await file.arrayBuffer()),ext=imageExtension(bytes,file.type);
   if(!ext)throw new Failure(400,"Choose a valid JPEG, PNG or WebP image.");
   path=kind+"/"+uid+"/"+crypto.randomUUID()+"."+ext;
   const uploaded=await storage("/object/"+BUCKET+"/"+path,"POST",bytes,file.type);
   if(!uploaded.ok)throw new Failure(502,"Image upload failed. Please try again.");
   // Prevent an upload finishing after a simultaneous account deletion.
   await mayUpload(uid);
   return respond({url:storageBase()+"/object/public/"+BUCKET+"/"+path});
 }catch(error){
   if(path)try{await storage("/object/"+BUCKET,"DELETE",JSON.stringify({prefixes:[path]}))}catch{/* original request still fails */}
   if(error instanceof Failure)return respond({error:error.message},error.status);
   return respond({error:"Image upload failed. Please try again."},500);
 }
});

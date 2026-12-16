import {auth} from "./firebase";
const endpoint="https://tfpovaymjiopqxgwibck.supabase.co/functions/v1/upload-photo";
export async function uploadPhoto(file,kind) {
 if(!auth.currentUser)throw Error("Sign in to upload a photo.");
 if(!["profilePhotos","listingPhotos"].includes(kind))throw Error("Invalid photo type.");
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)||!file.size||file.size>=5242880)
   throw Error("Choose a JPEG, PNG or WebP image smaller than 5 MB.");
 const form=new FormData();form.set("kind",kind);form.set("file",file);
 const response=await fetch(endpoint,{method:"POST",headers:{Authorization:"Bearer "+await auth.currentUser.getIdToken()},
   body:form,signal:AbortSignal.timeout(60000)});
 const data=await response.json();
 if(!response.ok||!data.url)throw Error(data.error||"Photo upload failed.");
 return data.url;
}

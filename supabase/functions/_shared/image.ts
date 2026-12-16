export function imageExtension(bytes:Uint8Array,mime:string) {
 if(mime==="image/png" && [137,80,78,71,13,10,26,10].every((b,i)=>bytes[i]===b))return "png";
 if(mime==="image/jpeg" && bytes[0]===255 && bytes[1]===216 && bytes[2]===255)return "jpg";
 if(mime==="image/webp" && new TextDecoder().decode(bytes.slice(0,4))==="RIFF" && new TextDecoder().decode(bytes.slice(8,12))==="WEBP")return "webp";
 return null;
}

import {url,publishableKey} from "../supabase/public.js";

export default async function handler(req,res) {
  res.setHeader("Cache-Control","no-store");
  const fail=(status,error)=>res.status(status).json({error});
  if(req.method!=="POST")return fail(405,"POST required");
  const authorization=req.headers.authorization;
  if(!/^Bearer [^ ]+$/i.test(authorization||""))return fail(401,"Please sign in.");
  const {prompt,image}=req.body||{};
  if(typeof prompt!=="string"||prompt.length>24000||
    !/^(You are Sisaniaga's (visual listing helper|sourcing assistant)|Match this surplus listing|You are helping a Malaysian SME|Suggest a cautious indicative unit price)/.test(prompt))
    return fail(400,"Unsupported task.");
  const parts=[{text:prompt}];
  if(image){
    const {data,mimeType}=image.inlineData||{};
    if(!["image/jpeg","image/png","image/webp"].includes(mimeType)||typeof data!=="string"||!data.length||data.length>4200000)
      return fail(400,"Choose a smaller JPEG, PNG or WebP.");
    parts.push({inlineData:{data,mimeType}});
  }
  if(!process.env.GEMINI_API_KEY)return fail(503,"AI unavailable.");
  try {
    const quota=await fetch(url+"/rest/v1/rpc/sisa_request_ai",{
      method:"POST",headers:{authorization,apikey:publishableKey,"Content-Type":"application/json"},
      body:"{}",signal:AbortSignal.timeout(8000)
    });
    if(!quota.ok)return fail(quota.status===401?401:403,"Sign in with an active business profile.");
    if(await quota.json()!==true)return fail(429,"Daily AI limit reached.");
    const result=await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",{
      method:"POST",headers:{"x-goog-api-key":process.env.GEMINI_API_KEY,"Content-Type":"application/json"},
      body:JSON.stringify({contents:[{parts}],generationConfig:{responseMimeType:"application/json",temperature:0.2,maxOutputTokens:2048}}),
      signal:AbortSignal.timeout(30000)
    });
    const text=(await result.json()).candidates?.[0]?.content?.parts?.find(p=>p.text&&!p.thought)?.text;
    if(result.status===429)return fail(429,"Gemini usage limit reached. Try again later.");
    if(!text)return fail(502,"Gemini could not answer. Try again later.");
    return res.json({text});
  }catch{return fail(503,"AI service unavailable. Try again later.")}
}

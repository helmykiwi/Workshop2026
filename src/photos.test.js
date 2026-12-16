import {afterEach,expect,it,vi} from "vitest";
import {uploadPhoto} from "./photos";
const {auth}=vi.hoisted(()=>({auth:{currentUser:{getIdToken:vi.fn(async()=>"test-token")}}}));
vi.mock("./firebase",()=>({auth}));
afterEach(()=>vi.unstubAllGlobals());
it("uploads a photo using Firebase login and returns its public URL",async()=>{
 const fetcher=vi.fn(async()=>Response.json({url:"https://example.test/photo.png"}));vi.stubGlobal("fetch",fetcher);
 const file=new File(["test"],"test.png",{type:"image/png"});
 expect(await uploadPhoto(file,"profilePhotos")).toBe("https://example.test/photo.png");
 const [url,request]=fetcher.mock.calls[0];
 expect(url).toContain("/functions/v1/upload-photo");
 expect(request.headers.Authorization).toBe("Bearer test-token");
 expect(request.body.get("kind")).toBe("profilePhotos");
 expect(request.body.get("file").name).toBe("test.png");
});
it("rejects invalid type and target folders before sending data",async()=>{
 const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
 await expect(uploadPhoto(new File(["x"],"x.svg",{type:"image/svg+xml"}),"profilePhotos")).rejects.toThrow();
 await expect(uploadPhoto(new File(["x"],"x.png",{type:"image/png"}),"someoneElse")).rejects.toThrow();
 expect(fetcher).not.toHaveBeenCalled();
});
it("reports backend upload failures",async()=>{
 vi.stubGlobal("fetch",vi.fn(async()=>Response.json({error:"Account inactive"},{status:403})));
 await expect(uploadPhoto(new File(["x"],"x.png",{type:"image/png"}),"listingPhotos")).rejects.toThrow("Account inactive");
});

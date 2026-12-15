/** Delete only application-owned photo paths for this Firebase UID. */
export async function removeUserPhotos(uid, { bucket, request }) {
  if (!/^[A-Za-z0-9:_-]{1,128}$/.test(uid)) throw Error("Invalid user ID.");
  let deleted = 0;
  const base = "/b/" + encodeURIComponent(bucket) + "/o";
  for (const root of ["profilePhotos", "listingPhotos"]) {
    const prefix = root + "/" + uid + "/";
    let finished = false;
    for (let page = 0; page < 50; page++) {
      const query = new URLSearchParams({ prefix, maxResults: "100", versions: "true" });
      const listing = await request("GET", base + "?" + query);
      // A project without an initialized Storage bucket has no photos to remove.
      if (listing.status === 404) { finished = true; break; }
      if (listing.status !== 200) throw Error("Photo listing failed. Retry Delete to finish.");
      const items = listing.body.items || [];
      if (!items.length) { finished = true; break; }
      for (let offset = 0; offset < items.length; offset += 10) {
        const results = await Promise.all(items.slice(offset, offset + 10).map(async item => {
          if (typeof item.name !== "string" || !item.name.startsWith(prefix) || !item.generation)
            throw Error("Unexpected photo path. Deletion stopped.");
          const query = new URLSearchParams({ generation: item.generation, ifGenerationMatch: item.generation });
          const result = await request("DELETE", base + "/" + encodeURIComponent(item.name) + "?" + query);
          if (result.status !== 204 && result.status !== 404)
            throw Error("Photo removal failed. Retry Delete to finish.");
          return result.status === 204 ? 1 : 0;
        }));
        deleted += results.reduce((n, value) => n + value, 0);
      }
    }
    if (!finished) throw Error("Photo cleanup reached the per-request limit. Retry Delete to continue.");
  }
  return deleted;
}

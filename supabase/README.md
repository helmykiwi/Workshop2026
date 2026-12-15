# Supabase account deletion

The Edge Function delete-firebase-user runs in the existing free Supabase project tfpovaymjiopqxgwibck. It verifies Firebase JWT issuer, audience and signature, checks account revocation and reads the caller's current admin role from Firestore. Supabase gateway JWT verification is disabled because the function validates Firebase tokens itself.

The dedicated Google identity sisaniaga-supabase has Firebase Authentication Admin and Datastore User permissions. Its key belongs only in the Supabase FIREBASE_SERVICE_ACCOUNT secret. Do not commit or expose this key in the frontend.

The function blocks the target's access before removing its Firebase Auth identity, profile, listings, group buys, saved reports, public location and buyer preferences. Transaction records remain. Owned profilePhotos and listingPhotos are removed, including prior object versions. A Firestore deletion marker prevents old login tokens from rebuilding a deleted profile. Failed cleanup can be retried. An admin cannot delete their own account.

Deployment status

- Edge Function deployed. Requests without login and with invalid JWT return 401. Unapproved origins return 403. Firebase Hosting CORS preflight returns 204.
- FIREBASE_SERVICE_ACCOUNT is installed in encrypted Edge Function secrets.
- Live tests confirmed normal-user denial (403), self-deletion denial (409), actual Auth removal (zero remaining accounts), and removal of all six associated Firestore record types (404). Testing used a newly created disposable identity.

For future releases, test a normal-user denial, admin self-deletion denial and deletion of a newly created disposable Firebase Auth user plus seeded profile/listing/group records. Confirm Auth lookup reports no account and stale-token writes fail. Then deploy Firestore rules and Hosting. Cloud Functions and Blaze are not required for this path.

# Supabase photos and permanent account deletion

Project tfpovaymjiopqxgwibck uses the existing Free organization. Firebase still provides authentication, Firestore data and website hosting. Supabase Edge Functions provide upload and account deletion, and Supabase Storage stores photos.

## Bucket

sisaniaga-photos is public, with a 5 MB limit and JPEG, PNG and WebP allowlist. Profile and listing images were already intended for public display. New paths are profilePhotos/{Firebase UID}/{random UUID}.{extension} and listingPhotos/{Firebase UID}/{random UUID}.{extension}.

There are no client write policies on storage.objects. The upload-photo function verifies the Firebase JWT signature, issuer and audience, checks identity revocation and Firestore account status, validates file size and signature, and creates a server-selected path. The Supabase server credential is available only in the Edge Function environment. The client sends its Firebase token and multipart file, never a service key.

Before and after upload, the function checks deletion markers to handle concurrent account deletion. Invalid or removed accounts cannot upload.

## Account deletion

delete-firebase-user checks current admin permissions and prevents self-deletion. It blocks the target, removes Firebase Auth, removes all Supabase photos in the target's two folders, then deletes the profile, owned listings/group buys/saved reports, location and buyer preferences. Orders and enquiries remain historical records. External Google profile pictures are outside the app's ownership.

Removal lists and deletes objects using the Storage API, with pagination. It does not delete Storage metadata directly through SQL. Failed cleanup can be retried, and the deletion marker prevents old tokens from rebuilding the account.

## Verification and deployment

Live tests uploaded two PNG images, read identical bytes from their public URLs, deleted the temporary account and confirmed photosDeleted = 2, no remaining Storage objects, no Firebase Auth record, and rejection of the old token. Invalid images/folders and anonymous uploads were rejected. Tests use disposable accounts.

Deploy upload-photo and delete-firebase-user with their _shared dependencies. verify_jwt=false is intentional because each endpoint validates Firebase JWTs itself. FIREBASE_SERVICE_ACCOUNT must remain an encrypted function secret. The dedicated Google identity requires Firebase Auth Admin and Datastore User access. Firebase Storage is no longer used for photos.

The Free plan has usage limits. No Firebase Blaze upgrade is required for this architecture.

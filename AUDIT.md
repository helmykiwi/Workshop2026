# Sisaniaga functional audit

15 December 2026 · Branch feature/sisaniaga · Based on e802bfb (PR #3)

The release candidate includes both phases. The production landing page returned HTTP 200 with the previous FoodLink title. Production accounts, orders, rules, hosting and stored photos were left unchanged.

## Evidence by module

| Module | Verified in local Chrome | Automated coverage and remaining checks |
| --- | --- | --- |
| User management | Email login, onboarding screen, edit business name, admin promotion and removal, deactivation and reactivation observed in a second browser session | Rules cover profile creation, self-promotion, role and status changes. Complete a fresh signup and Google sign-in on staging. Deactivation retains the Auth identity and public content. |
| Listings and inventory | Published a text listing, found it in Sales, renamed it, deleted it and confirmed the row disappeared | Rules cover ownership, quantity and stock preservation. Verify image upload, removal of orphaned files and AI analysis separately. Category agreement compares saved choices with AI suggestions, not independently verified accuracy. |
| Marketplace and orders | Buyer reserved Grade B tomatoes and changed quantity to 3 kg. Seller marked collection. Reports showed RM 8.40 at RM 2.80/kg. | Tests cover overselling, single stock deduction per order, cancellation, replay and deleted listings. Buyer preference ownership tested. Live recommendation quality unverified. Orders have cancellation and collection states. No payment processor is involved. |
| Map and communication | Published, changed and removed a pickup point. Sent, edited, read and deleted an enquiry across two sessions. | Rules cover coordinates, participant access and immutable ownership. Map tiles and accuracy of real addresses need a network check. Published locations are public. |
| Reporting and administration | Created, renamed and deleted saved filters. Generated a PDF. Completed mass and estimated waste were 3 kg for one exchanged listing. Admin dashboard and role/status controls opened. | Tests cover report privacy, category CRUD permissions, price records, date and category filters, order status, unit separation, historical orders and seller revenue. PDF generation was checked without reviewing every printed layout. |

## Corrections and interpretation

- Reservations now check for changed price and listing details. Firestore binds each new order to its own stock adjustment. Existing order changes still use transactions.
- Completed sales count only the seller's collected orders for members and all collected orders for admins. Non-cancelled value also includes reservations and personal purchases. Neither metric confirms payment.
- Reports use UTC creation dates. Reversed ranges block saving and printing. Stock is current stock for listings created in the selected window, not a historical balance. Impact uses completed kg only. Estimates assume that mass would otherwise have been discarded.
- Profile changes now follow live account state. Profile saves send editable fields only. Disabled accounts retain access to their own status. Owners can remove group buys, and membership updates use atomic array union.
- The landing page now shows actual stock and separate paths to browse and sign up. No horizontal page overflow was detected at 360, 390, 768 and 1366 pixels on the landing page or at 360 and 1366 on the seller and admin navigation pages.

## Remaining release checks

1. Test Google OAuth, App Check, Firebase Storage and live AI calls on staging with approved test accounts. Confirm supported model availability, upload rejection, photo replacement and cleanup after deletion. Storage rules currently check ownership and file properties independently of profile deactivation.
2. Category usage checks run in the admin interface. Firestore does not enforce cross-collection reference counts. Concurrent changes can leave stale category names. Introduce transactional reference tracking before treating this as a database guarantee.
3. Group deadline checks are in the UI. Validate deadlines server-side for strict enforcement. Test concurrent reservations under load and fractional quantities for rounding at the chosen business precision.
4. Verify keyboard and screen-reader flows, mobile Safari, printed page breaks, and large catalogs. Several screens subscribe to whole collections. Measure reads and introduce pagination as the catalog grows.

## Repeatable checks

Run npm ci, npm run build, npx vitest run src and npm run test:rules with Java 21. The build succeeded with warnings. Eight unit tests and 24 Firestore emulator tests passed. Browser checks used disposable local accounts and seeded data. Do not seed production.

## Admin moderation and AI update

The admin console now provides account search and role/status filters, account creation, profile editing, role changes, and deletion of application access with restoration. Deleted accounts keep their Firebase Auth identity and transaction history. Permanent Auth deletion requires a trusted backend. This project currently has no billing account enabled.

Admins can create listings for active sellers, edit listing details and quantity while preserving reserved stock, and delete listings. Group buys support create, view, edit and delete. Categories support create, view, edit and delete with a current-listing usage check. Self-demotion and self-deletion are blocked. Existing orders are retained after a listing or account is removed.

The Price data panel and regression price suggestion have been removed from the application. Sellers can request a Gemini unit price estimate, review the reason, and adjust it before publishing. The model is gemini-3.5-flash-lite, with JSON responses and a 30-second request timeout.

Live backend calls succeeded for image listing analysis, image search, buyer recommendations, supply recommendations and unit price estimation. These tests used a temporary registered App Check debug token, which was revoked after testing. Normal reCAPTCHA attestation failed in automated headless Chrome. Normal-browser attestation remains a separate verification requirement. App Check enforcement was preserved.

Validation includes 12 application/unit tests, 28 Firestore rules tests, a production build, admin tab/search checks and seller price-button rendering in Chrome. Desktop and 390px layouts were checked. Database rules protect admin creation/editing and deleted account access.

## Permanent account deletion backend (pending deployment)

The deleteUserAccount callable checks the caller's current active admin role and rejects self-deletion. It blocks the target's app access, disables the Auth identity, revokes refresh tokens, deletes Firebase Auth, then removes the profile, business location, buyer preferences, owned listings, owned group buys and saved reports. Orders and enquiries are retained as historical transaction records. Uploaded Storage objects are not removed by this function.

A deletedAccounts marker prevents stale ID tokens from recreating the removed profile. Auth deletion and database cleanup are retryable because an already-missing Auth identity is accepted. Removing an account is irreversible. New signup can create a fresh identity.

Five backend tests, 12 application tests and 29 Firestore rules tests pass. Deployment was attempted and rejected by Firebase because workshop2026-foodlink is on the Spark plan. Blaze is required for Cloud Functions and Artifact Registry. Available Cloud Billing accounts were all closed. The callable and the matching browser changes have not been deployed. The live Delete action retains its previous behavior until billing is enabled and this release is deployed.

After activating billing, deploy functions:admin first, then firestore and hosting from this branch. Verify deletion with a disposable account before using it on a real account.

## Supabase backend activated

FIREBASE_SERVICE_ACCOUNT is installed as an encrypted Supabase secret. The live function rejected an admin's self-deletion with 409 and a normal user's deletion request with 403. Deleting a newly created disposable test identity returned 200. Firebase Auth lookup then returned zero accounts, and Firestore returned 404 for its profile, listings, group buys, saved reports, location and buyer preferences.

The project uses the existing Free Supabase organization. No Firebase Blaze upgrade was made. Orders and enquiries remain historical records. Uploaded Storage files are outside this deletion scope.

## Photo deletion update

Account deletion now removes all versions beneath profilePhotos/{uid}/ and listingPhotos/{uid}/ in the configured Firebase Storage bucket before database cleanup is marked complete. Deletion is scoped by folder and object generation. Photo errors stop the deletion workflow so it can be retried. The backend identity has only Storage object list/delete permissions, restricted to the configured photo bucket.

Three Deno tests passed, including 106 owned objects, multiple listing pages, other-user isolation, missing bucket, and permission failure. The configured bucket workshop2026-foodlink.firebasestorage.app does not currently exist in the live project, which has no Storage buckets. Therefore real-photo upload/deletion could not be demonstrated. A live disposable account was successfully deleted with photosDeleted equal to zero. Initializing an upload destination is a separate outstanding requirement.

## Supabase Storage migration completed

Profile onboarding, profile editing and listing uploads now use upload-photo and the public sisaniaga-photos bucket. Firebase Storage client usage was removed. JPEG, PNG and WebP files below 5 MB are authenticated using Firebase tokens, validated by signature and saved under server-generated user paths.

The deletion backend now removes Supabase photos before completing database cleanup. Three Storage tests verify 106 files across multiple pages, isolation of other users, signature rejection and failure handling. Live tests uploaded and downloaded two PNG files with matching bytes, persisted their URLs to test profile/listing records, deleted the account with photosDeleted=2, confirmed zero objects remained, and confirmed no Auth account remained. Anonymous, invalid-image, invalid-folder and removed-account uploads were rejected.

All tests used disposable data. The Storage bucket is public because profile and marketplace listing photos are publicly displayed. Server credentials are never sent to clients. The previously documented missing-Firebase-bucket limitation is resolved through Supabase Storage.

Post-deployment browser verification also passed. A disposable user uploaded and saved a profile photo, then published a listing with a photo through the live forms. Both images rendered successfully and their stored URLs pointed to Supabase Storage. Deleting that account through the admin backend removed both photos, the listing and the account. Storage reported zero remaining test objects. Test credentials and local fixture files were removed.

## Listing form and buyer contact update

New listings temporarily omit image upload and image analysis. Existing listing images remain visible and profile-photo upload remains available. AI unit-price suggestions remain on the listing form.

Buyer details is available in Orders > Customer orders and the Sales customer-order table. The order-buyer-details Edge Function verifies the caller's Firebase token and current account status, then permits only that order's seller or an active admin. It returns current buyer name, business, phone, authenticated email and region, including for existing orders. Missing values are labelled Not provided. Deleted buyer profiles display an unavailable message.

Map & messages is renamed Pickup & enquiries. The tabs now explain pickup locations, received enquiries and sent enquiries. This feature publishes business pickup points and sends listing-specific questions before an order. Enquiries are not a full threaded chat.

Three access tests pass. A live disposable seller retrieved matching contact details (200), and the disposable buyer was denied (403). No broad Firestore profile-read access was added.

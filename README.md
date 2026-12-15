# Workshop2026 — Sisaniaga

Sisaniaga is a circular-supply marketplace for Malaysian SMEs. Businesses list surplus stock, discover nearby supply, reserve items, join group buys, and review transactions.

Live site: https://workshop2026-foodlink.web.app/

## Run locally

```bash
npm install
npm run dev
```

`npm run dev` uses the Sisaniaga Firebase project. For local-only development, the Firebase emulator setup keeps data separate from live users:

```bash
npm run emulators   # Auth, Firestore and Storage at 127.0.0.1
npm run seed:emu    # local test users and records
npm run dev:emu     # app connected to the local emulators
```

## Admin dashboard

The Admin page lets administrators manage user roles and access, remove listings, review stock by category, manage material categories, and maintain price records. A price suggestion is enabled only after the category and unit have enough real price records; it is a simple regression estimate, not an AI prediction.

To appoint the first administrator, use a trusted Firebase service account and run `node scripts/make-admin.mjs <existing-account-email>`. This only updates the matching Sisaniaga profile's role and status. After that, admins can grant or remove admin access in the dashboard.

## Firebase

- Project: `workshop2026-foodlink` (display name: `Workshop2026`)
- Firestore stores profiles, listings, orders, group buys, categories, price records, business locations, enquiries, buyer preferences, and saved reports.
- Hosting serves the production Vite build; App Check remains enabled for the live app.

Deploy to Sisaniaga explicitly with `npm run build && npx firebase deploy --project workshop2026-foodlink --only hosting,firestore`.

## Workshop modules

| Module (owner) | Where to find it | Supported work |
| --- | --- | --- |
| User management (Erica) | Sign up, business profile, Admin → Users | Register a business, edit a profile, assign user/admin roles, deactivate accounts, and view users by role/status. Buying and selling are activities available to ordinary users. |
| Listing and inventory (Azim) | List surplus, Sales, Reports & impact | Photo analysis suggests name, category and possible alternative uses. Sellers review suggestions, edit name/category/condition/price/quantity and remove listings. Reports separate stock by category and unit and show AI category agreement. |
| Marketplace and orders (Zulhelmy) | Browse, Orders, Sales → Recommended buyers | Reserve stock, adjust purchase quantities, cancel confirmed orders, and mark customer orders collected. Quantity edits and cancellations update stock atomically. AI buyer recommendations use explicitly shared business needs. |
| Map and communication (Nisa) | Map & messages | Publish, edit or remove a public pickup location; view OpenStreetMap pins; send/edit enquiries, mark received messages read and delete enquiries. Reports show listings per area and enquiries per listing. |
| Reporting and administration (Azim) | Reports & impact, Admin | Create, update and delete named report filters; filter by category, order status and dates; print or save PDF using the browser print dialog. Admins manage categories, including removing unused categories. |

Buyer recommendations are opt-in through **Business profile → Let sellers find your business**. Business names, areas and buying needs are visible to signed-in members; private user profiles are not exposed to the matching model. Locations are public only after the owner publishes them. Map tiles need internet access. AI features use the existing Firebase AI Logic service and show an error if it is unavailable.

Only sellers mark orders collected (`completed`). Completed and cancelled orders cannot be reopened. Cancelling a confirmed order restores stock once; if its listing was deleted, cancellation preserves the order history without recreating inventory. Price, identity and item details on existing orders remain immutable. Older orders may lack a saved category; category-filtered reports use the current listing category when available.

Reports cover a member's own listings plus purchases/sales; admins see platform-wide listings/orders/enquiries. Saved reports store filters, not frozen historical snapshots. Non-cancelled order value is not payment received. ESG mass includes completed orders explicitly measured in kg, with no assumed conversions from other units. Estimated waste saved equals that reused mass under an explicit assumption of otherwise-discarded material; it is not audited. AI category agreement compares the original suggestion with the saved category, not an independent accuracy benchmark.

### Verification

`npm run build` builds the web app. `npx vitest run src/pricing.test.js src/workshop-data.test.js` checks price calculations and report aggregation. `npm run test:rules` exercises roles, inventory transactions, message privacy, locations and report ownership using the Firestore emulator; Firebase CLI requires Java 21 or newer on `PATH`.

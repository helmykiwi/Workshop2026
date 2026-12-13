# Workshop2026 — FoodLink

FoodLink is a circular-supply marketplace for Malaysian SMEs. Businesses list surplus stock, discover nearby supply, reserve items, join group buys, and review transactions.

Live site: https://workshop2026-foodlink.web.app/

## Run locally

```bash
npm install
npm run dev
```

`npm run dev` uses the FoodLink Firebase project. For local-only development, the Firebase emulator setup keeps data separate from live users:

```bash
npm run emulators   # Auth, Firestore and Storage at 127.0.0.1
npm run seed:emu    # local test users and records
npm run dev:emu     # app connected to the local emulators
```

## Admin dashboard

The Admin page lets administrators manage user roles and access, remove listings, review stock by category, manage material categories, and maintain price records. A price suggestion is enabled only after the category and unit have enough real price records; it is a simple regression estimate, not an AI prediction.

To appoint the first administrator, use a trusted Firebase service account and run `node scripts/make-admin.mjs <existing-account-email>`. This only updates the matching FoodLink profile's role and status. After that, admins can grant or remove admin access in the dashboard.

## Firebase

- Project: `workshop2026-foodlink` (display name: `Workshop2026`)
- Firestore stores profiles, listings, orders, group buys, categories, and price records.
- Hosting serves the production Vite build; App Check remains enabled for the live app.

Deploy to FoodLink explicitly with `npm run build && npx firebase deploy --project workshop2026-foodlink --only hosting,firestore`.

## Orders and communication (phase one)

**Orders** separates purchases and customer orders. Buyers can change confirmed quantities; either participant can cancel a confirmed order. Sellers mark collected orders completed. Stock updates happen atomically with order changes, and cancellation restores stock only once. Completed or cancelled orders cannot be reopened. If a listing was removed, cancellation preserves the order history without recreating inventory.

**Map & messages** lets members publish, edit and remove a public pickup address and coordinates, view published OpenStreetMap pins, and send enquiries about available listings. Senders can edit messages; recipients mark them read; either participant can delete an enquiry for both participants. Published pickup details are public. Private messages are restricted to participants and administrators. Map tiles need internet access.

User management and the existing admin dashboard remain available. Remaining inventory AI additions, opt-in buyer recommendations, saved reports and ESG reporting are kept for the next phase. This branch does not deploy Firebase services.

Run `npm run build` and `npm run test:rules` before deployment. Firestore emulator tests require Java 21 or newer on PATH. Deploy Hosting and Firestore rules together after merging.

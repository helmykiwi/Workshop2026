# SisaNiaga

B2B surplus marketplace for Malaysian SMEs (Workshop 2, group K12). Businesses list surplus stock, by-products or industrial waste, and other businesses reserve what they need.

Live site: https://sisaniaga.web.app/ (after the first deploy)

## Run locally

```bash
npm install
npm run dev
```

`npm run dev` talks to the real `sisaniaga` Firebase project.

### Local Firebase emulators (recommended for testing)

Needs Java 21+. Run each in its own terminal:

```bash
npm run emulators   # Auth, Firestore, Storage on 127.0.0.1 (UI: http://127.0.0.1:4000)
npm run seed:emu    # test accounts, listings; logins in scripts/emulator-users.json
npm run dev:emu     # app against the emulators (project demo-sisaniaga)
```

Rules tests: `npm run test:rules`. Price model tests: `npx vitest run src`.

## Price suggestion

- Admins enter price records in Admin > Price data (category, unit, condition, quantity, price per unit, source).
- `src/pricing.js` fits one least-squares model per category + unit (condition + ln(quantity)) and reports its leave-one-out MAE. The Sell form shows *prediction ± MAE* for categories marked "Price model"; sellers can always set their own price.
- `notebooks/price_model.ipynb` refits the same model with scikit-learn in Colab from the CSV export (Admin > Price data > Export CSV).
- `scripts/price-records.json` holds 24 illustrative records for testing; replace them with real prices.

## Sample data on the live project

`node scripts/seed-live.mjs` (dry run), `--write`, `--delete`, `--make-admin <email>`. Needs a service account key in `GOOGLE_APPLICATION_CREDENTIALS`; see the comment at the top of the script.

## Firebase

- Project: `sisaniaga`
- Firestore stores profiles, listings and orders; Storage holds listing and profile photos (needs the Blaze plan).
- Hosting serves the production Vite build.
- Roles: every account is a `user` (can buy and sell); `admin` accounts get the Admin page (users, listings, categories). Make the first admin by hand: Firebase console > Firestore > `users/<your uid>` > add field `role` = `admin`. After that, admins promote others from the Admin page.

Deploy with `npm run build && npx firebase deploy`. Without Blaze (no Storage bucket), use `npx firebase deploy --only hosting,firestore`.

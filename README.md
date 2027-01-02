# Sisaniaga

React and Vite frontend on Vercel. Supabase provides PostgreSQL, Auth, Storage and Edge Functions.

## Development
Use Node 22 or newer. Run `npm ci`, `npm run verify` and `npm run dev`.
The browser uses the public project URL and publishable key in src/backend.js. This connects to the shared database. Use a separate project for destructive testing.

## Backend
Apply supabase/migrations in order and provision the photo bucket with supabase/storage-bucket.sql. Deploy sisa-api with gateway JWT verification disabled only because the function explicitly verifies the bearer token via Supabase Auth and queries the caller profile under RLS. The service role stays in the function environment.

sisa_records stores one JSONB payload per kind and ID. RLS filters reads. The sisa_write RPC controls mutations and locks stock rows during reservations, changes and cancellations. Legacy IDs reside in server-controlled app metadata. New accounts use their Auth UUID. Clients refresh after writes, on tab activation and every 30 seconds while visible.

Configure GEMINI_API_KEY as a sensitive Vercel production variable. The /api/gemini function checks the caller through Supabase before invoking Gemini. Never put private credentials in VITE variables. AI accepts up to 20 requests per account per UTC day.

## Hosting
Use the Vite preset with dist as output. Set the Supabase Auth site URL and allowed redirects to the permanent HTTPS origin before testing confirmation and password recovery. Configure SMTP for real user email delivery. The login dialog reads the Google provider status from Supabase Auth. Configure the OAuth callback in Google Cloud before enabling the provider.

The import was a snapshot. Reconcile any later changes before closing the previous service. Do not enable both storefronts for live orders at the same time.

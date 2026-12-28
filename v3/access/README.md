# V3 Field Test · remembered access

Two independent HTTPS origins for owner and staff. Both connect to the same four existing Field Test books via the private Google Apps Script **API executable**. The original web deployment stays restricted. No public doPost, Google account on the tablet, or access tokens in the browser. No demo data. This source does not provision hosting by itself.

## Build and verify

From the repository root run the following with Node 24.

    node v3/build.mjs field
    node v3/empty.mjs field
    node v3/test.mjs
    cd v3/access
    npm ci
    npm run build
    npm test

The build uses the reviewed HTML handlers in field-dist, with their template variables rendered only from allowlisted routes. Keep bundle.mjs and local configuration out of Git. Tests run with isolated SQLite, simulated Google responses and dummy secrets. Do not publish this directory to Pages.

## One-time operator setup

1. Verify the private Apps Script project ID and source against the Field Test release. Preserve the previous version. Add Gateway.gs beside the existing Field Test code, check permissions, then version a separate owner-only API executable. Preserve existing web deployment, properties and triggers. No anonymous access. Do not use Official, V2, a service account, or a web app /exec ID.
2. Follow https://developers.google.com/apps-script/api/how-tos/execute to use the same standard Google Cloud project for the script and OAuth client. Review any consent or reauthorization impact first. Enable Apps Script API. Obtain owner offline authorization for only the scopes required by the existing script. The OAuth client and refresh grant are server secrets. Verify that the owner identity is available to the API executable. Check grant lifetime before rollout.
3. Authenticate Wrangler to the approved Cloudflare account. Create a private dedicated D1 database using npx wrangler d1 create padova-access-field. Run node configure.mjs SUBDOMAIN D1_UUID with the workers.dev subdomain and the new database ID. Inspect both generated configs. Apply schema.sql once to this empty database with npx wrangler d1 execute padova-access-field --remote --config manager.local.json --file schema.sql.
4. Dry run both configurations with npx wrangler deploy --dry-run --config manager.local.json and the equivalent staff.local.json. Publish to two unused worker names only. The initial registration route fails closed without SETUP. Use Wrangler secret put interactively per configuration for FIELD_API (API executable deployment ID), CLIENT_ID, CLIENT_SECRET, REFRESH_TOKEN and DEVICE_KEY (same random 32 bytes encoded as 64 lowercase hex characters on both). Protect both worker environments as privileged. Use managed secret storage. Never paste values into chat, tickets, Git, or URLs.
5. Set SETUP only on the manager worker to a fresh random 32-byte secret. Register the owner's passkey on the final HTTPS hostname using this secret once. Remove SETUP immediately. Verify sign-in on a second personal device with the synced passkey. Losing all passkey copies requires a verified operator recovery and session reset. Do not delete the database to recover.
6. On management open All modules → Device management → Connect a staff tablet. This registers the server-side stock service key only if no other registration is active. If an old device exists, review it with management before replacing it. Enter the single-use eight-digit code on the staff site within five minutes. Keep normal browser site storage enabled. Both sessions require HTTPS and expire after 30 days for management or 90 for staff. Signed-out, revoked or cleared sessions require renewed authentication.
7. Verify both links on real devices, including a signed-out tablet browser after restart. Verify staff can only access stock and dispatch, owner session expiry, revocation, wrong or expired pairing codes, the owner dashboard, loading times, authorization expiry and safe retry. Use disposable fixtures for submissions. Confirm the old URLs and registrations separately. Session revocation stops new requests, not data already on screen. Check Cloudflare quotas and Google token lifetime before relying on the service.

## Rollback

Disable both new workers. Revoke the dedicated grant and new sessions and retire the API deployment. Preserve the existing V3 Field Test web version, journal, original workbook data and pending transactions. Do not promote this to Official.

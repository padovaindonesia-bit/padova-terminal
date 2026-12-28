# V3 Field Test websites

This build supersedes the earlier private API executable experiment in README.md for the two Sites deployments. It never publishes to the original terminal or GitHub Pages. Never use an Official build, the original /exec ID, an unrestricted Sheet endpoint or a client-side secret.

## Local verification

From the repository root use Node 24.

    node v3/build.mjs field
    node v3/empty.mjs field
    node v3/test.mjs
    cd v3/access
    npm ci
    npm run build
    npm test
    node website.mjs
    node bridge.mjs   # tests only, registration disabled without fingerprints
    node --test web.test.mjs
    node integration.mjs

The inherited V3 suites run in memory. The website tests use SQLite, an isolated DOM, simulated network calls and disposable keys. The DOM substitutes the missing dialog and canvas methods. The gateway suite executes the built script against in-memory workbook services. Never deploy a test harness. Browser tests are still required for camera, printable documents, mobile layout, site cookies and hosting permissions.

## Release configuration

- Management origin is padova-v3-management.pastelcrust256.chatgpt.site. Keep Sites access restricted to the one owner. Set OWNER_PRIVATE to confirmed only after checking this policy. Use the platform's authenticated user ID. The first browser to register binds the owner identity and browser session. Register from the owner's personal device. Additional browsers need the same signed-in owner and a one-time code. Keep a second device enrolled. When all browser grants expire, only the same authenticated site owner can enroll again without an invitation.
- Staff origin is padova-v3-staff.pastelcrust256.chatgpt.site. After explicit publication approval, only the pairing screen should be accessible without a session. Enter the single-use code from management device controls within five minutes. New enrollment replaces the previous staff session. A revoked device must be denied by the server even if old forms are still displayed. Clear site data on decommissioned hardware after resolving any pending request.
- Each Worker uses its own D1 DB with the two statements in schema.sql applied as separate ordered migrations. No workbook rows are stored there. Serve the matching role.generated.js as the sole Worker entry. Set SITE_ORIGIN to the exact corresponding HTTPS origin, without trailing slash. Store a common random CONTROL and distinct SIGN_KEY values as encrypted secrets, each 32 random bytes expressed in lowercase hexadecimal. Never commit these values. The staff origin must accept authenticated server calls to /control for invite, revocation and session listing.
- After verifying fingerprints, install website-Code.gs in a separate API-only version of the existing V3 Field Test project. Verify the editor source first. Preserve the original web version and fallback timer. The generated bridge has no HTML handlers. For the release use node bridge.mjs MANAGER_DIGEST STAFF_DIGEST, supplying only the SHA-256 fingerprints of the respective server keys (hash the 64 lowercase hexadecimal characters as UTF-8). Never pass the keys themselves. The server signs a one-time registration over HTTPS to the pinned Google deployment and the API verifies the fingerprint, signature, timestamp and nonce before storing its matching key in Script Properties. Verification reads only the inventory workbook identity and Item Master header. The pairing screen indicator reports this initial check, not continuous monitoring. Keep the pinned API deployment unchanged when restoring the editor. Verify the deployed version serves no HTML. Set BRIDGE_ID on both Workers to that signed endpoint deployment ID and republish. Unsigned requests, expired messages, duplicate nonces and cross-role methods must fail. Signed requests consume script quotas. Disable the API deployment if quotas or signing keys are at risk.
- Back up the project before changing the editor. Restore the original editor source after pinning the independent API version. Do not alter the existing owner-only web deployment. Confirm the live 30 checks, fiscal dates, blank openings and device revocation before releasing. Keep all transaction tests isolated.
- Rollback by retiring only the new API version and the two sites. Revoke their keys and session grants. Preserve workbooks, pending request IDs, and the V3 owner web app.

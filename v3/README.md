# PADOVA Official Systems V3

Field Test is independent of Official and the historical V2 Shadow. The shared application uses the versioned v2-prototype/apps-script sources in this branch and the V3 changes in terminal.mjs and src/. Internal V2 and Shadow function names are retained for compatibility. Never publish the prototype itself.

## Reproduce the Field Test build

Run from a clean checkout at repository root with modern Node.js.

    node v3/build.mjs field
    node v3/empty.mjs field
    node v3/test.mjs

These commands run local fixtures only. The field.json allowlist contains exactly four Field Test workbook IDs. Missing targets and overlapping environments fail the build. The separate official target is for offline pre-launch verification only. Never install it in Field Test.

Use **only** v3/field-Code.gs in the dedicated standalone Field Test project. The files under v3/field-dist/ are an equivalent unpacked alternative. Never combine them with the single script or install anything from a checks directory. Compare saved source with the generated build before publishing. Do not reuse another environment's deployment, script properties, triggers, counters, device registration or recovery state.

## Release gates

1. Verify the owner account, Asia/Jakarta time zone, private editor access and matching FIELD TEST workbook names. Check all four IDs before authorizing execution. Keep anonymous access disabled. Verify the active owner identity is available and reject unauthorized management calls.
2. Run checkPadovaV2FourWorkbookPilot and confirm 30 successful mappings. Check the support sheets, especially Management Events and Stock Minimums. Run refreshShadowReports and verify 20 reports. Schedule pollShadowReports every five minutes in this project only. Confirm refresh after edits, reload and interrupted saves.
3. Verify the management URL, staff route (?ui=staff), owner diagnostics, all menu destinations, narrow screens and printed documents. On the designated tablet use a separate non-owner account. Match the displayed device ID in owner device management. Test activation, restart, revocation and confidentiality before staff use.
4. Verify the 97 catalog records against Current Stock. Its existing formula block supports 300 rows and depends on Item Master and posted Stock Movements. Extend and validate the formulas before exceeding this capacity. An unverified opening is not a physical count. Record verified openings once, before movement, with the count date and reference. Never infer opening cash from net activity.
5. Keep connected registers clean. Use only isolated fixtures or disposable copies for fictional transactions. No imports, automatic balancing, data promotion or Official deployment. Test with the owner's real device before declaring readiness.

## Recovery

Keep the release commit and deployed version together. If a release fails, disable only the Field Test trigger and deployment or repoint that deployment to the prior verified Field Test version. Preserve the workbooks, pending request IDs and audit history. Resolve interrupted submissions using the original request before resuming entry. Do not restore V2 or Official data over Field Test.

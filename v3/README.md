# PADOVA Official Systems • V3

Pre-launch build for a new January 2027 workspace. The user works in PADOVA Terminal. Sheets provide storage and management reports. Shadow is a historical test environment only.

## Build

From this branch at repository root run

    node v3/build.mjs
    node v3/empty.mjs

Use an empty build directory. Publish only the generated v3/dist files to a **new**, owner-controlled standalone Apps Script project. Never deploy the v2-prototype directory, the repository root, or the v3/checks test harness. The pinned legacy source contains V2 workbook references. The build substitutes only the four provisioned V3 identifiers, removes the Shadow cutover and staging initialization entry points and checks the generated files for old workbook IDs. Existing internal module names are retained for compatibility.

## Release checks

1. Keep the project private. Verify the signed-in owner, Asia/Jakarta time zone, allowlist, script properties, access restrictions, device enrollment and independent deployment URL. Never reuse a prior project, token, trigger, deployment or cached request.
2. Confirm checkPadovaV2FourWorkbookPilot returns all 30 mappings against V3 only. Run refreshShadowReports once in this new project and check all 20 report timestamps. Register pollShadowReports every five minutes in the new project. These internal function names are retained for compatibility. Verify the daily refresh and retry after an interrupted refresh.
3. Keep real records empty. Use disposable isolated copies with a separate test configuration for end-to-end testing. Check all owner routes, tablet access, mobile layout, staff confidentiality, invoice output, purchase edits, supplier reversals, account checks, corrections and posting retries. Report protection currently warns only.
4. Keep terms optional and blank by default. Leave opening balances unverified. Only explicitly selected December entries should be backdated by management. No import, automatic historical correction or balancing entry.
5. Verify the catalog, units, Current Stock calculations and numbering before operational use. Master records and physical counts must be supplied separately. Payment accounts have labels only. Do not interpret an empty ledger as verified cash.
6. Verify visible branding and remove test output restrictions only for the approved live release. No public or staff rollout until access is tested.

## Rollback

Disable only V3 triggers and the V3 deployment. Preserve the four V3 books and any entered records. Do not restore Shadow over official data.

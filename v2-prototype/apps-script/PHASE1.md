# Shadow Phase 1 • shadow-phase1.1

Baseline 6000aff752bd8181695957c90b3fff3baeb19a4a and Apps Script version 14.
Map Inventory to Code.gs. Retain the Shadow validation logger and HTML banners.
Take independent Purchasing and Production selectors, line adjustments and receipt unit checks from GitHub.
Publish all 16 sources as one version only on the existing Shadow deployment.

## Recovery
Retry the original request in the original tab. If blocked, use Owner Diagnostics → Run Check, compare the pending ID and resume the original plan once. Refresh and reconcile before any new submission. After recovering SO creation return to the original SO form to finish its separate DP step. Do not enter a second receipt. If the tab was lost, verify the deposit against Payments, allocations and Cash Book before posting anything. A conflicting legacy request or corrupt journal needs investigation. Never clear script properties to unblock writes.

The script lock protects posting. Script Properties P1_WRITE and numbered chunks hold one checksummed pending plan for order, customer receipt, payment void or dispatch edit. No schema migration. SO Changes stores Dispatch revisions, linked to the original posted dispatch. Changes to document reference and date cover the SJ group. Quantity, evidence and notes apply to the selected line. Full cancellation compensates all lines. Issued invoices and their original values stay frozen. Review reopened fulfillment and use separately authorized financial corrections.

## Month end
Do not close until the owner has reconciled stock, external statements, customer and supplier ledgers and verified backups. Close through a completed Jakarta month only. P1_CLOSE and P1_CLOSE_YYYY-MM hold the closure watermark, hash and audit metadata. Changes to protected source dates and ordinary historical edits are blocked. Bookkeeping cancellations of closed payments, expenses and transfers use linked current-period compensations. These do not imply physical refunds. Confirm treatment with the owner. No general credit-note, reopening or restatement authority is implied. Sheet editors can bypass application rules. Restrict editing and retain independent snapshots.

## Release gate
Use Node to run all *.test.mjs in this directory. Browser specs require Playwright with Chromium (CHROMIUM_PATH). controller.test.mjs uses a simulated DOM. Exercise writes only against fixtures. Check all 30 mappings and owner diagnostics, read-only on Shadow. Confirm the real staff tablet after a browser restart.
Rollback via Manage deployments on the same web app. Before returning to version 14 stop writes and check pending plans, DISPATCH_EDIT events and close metadata. Version 14 cannot enforce these controls. If any exist, keep writes stopped and issue a forward repair. Never restore a stale workbook over later transactions.

## Verification on 21 December 2026

Shadow version 15 is based on commit 0eaa76a2f0a73426cf150de11827b4f25e2e3a31.
The deployment ID, execution identity and access setting were preserved. The saved editor and immutable version matched all 16 committed application files after trimming trailing whitespace. The follow-up contains tests and this record only.

Live read-only checks passed for the dashboard routes, sales, receipts, invoice history, purchasing, supplier obligations, Finance and the unauthorized staff gate. Dispatch loaded both lines and enabled owner corrections after selection. Purchasing showed the correct editable unit pairs. No saves were attempted. Owner diagnostics reported 30/30 mappings, zero errors, one paper reference review and eight operational warnings. Before and after values matched for A:Z across 30 registered tabs. No period was closed.

Run from this directory with Node:

    for f in backend.test.mjs four-workbook-pilot.test.mjs phase1.test.mjs controller.test.mjs *.unit.test.mjs; do node "$f" || exit 1; done

Ten suites passed, including all six previously failing offline checks. Phase 1 fault injection covers 22 SO, receipt, void and single-line correction interruptions plus three multi-line cancellation boundaries. It tests competing requests under a mocked lock and prior-period adjustments including tamper detection. Playwright tests dispatch-ui.browser.test.mjs, owner-ui.browser.test.mjs and staff-ui.test.mjs require a working Chromium binary. Local launches failed before assertions. Real kiosk persistence, second-account isolation, concurrent Google executions and backup restoration remain release gates.

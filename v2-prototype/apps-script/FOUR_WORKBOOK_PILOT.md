# PADOVA V2 — four-workbook real-operations pilot

**Status 2026-12-01:** Four native Google Sheets have been created and checked.
The cross-workbook router, read-only audit, owner diagnostics screen and
repeatable regression tests are committed on the **isolated**
`padova-v2-four-workbook-pilot` branch. A **separate private Apps Script
project copy** has been created but NOT configured with the new source files
or deployed. The existing V2 /dev and production PADOVA Terminal remain
on their current data sources.

## Safe, separate Apps Script project created (not configured yet)

- **Separate pilot project**: https://script.google.com/d/1Jr-ETbu8tA5oyIvSLwZXTxQfOPLCtHlontO0cP1rc36FhXFPbbU7gmz0/edit
- Drive confirmed private owner permission only for `padovaindonesia@gmail.com`.
- This project is currently an **unchanged copy** of the old V2 staging script.
  It MUST NOT be used until all branch source files are deployed to this copy
  and the preflight + runtime browser tests pass. It still references the old
  single-sandbox backend.
- The original working V2 Apps Script project and the live Terminal remain
  untouched.
- The Google Drive connector can copy the Apps Script file, but cannot edit its
  internal source code or create a web deployment. Use a browser-capable
  authorized workflow for that final step; do not mistake GitHub commits for
  deployment.

### Sources to install in the separate pilot project

Use the versions in **this branch** and preserve their Apps Script
basenames. Replace the copied project's existing code files; do not copy
over the original staging or live project. Core routing and owners:

1. `PADOVA_V2_Inventory_Staging.gs` — 30-table routing and owner API
2. `PADOVA_V2_Payments_Staging.gs`
3. `PADOVA_V2_Invoices_Staging.gs`
4. `PADOVA_V2_Finance_Staging.gs`
5. `PADOVA_V2_Supplier_AP_Staging.gs`
6. `PADOVA_V2_Pilot_Audit_Staging.gs` — **read-only** link reconciliation

Install existing staging `.html` owner/staff screens unchanged from this
branch, plus `PADOVA_V2_Pilot_Health_Staging.html` for owner diagnostics.
Do not duplicate `.gs` and `.html` filenames with identical basenames:
Apps Script's editor forbids that.

Run `checkPadovaV2FourWorkbookPilot()` **read-only** before any writes. Then
visit the owner's `/dev?ui=pilot-health` screen in the **new** project.
Ensure it reports no errors on the copied fictional baseline. A clean check
means data links are consistent, **not** that real accounting/bank balances
are reconciled.

### Tests completed

The in-memory cross-workbook integration suite passed on this branch.
It exercises purchasing against a physical receipt, confirmed SO, cash
deposit, final dispatch and automatic invoice, operating expense,
supplier A/P payment, duplicate-submit retries, interrupted Cash Book write
and recovery, interrupted invoice issuance and recovery **without
duplicating dispatch**, and read-only audit detection of missing cash.
It does not interact with any actual Google Sheet.

Run locally after checkout:

```bash
node v2-prototype/apps-script/four-workbook-pilot.test.mjs
```

The tests are a prerequisite—not a substitute—for the Apps Script
browser-to-Sheet validation in the separate pilot project.

## 2026-12-03 — Deployed multi-item dispatch browser/SHEETS QA report

**External Work run, user-reported observations** (not separately rerun by this
GitHub-only edit pass):

- The four-workbook pilot `/dev?ui=dispatch-owner` showed two products
  simultaneously for fictional `SO-QA-MULTI-261203X`.
- `QA-SJ-261203X-1` dispatched 1 pillow and 2 bolsters under ONE SJ:
  stock went from 5/5 to 4/3, SO remained partially fulfilled, no invoice.
- `QA-SJ-261203X-2` deliberately failed after the pillow movement.
  Same-ID retry wrote only the missing bolster movement and issued one final
  invoice. Replaying again left a total of 4 dispatch lines, 4 stock-out
  movements and 1 invoice; final stock was 2/2.
- 30/30 workbook checks; diagnostics 0 errors and one pre-existing
  `INV-V2-0001` post-invoice correction review. Invalid staff device
  token denied; valid tablet token + separate staff identity still unverified.

**Test harness follow-up:** user also reported two local test failures
that did **not** contradict actual pilot transaction totals:
one UI scan falsely interpreted CSS `margin` as a financial label;
a legacy backend test still expected the old single-staging workbook ID.
The repository's canonical `four-workbook-pilot.test.mjs` also had stale
assertions for 2 invoices/7 units from an older fixture. Those assertions
were updated to 5 invoices/2 units and now agree with the expanded
16-scenario fixture, including interrupted batch retries. The two
**external/local** tests themselves were not available in this repository,
so their corrections must be made in that test harness: scan staff-visible
DOM text/API responses, not CSS/style/script source, and assert all four
allowlisted pilot workbook destinations rather than the legacy staging ID.
Never change production routing merely to pass these obsolete tests.

**Next operational gate:** authorize/verify the actual staff tablet
session, then owner-led parallel workflows using fictional/masked references
and verified pilot stock (not official production values).
Do not deploy further code solely for the above test-assumption failures.

---

## 2026-12-03 — ONE Surat Jalan with MULTIPLE product lines (SOURCE READY; DEPLOYMENT PENDING)

**Why:** owner found the dispatch UI still required one product and one confirmation
at a time, even when several products physically leave on the *same* Surat Jalan.
That creates needless administrative work and an error-prone workflow.

**Design approved by owner feedback:** select one confirmed SO; display **every
outstanding item** with its item note/specifications, ordered/shipped/remaining,
physical stock, and available-to-dispatch quantity. Enter the quantity leaving
PADOVA on EACH line (blank = 0/not dispatched), and submit **once** with
ONE physical SJ number. If some products stay behind, the SO remains partially
delivered and can be selected again for a later SJ. No prices on staff UI.

**Implemented in isolated GitHub pilot only:**
- `PADOVA_V2_Dispatch_Staging.html`: replaced the single Barang dropdown
  + single quantity input with responsive per-line quantity boxes showing all
  outstanding items and custom specifications. Review message summarizes
  quantities and shared SJ before posting. Zero/blank quantities are omitted.
  Confirmation and original request ID are stored in sessionStorage for
  recoverable retries. Legacy pending single-item dispatch retries remain
  supported for sessions opened on the previous form.
- `PADOVA_V2_Inventory_Staging.gs`: new `dispatchBatchConfirm` owner/staff
  action, staff gated by existing device token; preflights ALL selected item
  quantities against remaining SO, physical stock, and reservations before
  writing anything. It writes distinct item lines in the existing Dispatches
  tab (same SJ and SO) and distinct Stock Movements. Child request IDs derived
  from one stable batch ID are idempotent; each Dispatches row stores the
  request-manifest fingerprint in its existing Notes column.
  Interrupted writes can be recovered by retrying EXACTLY the same batch,
  without duplicating completed items. Rejects payload modifications on retry
  and reuse of a physical SJ across different batches. Invoicing attempted
  ONLY AFTER all submitted lines are recorded; a partial SO must not auto-issue.
  Old `dispatchConfirm` remains available for legacy retry compatibility.
- `four-workbook-pilot.fixture.js`: new simulated tests:
  1. One SO with two item types, one SJ, injected failure during the second
     stock deduction, retry completes only the missing movement and issues
     exactly one invoice.
  2. A changed batch payload, repeat of full batch, repeated SJ and
     excessive quantity are rejected or idempotently deduplicated.
  3. Two consecutive SJs, each containing partial quantities for **both**
     product types, yield NO invoice after the first and exactly ONE final
     invoice after the second.
  4. Original 30 workbook mapping/headers and previous transaction tests
     continue to pass; JavaScript HTML syntax passes.
  5. Mocked browser interaction: two per-product quantities on one SO lead
     to a single `dispatchBatchConfirm` RPC and one confirmation; deliberately
     failed first call retries with the same request ID and clears pending
     only after backend success.

**Important:** Apps Script + Google Sheets do not provide an atomic cross-book
transaction. This flow is **recoverable/idempotent**, not all-or-nothing.
If a save fails or browser confirmation is uncertain, the owner/staff MUST
use the pending retry with the original request ID, check the actual SJ
register, and never create a new batch ID blindly. It does not replace
the physical SJ, and a successful dispatch still only means the product
left PADOVA; pilot stock is not official.

**Deploy / real-browser QA:** Update ONLY the latest
`PADOVA_V2_Inventory_Staging.gs` and `PADOVA_V2_Dispatch_Staging.html`
in the separate four-workbook pilot Apps Script project. Test owner
`/dev?ui=dispatch-owner` with an existing fictional Confirmed
two-item SO. Both products must show simultaneously with individual
quantities and **one** SJ input/one Confirm button. Verify one-line
and two-line batch submissions, partial shipments, invoice timing, stock
deductions, duplicate retries and preserved corrections. Validate 30/30
workbook checks, owner-only controls and staff device-token restriction.
Do not alter the live Terminal, original V2 staging, or real operating
stock. Report the verified Dispatch URL; do not call new UI deployed
until this real browser check passes.

---

## 2026-12-02 — Fictional multi-stage partial-dispatch regression (PASSED IN MEMORY; REAL SHEETS PENDING)

**Simulated regression added** in `four-workbook-pilot.fixture.js` and executed
successfully against the actual pilot source modules in an isolated in-memory
four-workbook environment. The case:
- Create a Confirmed SO with **2 fictional pillows + 1 fictional bolster**,
  two item specifications and Rp5,000 shipping (Rp325,000 order total).
- Deliver pillow 1, then bolster 1, then pillow 1, on **three different SJs**.
- After the first and second dispatch, check remaining quantities, physical
  deductions, SO dropdown visibility and **NO invoice**.
- After the third (final) dispatch, verify a single Rp325,000 invoice with
  two item lines, no invoice review warning, and the SO removed from the
  dispatch dropdown.
- Retry first and final dispatch using their exact prior request IDs:
  zero duplicate physical stock, invoice lines or invoice header.
- An extra dispatch beyond the remaining balance is blocked.
- No customer payment or Cash Book row is created merely by dispatch.
- Existing regression suite including all **30 workbook header checks** passes.

**Actual pilot read-only baseline on 2026-12-02:** The existing
`TEST-PILLOW` has 22 fictional pieces on hand, and the Confirmed
SO balances collectively reserve **all 22**. No spare demo-pillow stock
is available for a NEW order without producing additional fictional stock.
Do not override another SO's reservation to conduct this test.

### Next: run a separate actual-Google-Sheets partial-delivery scenario

Work / owner tester instructions (ONLY isolated four-workbook pilot):

1. Recheck the live pilot baseline and capture before-counts in
   `Sales Orders`, `SO Lines`, `Dispatches`, `Invoices`,
   `Invoice Lines`, `Stock Movements`, `Payments`, `Cash Book`
   and owner diagnostics. Ensure the following test reference is unused.
2. Instead of touching real-item opening quantities, create **three
   fictional packed `TEST-PILLOW` pieces** through the pilot's
   `v2StockIn_` finished-production backend with staffId
   `OWNER-PILOT-TEST` and stable request ID
   `PARTIAL-261202-A-PRODUCED`. Prefer the authorized Staff Stock UI
   if a valid device token is available; otherwise run the pilot-only
   Apps Script owner-controlled wrapper below. Do **not** directly append
   to `Stock Movements` or edit `Opening Qty`.
3. Create `SO-PARTIAL-TEST-261202-A`, customer
   `FICTIONAL PARTIAL DELIVERY TEST`, Confirmed, one line
   `TEST-PILLOW` (3 pcs × Rp100,000), shipping Rp5,000, no
   DP/payment. Confirm total Rp305,000, original order still unmodified.
4. In `/dev?ui=dispatch-owner`, select the newly created SO from
   the dropdown. Dispatch **one pillow** under
   `SJ-PARTIAL-TEST-261202-A1`. Confirm 2 remaining and no invoice.
   Repeat **one pillow** under `SJ-PARTIAL-TEST-261202-A2`; confirm 1
   remaining and still no invoice. Finally dispatch **one pillow** under
   `SJ-PARTIAL-TEST-261202-A3`; confirm zero remaining, exactly
   one automatically issued Rp305,000 invoice and the SO removed
   from the outstanding dropdown.
5. Verify diff counts: +1 Sales Order; +1 SO Line; +3 Dispatches;
   +4 `Stock Movements` (one fictional production IN, three
   dispatch OUT); +1 Invoice; +1 Invoice Line; +0 Payments;
   +0 Cash Book. Physical `TEST-PILLOW` should return to its
   **before-test on-hand** quantity if no unrelated transaction occurred.
   Review any failed or interrupted action **before** retrying.
6. Replay a saved dispatch request with its original request ID and
   matching payload through the owner-authorized Apps Script test
   interface. Verify response marks duplicate and all register counts,
   current quantity and invoice remain unchanged. Do not click Save
   again with a **new** ID.
7. Re-run the 30 checks and owner diagnostics. The old
   `INV-V2-0001` review item may legitimately remain; do not alter
   that unrelated invoice to make the test green.
8. Report the actual pilot results, ledger counts and any limitations
   separately from the **simulated** regression results.

Optional **temporary wrapper for step 2** in the isolated pilot Apps
Script project only, if the Staff Stock device-token workflow is unavailable;
run only once and leave the request ID unchanged on retry:

```javascript
function runPilotPartialProductionSeed_TEST_ONLY() {
  v2AuthorizeOwner_();
  return v2StockIn_({
    itemCode: 'TEST-PILLOW',
    qty: 3,
    staffId: 'OWNER-PILOT-TEST',
    requestId: 'PARTIAL-261202-A-PRODUCED'
  });
}
```

Remove the temporary wrapper after testing. This wrapper is
**not** an authorization bypass for the real staff workflow; staff
tablet login remains a separate unverified test. No scripts or
automations should do this against the live Terminal.

---

## 2026-12-02 — Dispatch SO picker and item autofill (SOURCE READY; NOT YET DEPLOYED)

Owner tested the dispatch page and requested (1) a dropdown of existing
Sales Orders instead of typing their numbers manually; and (2) automatic
population of the ordered item(s).

Changes in **isolated** `padova-v2-four-workbook-pilot` GitHub branch:

- `PADOVA_V2_Inventory_Staging.gs`: new read-only
  `dispatchChoices` RPC, available through owner-verified and device-token
  authorized staff APIs. Lists **Confirmed SOs with outstanding items only**;
  omits prices, totals and other confidential owner financial data.
  The existing `dispatchLookup` also returns non-financial item notes,
  including mattress size/specifications, to reduce accidental dispatch.
- `PADOVA_V2_Dispatch_Staging.html`: free-text SO-number field replaced
  with a searchable dropdown (search SO number or customer), Refresh
  button, and on-change automatic lookup. If **exactly one** outstanding
  item, it is preselected and its specs, remaining quantity, and physical
  stock are shown. If **multiple**, all pending items appear but the
  user must choose which product actually leaves Padova; no guessing.
  After a successful dispatch, the form resets and refreshes the SO list.
  Owner-only reservation override, receipt/correction retry IDs and
  physical-stock validation remain unchanged. Staff still needs valid
  device token and sees no prices.
- No pilot spreadsheets, live Terminal or original V2 staging were edited.

**Tests passed**: 30 registered workbook checks; in-memory transaction
regression including choice filters (Pending / fully dispatched excluded,
Confirmed-with-remaining included) and price-free payload; JavaScript
syntax; mocked browser selection tests for search/filter, automatic
one-item selection, the multiple-item safety prompt and custom-spec display.

**To deploy and verify**: use the **separate four-workbook Apps Script
pilot** editor; update only `PADOVA_V2_Inventory_Staging.gs` and
`PADOVA_V2_Dispatch_Staging.html` from this branch. Confirm
`/dev?ui=dispatch-owner` shows the dropdown, works with at least one
fictional Confirmed SO and one multi-item SO, and neither a Pending nor
fully shipped SO appears. Verify that staff use cannot list SOs without a
valid device token, and that no price fields are returned. Run
`checkPadovaV2FourWorkbookPilot()` plus owner diagnostics; report
the verified URL. **The current deployed pilot still uses the previous
dispatch UI until these two files are installed.** This does not establish
readiness for real operational stock quantities.

---

## 2026-12-02 — Single-screen owner pilot navigation (SOURCE READY; NOT YET DEPLOYED)

The owner requested a central entry point after discovering that the
Sales Order form was the only pilot screen they had been shown.

Source changes committed to this isolated branch only:

- New `PADOVA_V2_Pilot_Home_Staging.html`, with responsive cards linking
  Sales Orders, Receive Payments, Dispatch/Surat Jalan, Invoices,
  Purchasing, Supplier Payments/A/P, Staff Stock Terminal,
  Finance & Expenses, and Owner Diagnostics.
- The **bare** pilot `/dev` URL and `?ui=home` now open the owner-only
  homepage. Any old automation checking JSON at bare `/dev` must
  switch to the explicit owner-only `?ui=status` endpoint.
- A short "← PADOVA V2 Home" link was added to all eight **owner**
  modules. The dispatch page shows this link only in owner mode; the
  staff stock page is **unchanged** and never exposes the owner menu.
- Dashboard links in this isolated pilot use the known pilot
  `/dev` base URL:
  `https://script.google.com/macros/s/AKfycbzWIdGQcBiA9cm2Mx2bwc0eu8JGCquivaGaZ-sH4IvE/dev`.
  When moving to production later, these links **must** use the production
  deployment URL, not the fixed pilot URL. No production migration
  is included here.
- No tab layout, transaction processing, live Terminal or staging project
  was changed. Dashboard does not report arbitrary "all healthy" status:
  it links to the real owner diagnostics.

**Verification performed on GitHub source:** all existing in-memory
regression tests pass, including owner-only home access,
bare `/dev` home route, explicit JSON status and unchanged Sales Order
routing. All nine destination modules resolve to declared `doGet` routes
(plus the diagnostics shortcut). Web HTML navigation, manual staff sign-in,
browser history and screen layout have NOT been browser-tested yet.

**Work deployment checklist:** Install the new
`PADOVA_V2_Pilot_Home_Staging.html` file; update
`PADOVA_V2_Inventory_Staging.gs` and the eight edited owner HTML files.
Do not modify `PADOVA_V2_Staff_Staging.html`, the existing V2 staging
project or live PADOVA Terminal. Use **the same separate four-workbook
pilot Apps Script project**, run checkPadovaV2FourWorkbookPilot(), open
the bare `/dev` URL and verify owner login, all Home links, each
"Back to Home" link, Staff Stock access control, and diagnostics.
No fictional transaction is required merely to test navigation.
Report exact deployed /dev URL and any missing screens.

---

## 2026-12-02 — Sales Order usability changes (pending Apps Script rollout)

**Source-only patch.** The owner reported three live-screen usability issues:
the quantity stepper is too narrow, recording a DP requires a separate
screen, and signed adjustments have no dedicated reason field.

Changed in the *isolated pilot GitHub branch*:

- `PADOVA_V2_Sales_Orders_Staging.html` — wide, direct-entry quantity field
  without little +/- controls. Adjustment type is now selected from
  **No adjustment / Discount / Extra charge**, followed by a positive amount
  and a dedicated explanation; item specifications remain separate.
- The SO form also offers **Payment received with this order (optional)**.
  This is for money **already received**, not a promised deposit.
  It asks for amount, bank/cash account, method, received date, and
  optional reference, then records **one** SO and **one separately linked**
  payment plus its Cash Book entry. The payment type is derived as DP or FULL.
  An interrupted payment does NOT cause a second SO: a saved session step
  reuses the same payment request ID on retry, and the app explicitly says
  whether SO saved but payment remains uncertain.
- `PADOVA_V2_Inventory_Staging.gs` — SO Lines column K
  `Adjustment Reason`; validates reasons for new nonzero adjustments,
  preserves old adjustment notes/records and accepts valid legacy request
  retries without duplicated SOs.
- `PADOVA_V2_Invoices_Staging.gs` — changes to item notes or adjustment
  reasons after invoicing are detected for owner review.
- The native **pilot Sales workbook** `SO Lines!K1` has already been set to
  `Adjustment Reason`. No existing transaction rows were rewritten.
- Product-selector warning: selecting `Bantal Classic — DEMO` and entering
  `KASUR REBONDED` in notes does **not** create a mattress order; dispatch
  will deduct the selected pillow item. Add valid mattress product records
  to the pilot Item Master before shadow testing such orders.

**Tests performed:** existing 4-workbook in-memory regression suite
passes including adjustment-reason persistence and validation. The edited
SO page passes JavaScript syntax validation. A mocked browser-side test
confirmed one SO save, failed first payment, reattempted payment with the
same request ID and no second SO save. These tests do NOT prove that the
updated UI is live or that the new UI has yet been exercised against actual
Google Sheets.

**Deployment required:** Work must install the latest versions of the
three changed files above into the *separate four-workbook Apps Script
project only*, confirm the `SO Lines!K1` header, rerun
`checkPadovaV2FourWorkbookPilot()`, verify owner diagnostics, and test
a fictional new order with a discount reason and payment received against
Sales and Finance workbooks. Include a forced retry simulation; confirm
one SO, one payment, one cash receipt, no second inventory movement.
Do not alter live Terminal or the original V2 staging project.
The current live `/dev` URL is not evidence these *new* source edits have
been deployed.

**Existing milestone:** The user shared a Work report dated
2026-12-01 17:28 WIB showing backend-to-real-Sheets pilot transactions
and a read-only diagnostic with 0 errors, 1 pre-existing fictional
invoice review item. Staff tablet and individual user forms still require
hands-on testing.

---

## Four destinations

| Module | Native workbook |
| --- | --- |
| Sales | https://docs.google.com/spreadsheets/d/1scW1W2eiNUsSB_XMyZ7MfSIW38ZTZV-Oy0ghjY-S0NI/edit |
| Inventory & Production | https://docs.google.com/spreadsheets/d/1Pc7C-1SdEbOMLAVWgPy00C1jPqnD0sVzApknj-zfq_U/edit |
| Purchasing & Suppliers | https://docs.google.com/spreadsheets/d/1iwK40fRjOoZ4AyMEbc1hiT277R7eVVYqOLfyVrOJfo0/edit |
| Finance | https://docs.google.com/spreadsheets/d/1rhsql3xnvGtnx3P5SGW9t8Q3CQc-d5J1nJF_5xPfRP8/edit |

These are copies of the original **fictional test history**, not live company
transactions or a continuous synchronization of the original staging workbook.
Only the group's owner-facing tabs remain visible; revision, allocation, and
idempotency ledgers remain hidden but intact.

## Routing architecture

- `V2_SPLIT_BOOK_IDS`: four hard-coded pilot workbook IDs.
- `V2_SPLIT_SHEET_GROUPS`: allowlist of exactly **30** module tables.
- `v2Open_()`: returns a request-scoped logical workbook facade.
- `getSheetByName` and `insertSheet`: transparently route to the allowlisted
  workbook; unknown tab names fail closed, no fallback to the original sandbox.
- Existing `v2Sheet_`, `v2Lock_`, and module entrypoints continue to use the
  same logical interface.
- `checkPadovaV2FourWorkbookPilot()`: **read-only** owner authorization,
  destination workbook and column header checks. Run this first in a **new,
  separate** Apps Script project that has been created exclusively for the
  four-workbook pilot.

Structural metadata confirmed all 30 mappings exist in the right copies.
This does **NOT** constitute end-to-end Apps Script runtime verification.

## Required validation before real transactions

1. Create a **new** standalone Apps Script project, exclusively for the pilot;
   copy the pilot-branch `.gs` and `.html` files. Do not overwrite the old V2
   staging project, its deployments, or the live Terminal.
2. Restrict the project to the owner. Run the read-only preflight.
3. **Reconcile the copied baseline** against the original staging ledger.
   The four copies are point-in-time snapshots. Additional edits in the old
   staging system do not automatically appear here.
4. Exercise fixture-only scenarios across workbooks: owner purchasing after
   staff GR, SO reservation, split dispatch and invoice, customer DP and Cash
   Book IN, expense OUT, bank/cash transfer, supplier partial payment A/P and
   Cash Book OUT, idempotent retry and correction/void paths.
5. Confirm that every transaction is recorded **once** in its intended book
   and never changes unrelated inventory/financial registers.
6. **Multi-book transactions are not atomic** in Google Sheets. A script
   interruption between books may leave partial rows. Add a reconciliation
   and recovery mechanism before authorizing real-money pilot usage.
7. Only once the above passes, move from fictional tests to a controlled,
   real-event **shadow pilot**. Existing PADOVA 2026 records remain official.
   Separate and securely manage any personal, customer, employee, or supplier
   data; don't seed the shared fictional test copies with sensitive data.
8. After trusted pilot data exists, create monthly printable PDF management
   reports and quarterly decision summaries. Do not generate official reports
   from incomplete or fictional transactions.

## Accounting and UX principles

One PADOVA Terminal app; four backing workbooks. Staff do not see pricing,
credit terms or owner reports. Do not manually enter each payment into Cash Book:
customer and supplier payments and operating expenses post their movements once.
Quarterly reports summarize trends, while monthly reports are the routine
management close and printable historical record. Hidden technical tabs are
audit trails; eventually the app should expose business-readable dashboards
instead of forcing staff or owner to read those tables.

## Important files

`PADOVA_V2_Inventory_Staging.gs` includes the pilot's routing adapter.
Other modules remain as on the source staging branch. This branch is
**development source only**, not a tested web app deployment.

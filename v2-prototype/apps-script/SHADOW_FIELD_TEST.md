# PADOVA V2 — Owner-led shadow field test (3 Dec 2026)

## Status and scope

**SHADOW DEPLOYED (OWNER VERIFIED 3 DEC 2026).** The clean shadow app is
available at https://script.google.com/macros/s/AKfycbwtpOAQSwtql--aU5cpsX628l6phbabUyc6ers2bxFsWu_WGw_SRfXryBXDw1sXVZEq/exec.
User-reported Work verification: 30 workbook connections, 9 module links, 8
owner Home links, 77 approved catalog items with zero placeholder stock, all
registers empty, 0 errors, 0 reviews, owner-only deployment. Real staff token
and separate staff-identity denial remain unverified.

**4 DEC 2026 SALES ORDER STARTUP OPTIMIZATION: COMMITTED BUT NOT DEPLOYED.**
See the section below; install ONLY the two updated source files into the
existing isolated SHADOW Apps Script project and verify in browser.

Parallel testing starts only after the **new shadow Apps Script project**
has been updated from this SHADOW branch, deployed separately and verified.
Existing official PADOVA Terminal remains the ONLY operational and accounting
system. The prior four-workbook **fictional pilot** must remain available and
unchanged. The original V2 staging project must remain unchanged.

The purpose of shadow testing is to follow actual business events in a second,
non-authoritative system and discover usability problems and discrepancies,
not to issue a second shipment, payment instruction, or customer-facing invoice.

## Assets created (owner-only Drive permissions verified)

Folder: https://drive.google.com/drive/folders/19oDc8s_rOBhaSpdz5rTz9PqkkjN9iJCU

| Role | New CLEAN shadow Google Sheet |
| --- | --- |
| Sales | https://docs.google.com/spreadsheets/d/1aT3odEHq1JDRCnyRlKRdD1Ely8XNm9OCT4v2jRyXLbQ/edit |
| Inventory and Production | https://docs.google.com/spreadsheets/d/1PN5xu-6Km6n52WBHMqSf_pkZcYw9fTnynNItHOunmxw/edit |
| Purchasing and Suppliers | https://docs.google.com/spreadsheets/d/1cHlIsBerI65yNYIDV_S4GflMB8TNwBLq1SDsFWb34PY/edit |
| Finance | https://docs.google.com/spreadsheets/d/1DhAYfNzXDqyuooarunFK7DZP9jNlDYQy6FLWKW7Q5rw/edit |

**New standalone script copied for isolated setup:**
https://script.google.com/d/16eOxJBleeo2wZ7Qnms5Oj9NrO4VLAo9I5isfh_atMlMMHrQpW5aYwROP/edit

This Apps Script file is a COPY of the older pilot app and has NOT yet been
updated with shadow-specific code. Its name explicitly says DO NOT RUN UNTIL
CONFIGURED. No verified shadow /dev or /exec URL exists yet.

**Branch:** `padova-v2-shadow-field-test-2026` is separated from
`padova-v2-four-workbook-pilot`. The branch's Inventory .gs now routes its
30 allowlisted tables to only the FOUR NEW shadow workbook IDs. All eight
owner-page Home links and the dashboard module links resolve from
`ScriptApp.getService().getUrl()` of the future SHADOW deployment; they
must NOT point back to the fictional pilot. The in-memory fixture uses new
IDs and passes all 30 table checks and 16 regression scenarios.

## Clean baseline already prepared

- Cleared the **values** from ALL transaction and event registers in all
  four shadow copies, retaining headers, formatting and hidden audit tabs.
- Removed two old demo Item Master rows and two separate QA batch product
  rows (and their stock listing codes). Confirmed exactly **77 reviewed
  PADOVA items** remain; no TEST or QA master codes.
- Preserved the existing Current Stock formulas; removed all fictional
  stock movement rows and cleared the demo stock listing codes.
- **All 77 retained opening quantities are 0 as a placeholder.**
  This does NOT represent a PADOVA stocktake and should NOT be used for
  dispatching actual stock.
- Cleared DEMO cash/bank accounts from Finance > Payment Accounts.
  Customer payments, supplier payments, cash, and transfers must not
  be recorded until the owner's real account labels and opening baseline
  are explicitly reviewed; do not invent bank details.
- Retained existing expense category lookup as draft, pending owner review.
- Old fictional invoices, the `INV-V2-0001` audit warning, and the
  financial test ledger were NOT copied into the clean dataset.
- Did not touch source pilot spreadsheets, old/live scripts or real data.
- All copied Drive files and the new Apps Script project have owner-only
  permissions per connector metadata.

## Required deployment and security gate (ChatGPT Work)

Use the separate shadow Apps Script project above, **never overwrite an
existing project**. Install all relevant `.gs` and `.html` files from
`padova-v2-shadow-field-test-2026` (including the updated Inventory router,
Home and navigation templates). No old project should be reconfigured to
point to these IDs.

1. Verify the four shadow IDs in `V2_SPLIT_BOOK_IDS` and verify all
   30 allowlisted table mappings using `checkPadovaV2FourWorkbookPilot()`.
2. Deploy a NEW shadow web app accessible only to the owner for owner
   operations. Confirm the script's `ScriptApp.getService().getUrl()`
   resolves to THIS shadow script's own deployment, not the pilot.
3. Open bare shadow `/dev` and confirm it shows Owner Home. Check all
   nine module links and Home links navigate within the shadow app,
   NEVER to the prior fictional pilot. Check that unauthenticated/other
   identities cannot reach owner routes.
4. Inspect all shadow transaction tabs: first row is the header and all
   subsequent ledger rows blank. Confirm 77 catalog items, zero new
   stock movements, and no DEMO payment accounts.
5. Run owner diagnostics: 0 errors, 0 fictional invoice review warnings.
   This does NOT mean opening balances are reconciled.
6. Validate valid staff device token ONLY with a dedicated test tablet,
   restricted staff access and NO owner permissions or pricing exposure.
   Provision a NEW token for this isolated shadow script and never print
   it in chat or the GitHub repository.
7. Confirm NO app-facing link, invoice PDF, customer statement or
   navigation element points to the fictional pilot. The shadow must
   always be visually labeled SHADOW FIELD TEST / NOT LIVE.
8. Report a verified, NEW shadow URL; no real transactions until owner
   sees the correct module and confirms this separation.

## 4 Dec 2026 — Sales Order initial form readiness / performance fix

**Owner reported** that the screen appears promptly but input fields remain
unusable for a noticeable period. Source review confirmed the Sales Orders
HTML used to disable **every input** during two **sequential** Apps Script
requests: `soSnapshot` then full `paymentSnapshot`. The SO snapshot also
reread `Item Master` once for each active catalog row and SO line.

**SHADOW SOURCE-ONLY CHANGES (NOT YET DEPLOYED):**
- `PADOVA_V2_Inventory_Staging.gs`: SO snapshot reuses a single read of
  the item catalog and active SO line rows; each SO line resolves from
  in-memory data. Existing write requests still verify live item master
  contents. New owner-only `paymentAccountChoices` action reads only
  active account labels, not payment history, allocations, or Cash Book.
- `PADOVA_V2_Sales_Orders_Staging.html`: initialize the blank SO form
  immediately; let owner type customer, date, notes, quantities and
  charges while the catalog is fetching. Keep the Save and product selector
  disabled until the SO list/catalog is ready. Load account choices
  independently and leave the DP account selector locked until ready.
  Preserve typed draft values and custom SO number across refresh.
  Pending-retry protection and owner authorization remain unchanged.
- Regression suite: 30 workbook checks plus 17 test cases passed;
  added explicit assertion for a single Item Master read and account-
  choices-only startup. Mock browser test verified customer field editable
  before network responses, Save locked before catalog arrival, Save
  enabled after SO data even while account choices are pending, and
  typed customer preserved. These tests do NOT measure real web-app
  latency or prove the optimization is deployed.

**Deploy / QA:** Work must replace ONLY the two files above in the
**existing shadow Apps Script project**
`16eOxJBleeo2wZ7Qnms5Oj9NrO4VLAo9I5isfh_atMlMMHrQpW5aYwROP`,
not the working fictional pilot, original V2 staging, or official Terminal.
Keep its owner-only deployment policy. For `/exec`, update the active
versioned deployment if necessary (saving editor files alone does not
update an existing versioned `/exec`). Before-and-after check on Sales
Orders:
1. The customer/date/notes fields are usable as the SO page appears,
   while Save and product picker stay locked until catalog is ready.
2. After SO catalog responds, Save and product picker unlock WITHOUT
   waiting for Finance payment-account choices.
3. If the user types a customer and custom SO number during startup,
   neither is overwritten.
4. With zero Payment Accounts in this clean shadow environment, the
   DP account dropdown stays disabled, but the unpaid SO form is usable.
5. Compare elapsed time for cold/warm page load and for first editable
   customer field before and after, on same browser/network.
6. Confirm a safe, owner-created *unpaid* shadow SO if authorized;
   do not issue a second customer invoice, shipment or real payment.
7. Verify 30/30 connections and diagnostics still clean; document any
   remaining waiting time and whether it affects other modules.
Do NOT infer a network-quality problem or claim a measured speedup until
the deployed page is tested.

---

## 4 Dec 2026 — One-SO payment allocation autofill (SOURCE READY; NOT DEPLOYED)

Owner field-testing observation: recording a partial payment required typing the
payment received and a second, independent SO allocation. If the owner changed
the received amount after choosing an SO, the old allocation didn't follow it.
The old summary showed **negative Unallocated** (e.g. received Rp200,000;
allocated Rp400,000) without explaining why, and the user reasonably
misunderstood allocation as the original SO amount.

**Changed ONLY** `PADOVA_V2_Receive_Payment_Staging.html` in the SHADOW
branch. No finance data, balance, bank account, payment register or backend
payment semantics changed.

- For a NEW payment with **exactly one selected SO**, the applied amount
  automatically defaults to min(actual money received, SO balance). This
  works regardless of whether the owner enters the received amount or
  chooses the SO first, and stays synchronized when the received amount
  changes. One entry only for the ordinary partial-payment case.
- The allocation amount field remains editable; once changed manually it is
  treated as intentional. Split allocations across multiple SOs are still
  allowed. The special unallocated advance case remains supported.
- Correction/edit of an existing payment's allocations is untouched by
  this single-SO automation (no changes to original Cash Book cash entry).
- Summary now distinguishes **money actually received**, **payment applied**,
  **payment not assigned**, and for one SO, **remaining SO balance after
  this payment**. Over-allocation is displayed as an EXCESS requiring
  correction, not a mysterious negative `Unallocated`.
- The original backend rule still rejects applying more money to SOs than
  was received; no second payment should be created.

**Simulated UI validation PASSED**: unallocated advance; amount-first
auto allocation of Rp200,000 against due Rp800,000; automatic recalculation
when changing received to Rp400,000; capping a Rp900,000 payment at
Rp800,000 due with Rp100,000 unassigned; preservation of intentional
manual Rp150,000 allocation; explicit Rp150,000 excessive-allocation
warning when allocated Rp400,000 from Rp250,000 received; and split
Rp150,000+Rp50,000 between two SOs. Not yet live-browser verified.

**Deploy / QA (only in SHADOW):** Work must install the newest
`PADOVA_V2_Receive_Payment_Staging.html` into the existing shadow
project, update the existing SHADOW `/exec` versioned deployment, and
verify actual interface behavior **without recording a real payment or
recreating bank accounts just to test it**. Check a single unpaid shadow
SO with due Rp800,000 and type a hypothetical received Rp200,000 in the
form WITHOUT saving; confirm Applied auto-fills Rp200,000 and Remaining
SO balance displays Rp600,000. Verify manual split/advance still work
in the unsaved form. Do not deploy into the fictional pilot, original
staging or official Terminal. Keep owner-only access.

---

## First field-test scope (no full stock migration prerequisite)

Start with **one actual incoming new PADOVA order**, as the event occurs:
- Enter it in existing official operations first as normal.
- Enter matching SO **in SHADOW only** with the same operational SO number,
  date, item code/quantity, specifications and agreed price. Prefer an
  internal customer alias rather than pasting unnecessary personal data.
- If an advance has actually arrived, configure/verify a shadow Payment
  Account first and record it ONLY as a bookkeeping mirror. NEVER
  initiate a transfer, message, receipt or bank action from shadow.
- No historical outstanding orders, A/R balances, A/P balances or bank
  balances have been transferred. Comparing current ledger totals against
  the official system is invalid until a cutover date/baseline is established.
- Only when a specific item has a verified actual opening balance should
  the owner authorize an opening balance in the shadow Item Master.
  Record the cutover date, evidence/source and make sure stock wasn't
  also counted as post-cutover receipt/finished production.
- Staff may begin test-only recording of newly received materials and
  daily finished production after a valid tablet authorization and one
  owner-supervised trial. Compare directly with the official ledger.
- When goods physically leave Padova in reality, mirror dispatch to
  shadow. **Never print/send/issue the auto-generated shadow invoice to
  customers.** The old process remains authoritative.

For every first-week event, track: module, date, official reference,
shadow reference, quantity, official amount, shadow amount, mismatch,
time required, staff friction and proposed change. Don't silently
change historic records or overwrite evidence.

## Owner acceptance / go-live gate

Do not switch off old Terminal until (a) opening inventory, cash/bank,
A/R, A/P and tax/accounting treatment are reconciled; (b) staff tablet and
permissions tested; (c) full workflow and correction/void/retry scenarios
tested on real operational events; (d) reports and month/year boundaries
validated; (e) backups, user training and rollback documented and
approved. Shadow is NOT production and must not generate operational
side effects.

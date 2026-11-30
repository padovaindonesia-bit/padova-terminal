# PADOVA V2 — Apps Script staging

**Status:** isolated Apps Script `/dev` test previews only. Inventory, owner
purchasing, SO/dispatch, customer payments, invoices, operating expenses/Cash
Book, and supplier payments/A/P are under iterative sandbox testing. No live
PADOVA Terminal data is connected.

This folder is for a **new, standalone Apps Script project**, linked only to the
[PADOVA V2 Inventory Sandbox](https://docs.google.com/spreadsheets/d/1nVvEU51gktNpt8T4XDaokqw33O-yVgbyEWx4D62OBuI).
Never paste it over the existing live Inventory or Attendance Apps Script.

## Supplier Payments & Accounts Payable staging

Owner preview: [Supplier Payments & A/P](https://script.google.com/macros/s/AKfycbyTWVuYJgq21gOayZup1SIpSYxr4n7w7NWTdg2mAhQ/dev?ui=supplier-payments&v=1)

- `PADOVA_V2_Supplier_AP_Staging.gs` is the backend. The owner screen is
  `PADOVA_V2_Supplier_AP_Owner_Staging.html`.
- Four sandbox tabs: `Supplier Payments`, `Supplier Payment Allocations`,
  `Supplier Payment Events`, `Supplier Invoice Terms`. No invoice is re-entered:
  Accounts Payable is grouped by **supplier + supplier invoice number** from
  the existing owner-entered Purchasing lines.
- Invoices with blank or unreliable purchase amounts are flagged **AMOUNT
  MISSING** and excluded from known outstanding totals; no false zero-payable.
- Due dates are optional, owner-only, and entered explicitly rather than
  assumed from supplier credit terms. Six-month terms are supported.
- One supplier payment can partially settle one or several invoices of the
  same supplier. Unallocated amounts are tracked separately as supplier
  advances. Owner exceptions require a reason.
- One payment posts exactly one `SUPPLIER_PAYMENT` Cash Book OUT. Correcting
  allocations or due dates never moves cash. A bookkeeping void posts an
  offsetting `SUPPLIER_PAYMENT_VOID` IN and leaves audit history intact; it is
  **not** a real bank refund.
- Purchase edits are blocked when they would strand existing supplier payment
  allocations or lower an invoice below recorded payments. Correct/reverse the
  payment first, then edit the purchasing record.
- The V2 owner server checks signed-in identity. Staff APIs do not expose
  invoice costs, supplier payments, credit dates, or A/P figures.

The staging browser test created and then reversed a **fictional** Rp50,000
supplier payment and restored a fictional six-month due date to blank. The
test records remain in the sandbox audit trail, but the resulting A/P and Cash
Book net changes were reversed.

## What's implemented

- Staging spreadsheet ID allowlist (the live workbook is not a valid target).
- `setupPadovaV2Staging()` verifies existing headers and extends the **sandbox
  only** with purchase matching status, revision, and save-request headers.
- Minimal authenticated staff `doPost` actions: `stockIn`, `stockOut`, `itemLookup`.
- Single script lock for concurrent writes.
- Authoritative stock balance calculated from opening quantity + posted ledger
  movements, not browser-submitted `stockBefore`/`stockAfter`.
- Stable request ID deduplication and partial-write retry recovery.
- `stockOut` **with supplier reference** reverses unmatched goods receipts under
  the same item and reference. `stockOut` **without reference** records a normal
  material withdrawal. Fully reversed receipts stop being matchable to purchases.
- Item Master `Item Type` controls stock-in semantics. **Raw Material** MASUK
  **with supplier invoice/SO** creates a `GOODS_RECEIPT`. MASUK **without** a
  supplier reference can only correct material use recorded earlier the same day
  (`MATERIAL_ISSUE_CORRECTION_IN`), capped by that day's net usage. It never
  creates a receipt or purchase. **Finished Goods**
  MASUK creates only a `PRODUCTION_FINISHED` movement, no supplier receipt or
  purchasing record. Staff enter packed, ready-to-sell quantities once at the
  end of the day; BOM quantities are never deducted automatically.
- Finished goods `KOREKSI −` is limited to net production posted for that item
  on the same Jakarta day (`PRODUCTION_CORRECTION_OUT`). It is **not** dispatch.
  Material `KELUAR` without a supplier reference remains the daily material
  withdrawal. Item lookup displays today's recorded production/material use.
- `doGet(?ui=staff)` serves a staff-only screen; `doGet(?ui=owner)` serves an
  owner-only purchasing screen. All other GET requests return a health signal.
- One-time staging device-token provisioning, with its SHA-256 hash held only in
  Apps Script properties. Never commit the token or transmit it in a URL.
- Staff-only `PADOVA_V2_Staff_Staging.html` interface, backed by `v2StaffApi` using
  `google.script.run` from the **same Apps Script origin**. No prices, purchasing,
  or owner administration on the staff page.
- Small-screen quantity controls, item lookup by code, explicit success and
  failure states, one-time device-token entry, and safe same-ID retries when a
  response is interrupted. Both item and input form clear after a confirmed save.
- `v2OwnerApi` permits an explicit owner-only list of purchasing, SO, payment,
  invoice, expense, transfer, and A/P actions. Every call checks the signed-in
  Google account server-side. It cannot post staff stock movements.
- `PADOVA_V2_Owner_Staging.html` keeps the prior two-column owner design:
  supplier, invoice, item, quantity, cost, receipt matching, unmatched receipts,
  and editable purchasing history. Receipt selections synchronize the invoice
  reference and **operational stock quantity**. Correcting an invoice number
  automatically re-evaluates matching even without checking a receipt box.
- Supplier invoice quantities/units (e.g., **kg**) remain separate from
  operational stock quantities/units (e.g., **balls**). Matching always uses
  operational quantities; purchases **never** create stock movements.
- Purchase edits use stable purchase IDs, revisioned receipt-link records,
  owner-authorized updates, and request-ID deduplication/retry recovery. Previous
  allocations remain in the link ledger but only the latest revision counts.
- Legacy sandbox purchasing rows with a single Goods Receipt ID remain usable
  as inferred legacy allocations without changing historic rows.

## What isn't done yet

- This is not attached to the original browser-only demo or live Terminal.
- Raw-material daily consumption/correction and finished-goods production/
  correction have passed browser-to-Sheet staging tests with fictional items.
  Real-device/tablet acceptance testing remains outstanding.
- Camera QR scanner integration and persistent offline queue remain to be done.
- Transaction quotas, schema migrations, and recovery procedures need
  end-to-end tests on the staging Google Sheet and tablet.
- Broader staff correction policy and review/audit controls still need agreement
  and validation; **do not deploy this backend for real staff** yet.

## Deploy the production staging update

1. Use only the [PADOVA V2 Inventory STAGING Apps Script project](https://script.google.com/home/projects/1Li8-E-WzPeifHtHlQNm736RYhZbg41xGtiO5j8Pysmo0gEg3kH6YH12H/edit), not the live Terminal project.
2. Update `Code.gs` from `PADOVA_V2_Inventory_Staging.gs` and the existing
   `PADOVA_V2_Staff_Staging.html` from its matching source here.
3. Keep `Item Master` type labels `Raw Material` / `Finished Goods`; add only
   fictional active items for tests, and corresponding Current Stock formulas.
4. Test privately at the existing **editor-only** `/dev?ui=staff` preview.
   Do **not** change the existing owner-only `/exec` deployment or its access.
5. Verify raw `KELUAR` posts `MATERIAL_ISSUE`, raw `KOREKSI +` posts
   `MATERIAL_ISSUE_CORRECTION_IN` (only up to today's net use), finished `MASUK` posts
   `PRODUCTION_FINISHED`, a same-day finished correction posts
   `PRODUCTION_CORRECTION_OUT`, and retries do not double-count. No supplier
   receipt or purchase is created by production, and staff never see pricing.

The older `v2-prototype/index.html` remains a local demo, not the connected
owner interface. The new owner HTML is the intended integrated staging screen.

## Local regression tests

`node v2-prototype/apps-script/backend.test.mjs`

`node v2-prototype/apps-script/staff-ui.unit.test.mjs`

`node v2-prototype/apps-script/owner-ui.unit.test.mjs`

The test harness provides in-memory spreadsheet mocks, so no Google Sheet is
written while the tests run.

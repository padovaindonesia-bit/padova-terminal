# PADOVA V2 — four-workbook real-operations pilot

**Status 2026-12-01:** Four native Google Sheets have been created and checked.
The new cross-workbook router is committed on the **isolated**
`padova-v2-four-workbook-pilot` branch. **NOT deployed**: existing V2 /dev
and production PADOVA Terminal both remain on their current data sources.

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

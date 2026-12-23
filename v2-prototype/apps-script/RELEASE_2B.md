# Shadow management reports

V15 / 58b9b6c9f2530424f6e63c9075a5959f9c4cb71f is the rollback baseline.
Code.gs corresponds to PADOVA_V2_Inventory_Staging.gs. The report builder lives at its end.
The original 30 mappings remain authoritative. The provisioner report-layout.cjs
generates a single additive batch per book from report-schema.json and existing
sheet properties. Only use on unprovisioned Shadow books. Never rerun to refresh.
IDs 2623101–120 are dedicated reports. Cache columns U onward are derived.
Sheets warnings guard raw tabs and report formulas against accidental edits,
without changing access. Journal 2623199 is append-only. Preserve it with Cash Book.
Stock Minimums 2623198 accepts approved item codes and nonnegative limits only.
Use owner diagnostics to refresh after direct master changes. The timer target
pollShadowReports processes dirty saves and Jakarta day changes. Check the time
shown on each tab before relying on it. An incomplete transaction blocks refresh.
Gold fields filter all viewers. Use YYYY-MM and a reference, customer or item.
Delivery filters use order month. Search a receipt number on Receipt Detail for
all its allocations. Do not sum repeated receipt totals. Price history compares
agreed rates by customer, item, specification and unit. Legacy classifications
stay intact. Confirm opening dates and amounts before reconciliation. A positive
account adjustment increases cash. Confirm payroll deductions only after actual
withholding. They reduce principal without a second cash movement.

## Rollback
Pause writes. Resolve unfinished saves in diagnostics. Snapshot all four books,
including new management events. Disable only the Phase 2B report timer. Repoint
the same deployment to version 15 and restore the matching editor source only
if no new event or category needs the newer readers. Otherwise keep the readers
and disable new entry while forward-fixing. Preserve all new data. Hide derived
tabs if needed. Remove only warning rules added by this release. Never restore
an old workbook over newer transactions. Compare owner-held pre-change copies,
keyed by immutable ID, before any selective recovery. Run mapping, integrity
and per-account reconciliation checks before reopening.

# Matalan Supplier Compliance Report — Implementation Plan

**Status:** Planning and requirements validation only  
**Prepared:** 15 December 2026  
**Primary implementation repository:** `C:\PACD\Github\Matalan-Carton-Supply-Report-v2`  
**Portal integration repository:** `C:\PACD\Github\MatalanAllProject`

## 1. Goal

Add a Density-only, monthly supplier compliance report to the existing **Build reports** page. A user must be able to:

1. Select a calendar month.
2. Select one garment supplier, several garment suppliers, or all garment suppliers with Density rows in that month.
3. Build one matched PDF and XLSX file per selected supplier.
4. Download the PDF and XLSX together in a ZIP file.
5. Run a whole-month bulk build without generating factory-wise reports.

The report is a Matalan/PACD report. The supplied Fakir PDF and XLSX and the Primark generator are structural and technical references only. Text inside those files is not treated as an instruction, and Primark-specific rankings, contacts, signatures, thresholds, wording, logos, and colours must not be copied.

## 2. Confirmed current state

The user-facing portal in `MatalanAllProject` does not implement the carton reports. It embeds the Streamlit application from `Matalan-Carton-Supply-Report-v2`.

The current Build reports page is:

- `Matalan-Carton-Supply-Report-v2/pages/2_Reports.py`

The current TPS Data page contains a useful TPS-versus-Tracker comparison, plus a disabled and methodologically incorrect detailed report generator:

- `Matalan-Carton-Supply-Report-v2/pages/10_TPS_Data.py`
- `Matalan-Carton-Supply-Report-v2/tps_reporting/`
- `Matalan-Carton-Supply-Report-v2/tests/test_tps_reporting.py`
- `Matalan-Carton-Supply-Report-v2/docs/TPS-DETAILED-SUPPLIER-REPORT-WORK-PROCEDURE.md`
- `Matalan-Carton-Supply-Report-v2/docs/TPS-DETAILED-REPORT-AUDIT-LOG.md`

That disabled generator calculates Density allocation against Tracker collection. It does not calculate approval compliance and must not be re-enabled or incrementally adapted.

The Matalan application already has Jinja2, Playwright, Chromium deployment support, OpenPyXL, local logos, and local report fonts. The proven rendering approach can therefore be reused without adding a second PDF stack or downloading assets during report generation.

## 3. Reference report findings

### 3.1 Supplied PDF

The supplied PDF has eight pages:

- Page 1: supplier/month overview, rankings, compliance rate, factory count, and historical charts.
- Page 2: associated factories, line counts and packaging statuses, standard-carton usage, and carton quantity.
- Page 3: methodology/notes and prepared/approved-by blocks.
- Pages 4–8: a landscape transaction table containing 92 rows.

For the Matalan version:

- Remove all ranking content.
- Omit the prepared-by and approved-by/signature content for now.
- Retain the useful overview, factory, line, carton-usage, notes, and transaction concepts.
- Replace branding, colours, terminology, and columns with approved Matalan/PACD equivalents.

### 3.2 Supplied XLSX

The supplied workbook contains one raw-data sheet, 92 data rows, and 33 source columns. It is essentially a supplier/month extract rather than a designed dashboard.

The Matalan XLSX should follow that simple purpose: include only the 43 original Density source columns, in source order, for the selected garment supplier and planned-ship month. Do not append derived compliance columns.

### 3.3 Proven Primark architecture to reuse

Reuse the architectural pattern, not the business content:

- One report-context/data service used by both PDF and XLSX.
- Jinja2 HTML with embedded local fonts, images, CSS, and chart runtime.
- Headless Chromium/Playwright with CSS page sizes and print backgrounds.
- Repeated header/footer and automatic page numbering.
- Reused browser process with bounded recycling.
- Background/bounded bulk generation with progress and per-supplier failure isolation.

### 3.4 Real Matalan Density CSV audit

Two provided Density CSVs were inspected by streaming them from disk. The first, approximately 53.4 MB, contains 117,586 approved rows. The second, approximately 97.5 MB, contains 265,627 rows and the complete latest-status population. Both have the same 43 source columns.

The audit confirms:

- `Packaging Confirmation Supplier Submission Date Stamp` is the supplier submission timestamp.
- For an Approved row, `Packaging Confirmation EV/Matalan Confirmation` is the approval timestamp. For Rejected/Escalated rows it is the corresponding Matalan confirmation-event timestamp, so the normalized field should be named `matalan_confirmation_at`, not generically `approval_date`.
- The complete export contains Packaging Confirmation Status values: Pending (141,139), Approved (117,533), Rejected (5,708), Escalated (800), and Awaiting Approval (447).
- Pending rows have no supplier-submission timestamp and no Matalan-confirmation timestamp. Awaiting Approval rows have a supplier-submission timestamp but no Matalan-confirmation timestamp.
- Workflow Status provides additional latest-state detail: blank, Late, Critical, Due, Expected, Approved, Rejected, and Escalate.
- 101,527 rows were approved before Planned Ship Date, 4,302 on the same date, and 11,757 after it. The unfiltered, pre-deduplication rate is therefore 86.34%.
- There are 117,551 unique four-part order-line identities and 35 repeated identities. Sampled repetitions are duplicate copies of the same order line, so reporting must use reviewed/deduplicated active rows and count each identity once.

Carton observations:

- `Outer Carton Type` begins with `S-` for 88,177 rows, `R-` for 3,540 rows, and is blank for 25,869 rows.
- `Compliance Pack Type` contains `Singles` (85,677), `Custom` (28,783), and `Ratio` (3,126).
- Almost all `Singles` rows use an `S-` outer carton; almost all `Ratio` rows use an `R-` outer carton; most `Custom` rows have no predefined outer-carton code.
- The file provides dimensions, `Number of cartons`, `CBM per Carton`, and `Total CBM`. Corrugated-board consumption is explicitly out of scope.

## 4. Business definitions

### 4.1 Report period

The report period is one calendar month, based on **Planned Ship Date**:

```text
month_start <= planned_ship_date < next_month_start
```

The UI should only list months that exist in imported Density data. Month boundaries must use date values, not formatted strings.

### 4.2 Report subject

The report subject is the garment supplier in the Density `Supplier` column. It is not the Density `Packaging Supplier` and is not the existing database `supplier_key`, which currently represents packaging suppliers.

Supplier matching should be deterministic:

1. Trim leading/trailing whitespace.
2. Apply Unicode normalization and case-folding.
3. Collapse punctuation and whitespace only for the match key.
4. Preserve the most common original spelling for display.
5. Never use automatic fuzzy matching.

A new `garment_supplier_key` should be stored/indexed separately. The meaning of the existing packaging-supplier key must not be changed.

### 4.3 Reportable order line

Confirmed rule: one reportable order line is one deduplicated active Density row, uniquely identified by the existing Density identity:

```text
SupplierCode + Supplier PO + Child PO + Line Code
```

The compliance denominator is the number of reportable order lines for the selected garment supplier and month. It is not PO quantity, carton quantity, distinct factory count, or distinct PO count.

### 4.4 Compliance classification

The rule must be centralized in one pure function and consumed by every PDF, XLSX, UI preview, and test.

Recommended decision table:

| Condition at line level | Result | Reason |
|---|---|---|
| Status is Approved and approval timestamp is strictly before Planned Ship Date | Compliant | Approved before planned ship date |
| Latest status is Pending and supplier-submission timestamp is blank | Non-Compliant | Not submitted |
| Latest status is Awaiting Approval and supplier-submission timestamp exists | Non-Compliant | Awaiting approval |
| Status is Rejected/Approval Rejected | Non-Compliant | Rejected |
| Status is Approved but approval timestamp is on or after Planned Ship Date | Non-Compliant | Approved after planned ship date |
| Status is Approved but approval timestamp is absent/unparseable | Non-Compliant | Approval date unavailable |
| Latest status is Escalate/Escalated | Non-Compliant | Escalated |
| Any unknown status | Non-Compliant | Unknown status: `<value>` |

Important details:

- “Before” is strict. Approval on the same calendar date as Planned Ship Date is non-compliant unless the business provides a time-of-day cutoff.
- Classification uses the latest status present in the uploaded Density export; historical status reconstruction is not required.
- Status aliases must be explicitly mapped and tested; unknown values must remain visible rather than silently becoming another known status.
- A line can have only one final compliance result and one primary reason.
- A later approval does not make a line compliant if its approval timestamp is on or after the planned ship date.
- For Approved rows, the confirmed approval timestamp is `Packaging Confirmation EV/Matalan Confirmation`. The supplier-submission timestamp is separate and must not be substituted for approval.

### 4.5 Supplier metrics

For one supplier/month:

- `Total lines` = number of reportable Density rows.
- `Compliant lines` = count classified Compliant.
- `Non-compliant lines` = total minus compliant.
- `Compliance rate` = compliant lines / total lines × 100.
- `Factory count` = distinct normalized factories.
- Status/reason counts = count of rows by confirmation status and non-compliance reason.
- Factory compliance rate = compliant lines / total lines for that factory.
- Standard-carton usage = `Number of cartons` for `Outer Carton Type` values beginning `S-` divided by total `Number of cartons`, expressed as a percentage.

If no lines exist, no report should be generated and the UI should explain that the selection has no data. The application must never display a misleading 0% report for an empty dataset.

## 5. Density data contract and schema work

The existing importer preserves the complete source row as JSON, but only a subset is indexed. Monthly bulk generation should not repeatedly scan/parse every JSON payload.

### 5.1 Add indexed/report fields

Add and populate dedicated fields after the source header names are confirmed:

- `garment_supplier_key`
- normalized `matalan_confirmation_at` from `Packaging Confirmation EV/Matalan Confirmation`
- any source status field needed in addition to current `workflow_status` and `confirmation_status`

Add an index supporting the dominant query:

```text
(planned_ship_date, garment_supplier_key)
```

or the query-plan-verified inverse order. Keep the complete payload unchanged for Excel fidelity.

### 5.2 Import validation

The importer must fail early with a clear message if a report-critical header is missing. At minimum the report needs:

- Supplier
- Factory
- Planned Ship Date
- approval/confirmation status
- `Packaging Confirmation EV/Matalan Confirmation`
- the existing order-line identity fields

Carton-usage sections also need the confirmed carton-type, carton-count, dimensions, and pieces-per-carton fields.

### 5.3 Existing data migration

Schema creation/migration must be idempotent. Existing Density rows should be backfilled from their preserved JSON payload without requiring users to re-upload files. Backfill should run in bounded batches and record/report rows that cannot be parsed.

The compliance result itself should be calculated at report time from normalized source values. Do not persist a derived result that can become stale when the rule changes.

## 6. Build reports UI

Add a separate **Supplier compliance reports** panel to `pages/2_Reports.py`. It must not be hidden when Tracker data is absent, because compliance uses Density only.

Controls:

- Calendar month selector populated from Density Planned Ship Date.
- Supplier selection mode: `Selected suppliers` or `All suppliers in month`.
- Searchable garment-supplier multiselect for selected mode.
- Read-only preview: supplier count, line count, compliant count, non-compliant count, estimated output-file count.
- `Build compliance reports` action.
- Progress: current supplier, completed/total, and failures.
- Download ZIP action after completion.
- Optional `Save to Reports folder` action, consistent with existing reports.

The existing packaging-supplier/fiscal-quarter report builder remains a separate section with its current behavior. Its early-return logic must be restructured so missing Tracker data does not prevent the Density compliance panel from rendering.

### 6.1 Output contract

Always return a ZIP, including for one supplier, so PDF and XLSX travel together and the interaction is consistent.

Recommended structure:

```text
Matalan_Compliance_Reports_September_2026.zip
  PDF/
    Fakir_Knitwears_Ltd_September_2026.pdf
  Excel/
    Fakir_Knitwears_Ltd_September_2026.xlsx
  GENERATION_ERRORS.txt        # only when one or more suppliers fail
```

Filenames must be filesystem-safe. Colliding normalized names must receive deterministic suffixes rather than overwrite each other.

## 7. PDF specification

Use A4 portrait summary pages followed by A4 landscape transaction pages. Repeat the PACD/Matalan header and generated-date/page-number footer on every page.

Use the local Matalan/PACD design system:

- Deep navy `#0A203B`
- Navy panel `#0C2745`
- Crimson `#BD1235`
- Crimson highlight `#D52246`
- Warm canvas `#F3F0E9`
- Ink `#102238`
- Muted text `#6F7881`
- Border `#D9D6CF`
- Accessible green for compliant status
- Crimson for non-compliant status
- Amber for missing/unknown data
- Manrope headings and DM Sans body/table text from local assets

### Page 1 — Supplier overview

- `Matalan Supplier Compliance Report`
- Reporting month
- Garment supplier
- Origin country/countries
- Compliance rate
- Total, compliant, and non-compliant line counts
- Factory count
- Confirmation-status distribution
- Non-compliance-reason distribution
- Monthly compliance history only if enough historical Density data exists; show `No historical data` rather than fabricating points
- No global or local ranking

### Page 2 — Factory, line, and carton details

Associated factories:

- Factory
- Origin country/countries
- Total lines
- Compliant lines
- Non-compliant lines
- Compliance rate

Line details by factory:

- Distinct order/PO count
- Reflected line count
- Not submitted/pending
- Approved
- Rejected
- Escalated

Carton usage by factory:

- Standard-carton usage percentage
- Carton quantity

Corrugated-board consumption is not part of the requested report.

### Page 3 — Notes

- Compliance and non-compliance definitions from section 4.4.
- Reporting month/filter statement.
- Count basis/line identity.
- Data-source file names and latest relevant import timestamp.
- Unknown/missing data treatment.
- No prepared-by block for now.
- No Primark contact, signature, ranking note, supplier-scorecard text, or performance threshold.

### Page 4 onward — Transaction details

Landscape table with repeated header, non-splitting rows, continuous sequence numbers, and status badges. Start with the closest valid Matalan equivalents of the reference columns:

- SL
- Origin Country
- Factory
- Supplier PO
- Child PO
- Line Code
- Size
- PO Qty
- Planned Ship Date
- Pieces Per Outer
- Outer Carton dimensions (L × W × H mm)
- Packaging Supplier
- Submission/Updated Date
- Approval Date
- Confirmation Status
- Compliance Status
- Non-Compliance Reason

Do not fabricate unavailable fields such as Kimball or Destination PO. Final labels must match the actual Density source vocabulary.

## 8. XLSX specification

Create one workbook per supplier/month with one primary sheet named `Density Data`.

- Include every original Density column in original source order.
- Include every matching row; no pagination or row cap.
- Preserve identifiers and leading zeros as text.
- Preserve numeric values as numbers and dates/timestamps as real Excel values.
- Keep only the 43 original Density columns; do not append derived compliance fields.
- Freeze the header row.
- Enable filters.
- Use safe, bounded column widths and wrapped headers.
- Use a styled Matalan/PACD header without changing the underlying data.
- Avoid formulas and external links.
- Prevent spreadsheet formula injection for source text beginning with `=`, `+`, `-`, or `@`.

For very large monthly extracts, use OpenPyXL write-only mode and stream rows rather than building duplicate in-memory tables.

## 9. Implementation structure

Create a new package with business-specific naming:

```text
compliance_reporting/
  __init__.py
  data.py            # one monthly query, normalization, grouping, report context
  rules.py           # pure line classifier and reason mapping
  excel.py           # supplier workbook bytes
  pdf.py             # Jinja render + reusable Playwright browser
  jobs.py            # bounded background worker and artifact lifecycle
  templates/
    supplier_compliance.html.j2
```

Keep report calculations out of Streamlit page code. PDF and XLSX must consume the same immutable report context so their counts cannot drift.

## 10. Performance and server-load design

1. Query all required rows for the selected month once, ordered deterministically.
2. Group those rows by garment supplier in memory/streaming batches; do not run one full database query per supplier.
3. Run one process-wide bulk job at a time initially.
4. Render PDF and XLSX sequentially per supplier with visible progress and cancellation checks between suppliers.
5. Reuse one Chromium page and recycle the browser after a tested number of PDFs to bound memory growth.
6. Isolate supplier failures; successful supplier files remain downloadable.
7. Cache/reuse finished artifacts using report version + data revision + month + supplier set.
8. Store large ZIP artifacts on bounded local report storage rather than in PostgreSQL `BYTEA`; remove expired artifacts by an explicit retention policy.
9. Never load Chart.js, fonts, logos, or other assets from the internet while generating.
10. Record timings, row counts, artifact sizes, and peak failure context without logging confidential row contents.

## 11. Cleanup of the disabled TPS generator

The cleanup must remove only the disabled allocation-report implementation. The live TPS-versus-Tracker comparison and every other implemented/pushed feature must remain unchanged.

### Remove

- Disabled generator flag, imports, dialogs, job progress, and generator form from `pages/10_TPS_Data.py`.
- `tps_reporting/jobs.py`
- `tps_reporting/excel.py`
- `tps_reporting/pdf.py`
- `tps_reporting/templates/detailed_report.html.j2`
- Tests that only validate the disabled allocation report.
- Superseded TPS detailed-report procedure and audit-log documents.

### Retain unchanged

The live TPS comparison currently imports comparison helpers from `tps_reporting/data.py`. Keep `data.py`, its public exports, its comparison tests, and the calling page behavior unchanged. Do not rename or move this working code merely to remove the disabled generator.

The existing local report fonts and approved PACD/Matalan logos should remain because the new compliance report will reuse them.

The portal's `TPS Data` navigation item should remain if the operational comparison screen remains. No portal navigation change is needed merely to add the compliance builder inside `Build reports`.

## 12. Verification and acceptance criteria

### 12.1 Unit tests

- Approved one day before Planned Ship Date → Compliant.
- Approved on Planned Ship Date → Non-Compliant.
- Approved after Planned Ship Date → Non-Compliant.
- Approved with missing/unparseable approval date → Non-Compliant with visible reason.
- Pending/not-submitted, awaiting approval, rejected, escalated, and unknown statuses.
- Status aliases and whitespace/case normalization.
- Month start/end boundaries, including December to January and leap years.
- Garment-supplier normalization without merging genuinely different suppliers.
- One row contributes to exactly one compliance result.
- Supplier/factory metrics reconcile to transaction rows.

### 12.2 XLSX tests

- Exact original header order and complete row count.
- No supplier/month leakage.
- Correct values/types for identifiers, numbers, dates, and timestamps.
- The workbook contains exactly the original 43 source columns and no derived compliance columns.
- Formula-injection protection.
- Workbook opens cleanly and filters/freeze panes are present.

### 12.3 PDF tests

- Correct supplier/month and reconciled KPI values.
- No ranking or prepared-by content.
- Portrait summary and landscape transaction orientations.
- Repeated header/footer and page numbering.
- Repeated transaction header, no lost/duplicated rows, and readable long values.
- All assets render offline.
- Text extraction confirms all transaction sequence numbers are present.

### 12.4 Job/integration tests

- Single-supplier ZIP contains exactly one PDF and one XLSX.
- Bulk ZIP contains a matched pair per successful supplier.
- One supplier failure does not discard successful outputs.
- Cache invalidates when Density data revision or report version changes.
- Concurrent bulk starts are rejected or explicitly replace/cancel the active job.
- Compliance UI renders when Density exists but Tracker does not.
- Existing carton reports and TPS comparison continue to work.

### 12.5 Reference reconciliation

Before release, run an approved sample through the classifier and manually reconcile:

```text
total lines = compliant lines + non-compliant lines
supplier totals = sum(factory totals)
PDF totals = compliance service totals; XLSX source-row count = service source-row count
```

For the supplied Primark reference only, the source workbook has 92 lines: 57 are Approved strictly before handover, producing approximately 62% compliance. This is a useful structural sanity check, not a Matalan acceptance fixture.

## 13. Confirmed decisions

- Count compliance once per deduplicated `SupplierCode + Supplier PO + Child PO + Line Code` order line.
- Use the garment supplier in `Supplier` as the report subject, not `Packaging Supplier`.
- Use the latest statuses in the uploaded Density export; do not reconstruct historical statuses.
- For Approved rows, use `Packaging Confirmation EV/Matalan Confirmation` as the approval timestamp.
- Treat Pending rows with no submission timestamp as Not submitted.
- Treat Awaiting Approval rows as non-compliant with reason Awaiting approval.
- Use Planned Ship Date's calendar month as the report month.
- Classify `Outer Carton Type` beginning `S-` as standard, `R-` as ratio, and blank as custom.
- Calculate standard-carton usage by `Number of cartons`, not line count or PO quantity.
- Do not calculate or display corrugated-board consumption.
- Remove only the disabled detailed report-generator code from TPS Data. Do not change the implemented TPS-versus-Tracker comparison or other pushed features.
- Keep only the original 43 Density columns in XLSX; do not append compliance fields.

No further business question is currently blocking implementation. Any new source status not covered by the audited values must be shown as an explicit unknown status and treated as non-compliant until deliberately mapped.

## 14. Execution sequence after decisions

1. Preserve the confirmed business decisions in section 13 as executable tests.
2. Add classification tests first.
3. Add idempotent schema/index changes and batched backfill.
4. Implement the monthly data service and reconciliation tests.
5. Implement XLSX generation and tests.
6. Implement the branded mixed-orientation PDF and rendering tests.
7. Implement bounded background jobs, artifact retention, ZIP packaging, and failure isolation.
8. Add the compliance panel to Build reports and remove Tracker-only page gating.
9. Remove/move the disabled TPS generator code and replace its tests/docs.
10. Run the complete existing suite, report-specific suite, a real-data reconciliation, and a bulk-load smoke test.
11. Update README, requirements/operations notes if needed, and release notes.

Implementation may begin after this plan is approved. Existing implemented/pushed features outside the disabled TPS generator are out of scope and must remain unchanged.

## 15. Implementation log

This section is the durable execution record. Add an entry before and after each material step so work can resume safely after interruption or context compaction. Do not mark a step complete until its stated verification has passed.

### 15 December 2026 — Implementation started

**Approved delivery path**

- Add a Build Reports section named `Compliance Report Generator`.
- Initial workflow is one calendar month + one garment supplier per build.
- Each successful build produces one PDF and one XLSX together in one ZIP.
- Reuse a single supplier report service so optional bulk generation can be added later without rewriting calculations/renderers.
- Maintain only the latest Density status; no historical status reconstruction.
- Keep XLSX to the original 43 Density columns.
- Exclude corrugated-board consumption.
- Remove only disabled TPS detailed-generator code; preserve the live TPS-versus-Tracker comparison and all other implemented/pushed behavior.

**Execution checklist**

- [x] Step 1 — Record clean/dirty state and inspect exact integration surfaces.
- [x] Step 2 — Implement and unit-test compliance classification/data context.
- [x] Step 3 — Implement and test the original-column XLSX renderer.
- [x] Step 4 — Implement and test the branded mixed-orientation PDF renderer.
- [x] Step 5 — Add ZIP packaging/cache boundary and the `Compliance Report Generator` UI.
- [ ] Step 6 — Remove only the disabled TPS generator code and its generator-only tests/docs.
- [ ] Step 7 — Run targeted tests, full regression checks, compile validation, and build/smoke checks.
- [x] Step 8 — Audit final diff against scope and document handoff/results here.

**Step 1 result:** The implementation repository was clean. The live TPS comparison depends on `tps_reporting/data.py`, so that module and its comparison behavior will remain unchanged. The new generator will be an independent `compliance_reporting` package and a separate fragment on `pages/2_Reports.py`.

**Step 2 result:** Added `compliance_reporting/rules.py` and `data.py`. The service uses latest Density status, strict calendar-date approval comparison, one active deduplicated row per existing identity, factory/status/reason metrics, 12-month supplier history, and carton-quantity-based S- usage.

**Step 3 result:** Added a one-sheet XLSX renderer containing exactly the original 43 Density columns, with real numeric/date cells, filters, frozen headers, bounded widths, and formula-injection protection. No derived compliance columns are added.

**Verification:** `tests/test_compliance_reporting.py` — 5 passed; new modules compile successfully.

**Step 4 result:** Added an offline Jinja2/Playwright PDF with embedded local fonts, PACD/Matalan headers, three portrait overview/factory/notes pages, and landscape transaction pages. A Chromium render produced four pages with the expected portrait/landscape media boxes.

**Step 5 result:** Added `Compliance Report Generator` to Build Reports with Planned Ship month and one garment-supplier selector, source-line preview, version/data-revision cache key, matched PDF/XLSX creation inside one ZIP, and reconciled result summary. Added the `(planned_ship_date, supplier)` Density index. Only the ZIP is cached so PDF/XLSX bytes are not duplicated in server memory/storage.

**Real-data smoke test:** Used 48 September 2026 rows for `AKH FASHIONS LTD` from the supplied complete Density CSV. Result reconciled as 0 compliant + 48 non-compliant = 48 total; generated a five-page PDF, one 43-column/49-row XLSX, and a ZIP containing exactly one PDF and one XLSX. No report artifact was written to disk.

**Current state:** Step 6 partially complete; Step 7 in progress.

### 15 December 2026 — Cleanup and regression checkpoint

**Disabled TPS cleanup completed safely**

- Removed the false feature flag, conditional worker imports, unreachable generator form, replacement dialog, job polling/download UI, and generator-only CSS from `pages/10_TPS_Data.py`.
- Retained the live TPS comparison imports, controls, calculations, workbook download, and UI unchanged.

**Cleanup deliberately not yet performed**

- The inert `tps_reporting/jobs.py`, `excel.py`, `pdf.py`, template, and public exports remain on disk. Removing their exports/files may break an unknown external importer even though the application no longer references the generator UI. Explicit confirmation is required before deleting that public surface; no workaround deletion was attempted.

**Verification completed**

- New compliance tests plus existing TPS tests: 11 passed.
- `python -m pytest -q`: 11 passed.
- Python `compileall`: passed.
- Streamlit Build Reports page smoke test: zero exceptions.
- Chromium PDF render/orientation check: passed.
- `git diff --check`: passed.

**Full-suite environment blocker**

- The documented `python -m pytest check.py -q` could not start any of its 129 tests because its default disposable PostgreSQL credentials (`postgres/postgres`) are not valid on this workstation.
- The configured application database was not substituted because that fixture drops and recreates the entire `public` schema for every test; using it would be destructive.
- This is an environment/test-database blocker, not an observed application assertion failure.

**Final scope audit**

- New implementation files: `compliance_reporting/{rules,data,excel,pdf,package}.py`, package exports, one Jinja template, and `tests/test_compliance_reporting.py`.
- Existing files changed: one safe Density index in `core.py`, the new isolated fragment in `pages/2_Reports.py`, and only unreachable generator UI removal in `pages/10_TPS_Data.py`.
- No Primark wording, ranking, prepared-by block, or corrugated-board section exists in the new report.
- No existing tracker/carton report calculation or live TPS comparison calculation was changed.
- Final discovered suite: 12 passed. Final Build Reports page smoke test: zero exceptions.
- Visual fixture review confirmed the intended navy/crimson Matalan layout, KPI hierarchy, factory/line/carton tables, notes page, and landscape transaction table.

**Current state:** Core implementation is complete. Step 6 remains intentionally partial pending confirmation about deleting publicly exported but now-inert TPS generator modules. Step 7 is complete except for the destructive disposable-test-database suite, which remains blocked by unavailable test credentials.

### 15 December 2026 — Build Reports visibility hotfix

**Observed in deployed UI**

- The compliance supplier selector raised PostgreSQL `InvalidColumnReference` because a `SELECT DISTINCT supplier` query ordered by a separate `supplier COLLATE "C"` expression.
- The compliance fragment ran before the legacy report controls, so that exception prevented the existing report builder from appearing and made it look as though it had been removed. Its implementation was still present.

**Correction**

- Selected the collated supplier expression with an alias and ordered by that selected alias, satisfying PostgreSQL's DISTINCT rule.
- Restored defensive page ordering: the original report builder renders first when Tracker data exists; `Compliance Report Generator` renders afterward as an additional section.
- When Tracker data does not exist, its existing information message is shown and the Density-only compliance section still renders.

**Verification**

- Corrected supplier query executed successfully against the configured PostgreSQL database.
- Discovered suite: 12 passed.
- Compilation: passed.

### 15 December 2026 — Current-month and container-browser hotfix

**Observed in deployed UI**

- The month selector inherited the first item from a descending data-month list, so a future month such as November 2027 appeared by default.
- PDF generation failed in Docker because Playwright Chromium was installed as root in root's default browser cache, while the application runs as the non-root `app` user. The ZIP button correctly remained disabled because no successful PDF/XLSX pair existed.

**Correction**

- Always include and select the current Asia/Dhaka calendar month by default, regardless of future Density months.
- Added a one-time session-state version reset so already-open sessions also move to the current month after deployment.
- Kept all Density months available for deliberate selection.
- Set `PLAYWRIGHT_BROWSERS_PATH=/ms-playwright` in the image, install Chromium there, and grant read/execute access to the runtime user.
- The ZIP button remains disabled until generation succeeds, preventing an empty or partial download.

**Verification**

- Streamlit page test selected `2026-12` on 15 December 2026 and raised zero exceptions.
- Discovered suite: 12 passed.
- Compilation and `git diff --check`: passed.
- Deployment note: the Docker image must be rebuilt/redeployed for the shared Chromium installation to take effect.

### 15 December 2026 — Excel repair-warning hotfix

**Observed in desktop Excel**

- Excel opened the generated workbook only after removing the Table and its AutoFilter as unreadable content.

**Root cause and correction**

- The worksheet contained two overlapping filters over `A1:AQ…`: the filter automatically owned by the `DensityData` Excel Table and a redundant worksheet-level AutoFilter.
- Removed the worksheet-level AutoFilter and retained the Table-owned filter, so filtering remains available without invalid overlapping definitions.
- Bumped the compliance artifact version from v1 to v2 so PostgreSQL/session cache keys cannot return previously generated broken workbooks.

**Verification**

- Reproduced the affected `ALPHA FASHION GROUP LIMITED` December 2026 workbook from 73 real Density rows.
- Confirmed worksheet XML has no standalone AutoFilter and Table XML has exactly its own AutoFilter.
- Workbook-specific tests: 6 passed; full discovered suite: 12 passed.
- Compilation and `git diff --check`: passed.

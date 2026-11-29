# Discharged inpatient filters — 2026-11-29

## Scope and implementation

- FE only, based on refreshed `origin/main` at `37e0f07`; the repository has no `dev` branch.
- Add date-of-discharge quick periods (day, Monday–Sunday week, month), custom inclusive date range, and all-history option to the Discharged tab only. Keep all history as the default.
- Search pet name/code, appointment code, cage label and attending veterinarian; case/accent-insensitive Vietnamese matching.
- Preserve the server-enforced “Chỉ ca tôi phụ trách” filter. Reset clears date, search and mine; filter changes reset pagination.
- BE list query does not accept discharge-date/text filters. Read all status/mine pages at 100 records/request, then filter and paginate locally; do not silently filter just the first page. Abort stale requests; show retry on any page failure rather than partial results. No BE or clinical writes.
- Existing admitted list remains server-paginated. Responsive wrapping controls, internally scrolling table.

## Verification

- `npm test`: 421 total, 420 passed, 1 existing skipped, 0 failed.
- Targeted inpatient tests: 10/10 passed, including inclusive Vietnam midnight boundaries, unaccented search, second-server-page matching, deduplication, cancellation/failure and leap-month/week periods.
- Production build passed; existing large-bundle advisory remains.
- Chromium mocked API checks passed at 1366, 390 and 320 px: text search across two server pages (101 records), empty result, reset, day/week/month, mine, refresh failure and retry. No uncaught page errors or API writes; document width equals viewport width.
- Evidence/scripts stored outside repository: `D:/ki9/Code/outputs/inpatient-discharge-20261129/` and `D:/ki9/Code/outputs/inpatient-discharge-check.py`.
- Browser fixtures are fictional; not a live-BE integration test. Custom-range calendar boundaries covered by unit tests, not browser interaction.

## Trade-off

Reading full discharge history costs additional requests on first load/refresh or mine change; filtering and local page changes do not refetch. Server-side date/text filtering would be preferable for a large archive, but is outside this FE-only scope. Offset pagination is not a transactional snapshot if data changes during traversal.

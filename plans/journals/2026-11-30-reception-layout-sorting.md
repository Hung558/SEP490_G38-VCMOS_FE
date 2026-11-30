# Reception layout and status sorting — 2026-11-30

## Scope and acceptance

- [x] Pull main before edits. Repository has no dev branch; base is main 7eb5644.
- [x] Remove all four right arrows from front-desk work shortcuts, preserve icons and destinations.
- [x] Keep eight status filters in a single row on the left and cage action on the right, with a vertical separator.
- [x] On narrow screens scroll only the metric strip; keep nine tiles on one row and preserve keyboard focus visibility.
- [x] All, Booked (Chờ tiếp nhận) and WaitOwner retain existing API order and pagination. WaitOwner was not requested to change.
- [x] CheckedIn sorts checkedInAt descending; InProgress, Done and Overdue sort updatedAt descending; Cancelled sorts cancelledAt descending.
- [x] Verified real timestamp names in the existing BE model and FE response types. No BE edits.
- [x] Sort the complete filtered dataset before UI pagination, not just the currently fetched page. Respect the API's max 100 and actual returned page size.
- [x] Cache one complete filtered result. UI paging reuses it; scope/revision changes reload it. Errors/aborts/incomplete results never publish partial sorted data.
- [x] Missing/invalid timestamps go last; equal timestamps retain API order. No invented timestamps or payload changes.

## Verification

- npm test: 481 passed, 1 pre-existing skipped, 0 failed (482 total).
- npm run lint: passed.
- npm run build: passed; existing large-bundle warning remains.
- Independent scoped simplify/review: clean, no edits; 10 sorting tests passed.
- Browser integration: 1600x1000, 1366x900 and 390x844. All seven status orders, multi-page sorting, cached UI paging, later-page API failure/retry/refresh, nine aligned tiles, separator, no shortcut arrows, cage/shortcut navigation, no document overflow and no page errors passed.
- Browser used intercepted APIs only, natural synthetic names, zero write requests. Live BE persistence not tested.
- Evidence: D:/ki9/Code/outputs/reception-layout-20261130/results.json and screenshots; harness D:/ki9/Code/outputs/reception-layout-browser.py.

## Limitations

- FE-only sorting requires reading all matching records for the five sorted statuses on the first load. Broad all-date scopes can need more API calls; use date filters. API order is unchanged for the other statuses.
- Without a BE snapshot token, separate paginated reads cannot guarantee a transactional snapshot during concurrent changes. Changed totals, incomplete pages and duplicate IDs are rejected with a refresh prompt.
- PR should remain open for team review; do not auto-merge.

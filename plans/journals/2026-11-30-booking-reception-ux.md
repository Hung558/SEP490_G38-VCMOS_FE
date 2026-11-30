# Booking and reception UX feedback — 2026-11-30

## Scope and base

- FE only; base `origin/main` at `eb225ed` was fetched and pulled before changes.
- Branch: `feat/booking-reception-ux-20261130`.
- Implement leader feedback 1, 2, 3, 4 and 6 without new backend contracts.
- Feedback 5 (per-doctor queue size in the selected shift) is explicitly deferred by the user. No fabricated queue counts or BE changes.

## Acceptance

- [x] Shared medical/other service-group filter in owner booking, walk-in reception, receptionist add-service panel and legacy owner add-service modal.
- [x] Medical categories: Examination, Vaccination, Paraclinical, Inpatient. Other: Grooming. Mapping follows catalog category, not an override of the staff role.
- [x] Switching groups changes available options only. Existing service selections, labels, order and emergency flags remain intact; inactive services remain excluded.
- [x] Removed the standalone “Chuồng” divider from check-in while retaining cage selection/isolation rules.
- [x] Reception list has all seven status tiles plus all-status tile; removed redundant status dropdown.
- [x] Tile counts use the same date range, code and booking source as the table, ignoring selected status and table pagination. Clicking a tile resets page only; other filters remain.
- [x] Receptionist starts on today in Vietnam; Admin retains all-date default. Explicit/cleared dates and summary errors remain filterable. Unknown counts are not shown as zero.
- [x] Remove visible S/O/A/P prefixes/badges and SOAP heading from medical forms, read-only views, pet timeline and staff-profile screen names. Internal fields and write rules unchanged.
- [x] Staff options, shared schedule rows and public staff cards display names without internal account codes. IDs remain in payloads and administrative data.

## Verification

- Unit suite: 472 tests, 471 passed, 1 existing skip, 0 failed.
- `npm run lint` and production build passed; existing large-bundle warning remains.
- Independent review found no concrete bugs; simplifier changed stale comments only and verified identical emitted JavaScript.
- Mocked-API Playwright checks at 1366×900 and 390×844: all status tiles, date/code/source preservation, all dates, reset, failed-summary retry with usable filters, Admin default, owner/walk-in service filtering, hidden selection and emergency preservation, staff names, medical field labels, locked subjective note, unchanged draft-save payload and removed check-in divider.
- Browser requests were intercepted; no live clinic records were created or modified. Live BE persistence was not tested.
- Evidence and scripts: `D:/ki9/Code/outputs/leader-ux-20261130/`, `leader-ux-browser-check.py`, `leader-ux-clinical-check.py`, and `leader-ux-{tests,lint,build}.log` in the parent outputs directory.

## Remaining

- [ ] Feedback 5: agree on queue-count semantics (waiting/in-progress, date/shift and doctor) and API data before implementation.

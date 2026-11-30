# Owner dashboard actions and booking modal — 2026-11-30

## Request and scope

- Move Add pet and Book appointment to the top of the owner dashboard.
- Open booking in a modal, not an inline section inside the appointments tab.
- Keep row-level booking shortcuts, preselecting that pet.
- FE only; no API changes or dependencies.

## Baseline

Pulled `main` successfully (already current at `7eb5644`) before creating
`feat/owner-dashboard-booking-modal-20261130`. Reception layout/sorting PR #74
is a separate, unmerged change and is not included here.

## Implementation

- Top actions are available on both tabs, before the pet visits overview.
- Removed duplicate Add/Book actions in the two table card headers.
- Existing pet-create modal is reused, with no changes to pet upload/save logic.
- Existing QuickBookingSection is reused inside a titled, height-bounded Ant
  Design modal with internal scrolling, close control and responsive width.
- Opening from a pet row keeps the current tab; closing leaves that tab intact.
- Existing booking links preserve pet, services and navigation-state notes;
  consumed query parameters do not reopen the modal after a reload.
- Successful booking refreshes visits/appointments and retains its success view.
  View appointments closes the modal and activates the appointments tab.
- Empty-pet/add-another-pet actions open the pet-create modal without stacking
  the booking dialog underneath it. Reopening booking starts a fresh form.

## Verification

- Narrow tests: 22 passed (modal wiring, service groups, visits).
- Full suite: 476 total; 475 passed; one existing skipped; zero failures.
- ESLint passed. Production TypeScript/Vite build passed; existing large-bundle
  warning remains (~2.43 MB entry chunk).
- Updated the old copy assertion from the removed inline-card title to the
  actual new dialog title, retaining the no-decorative-emoji requirement.
- Independent bounded static review: clean; no edits requested.
- Local Chromium integration at 1366x900 and 390x844 exercises the real router
  and form with all API calls intercepted: top actions on both tabs, add dialog,
  row pet preselection, validation, service-group preservation, failed-save
  retry, successful booking/view-list refresh, reset on reopening, booking
  links and state note, keyboard close, pet-load retry and empty-pet bridge.
- Browser checks assert dialog fits viewport, no horizontal page overflow and
  no JavaScript page errors. No real backend writes or records created.

## QA artifacts (local, not committed)

- `D:/ki9/Code/outputs/owner-booking-modal-check.py`
- `D:/ki9/Code/outputs/owner-booking-modal-20261130/results.json`
- `D:/ki9/Code/outputs/owner-booking-modal-20261130/owner-dashboard-1366.png`
- `D:/ki9/Code/outputs/owner-booking-modal-20261130/booking-modal-1366.png`
- Corresponding 390-pixel screenshots in the same directory.
- `D:/ki9/Code/outputs/owner-booking-tests.log`
- `D:/ki9/Code/outputs/owner-booking-lint.log`
- `D:/ki9/Code/outputs/owner-booking-build.log`

## Boundaries

Browser integration uses fixtures, not a live-backend end-to-end verification.
Other-session edits in FrontDeskDashboard and its action tests are preserved
and excluded from this commit. Push as a separate PR for review; do not merge.

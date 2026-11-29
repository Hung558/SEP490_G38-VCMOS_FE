# Invoice prescription usage instructions — 2026-11-29

## Scope and implementation

- Synced origin/main (97d4a2a, merged PR68); no remote dev branch. Separate FE fix branch.
- Existing medical-record requests already include dosage, frequency, durationDays and instructions; the invoice product collector was discarding them.
- Preserve a usage summary for every prescription row, including multiple rows for the same product. Show these beneath the product name beside the existing quantity input.
- Explicit fallback when the record contains no usage details. Wrap long/multiline instructions and stack quantity controls on narrow screens.
- No backend changes, no automatic dispensing calculations, no changed invoice payload or product grouping.

## Verification

- npm test: 429 tests, 428 passed, 1 existing skip, 0 failed.
- npm run lint and npm run build passed (existing bundle-size and baseline warnings remain).
- Chromium browser checks with mocked APIs at 1366px and 390px: usage details, two prescription rows for one product, missing-instruction fallback, manual quantity edit 1 to 10, exact unchanged invoice payload, error handling preserving quantity, no page errors or modal horizontal overflow.
- Evidence: D:/ki9/Code/outputs/invoice-instructions-20261129/results.json and prescriptions-1366.png / prescriptions-390.png.
- No writes to a live backend/database; live invoice creation was not exercised.

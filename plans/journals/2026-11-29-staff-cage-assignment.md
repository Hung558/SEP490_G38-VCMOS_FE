# Staff cage assignment — 2026-11-29

## Scope

- Based on updated main `ea526d1` (includes merged discharge-filter PR #66). No dev branch exists in this repository.
- FE-only: enable “Xếp thú cưng” on available holding cages for Veterinarian and Groomer, alongside Receptionist.
- Existing BE route authorizes all three roles for POST /cage-assignments, but GET /appointment-orders remains Admin/Receptionist-only.
- Vet/spa candidates therefore come from GET /appointment-services/my-queue (token-scoped assigned services), deduplicated by order, retaining only CheckedIn/InProgress/WaitOwner orders without open cage assignments. Resolve pet names through the existing authorized pet detail API.
- Keep Admin board read-only, cage catalogue CRUD Admin-only, and board release buttons Receptionist-only as before. Inpatient admission remains a separate veterinarian flow; no direct ward assignment from this modal.
- Keep existing weight/isolation checks, mutation failure messages and refresh-on-success behavior. Explain the own-cases scope in the staff modal.

## Validation

- npm run lint passed.
- npm run build passed; existing large-bundle advisory remains.
- npm test: 423 total, 422 passed, 1 existing skipped, 0 failures.
- Unit additions cover assignment role matrix, duplicate/unpopulated orders, excluded pre-check-in/terminal statuses and existing cage exclusion.
- Chromium with intercepted fictional APIs: Veterinarian at 1366 px and Groomer at 390 px both select an assigned pet, submit exactly one expected cage/order POST, close the modal and see the occupied card. Neither calls the reception-only order list. Receptionist regression passes using the original order endpoint and release button; Admin has no assignment button. No uncaught page errors.
- Evidence/scripts outside repository: D:/ki9/Code/outputs/staff-cage-20261129/ and D:/ki9/Code/outputs/staff-cage-check.py.
- Not live-BE integration; no real data was created or modified. Staff cannot browse all clinic orders without a separate BE contract change.

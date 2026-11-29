# Inpatient log creation timestamps — 2026-11-29

## Scope

- Synced latest origin/main 40e9c15 (merged PR69); no remote dev branch. FE-only separate fix branch.
- BE already returns dailyLogs.createdAt independently of the user-selected YYYY-MM-DD date. No changes to BE, save payload, log ordering or permissions.
- Display actual creation time as HH:mm DD/MM/YYYY (giờ Việt Nam), retaining the original observation date to avoid misrepresenting backdated entries.
- Apply to the staff inpatient drawer, owner daily logs and nested timeline inpatient logs.
- Missing/invalid/date-only/timezone-less timestamps explicitly show “Chưa có thời gian ghi”; never invent midnight or current time.

## Verification

- npm test: 432 total, 431 pass, 1 existing skip, 0 fail.
- npm run lint and npm run build passed; existing baseline/bundle-size warnings remain.
- Chromium mocked API checks: veterinarian drawer and owner journey logs at 1366px / 390px, browser timezone America/Los_Angeles. Separate same-day entries show 22:53 and 22:58 Vietnam time, backdated log keeps 28/11 date and actual 29/11 creation date, missing time fallback works. Staff date-only entry form remains unchanged. No API writes or page errors.
- Evidence: D:/ki9/Code/outputs/inpatient-log-time-20261129/results.json and role-specific screenshots.
- Nested timeline renderer checked by type/build and shared formatter tests; browser tests exercised the owner daily-log section while timeline API was mocked unavailable.
- No live backend writes.

# Shared image drag-and-drop — 2026-11-30

## Request and sync

- Apply one image selection experience everywhere in FE: drag a file from a folder or click to choose; clipboard paste is explicitly not required.
- FE was clean on main at `15bdfca` (merged PR71). Fetched origin and pulled main with `--ff-only` before implementation; already up to date. The remote has no dev branch.
- Branch: `feat/shared-image-dropzone-20261130`. No BE source, dependency, schema or database changes.

## Implementation and acceptance

- One controlled `components/common/ImagePicker` supplies a keyboard-accessible file chooser, drag-over feedback, local previews, removal, Vietnamese validation feedback and object-URL cleanup. Selection never uploads by itself.
- All six image input components now reuse it: pet create/edit; AI assessment; spa before/after photos; staff subtask results; community post cover; timeline share cover and selected milestones. A final source scan finds the only native file input in the shared component.
- Preserve domain rules: pet and AI accept JPG/PNG at most 5 MiB; community/timeline JPEG/PNG/WebP at most 5 MiB; spa/subtask JPEG/PNG/WebP strictly below 5 MiB. Reject empty files. AI allows three images; timeline's existing ten-milestone limit remains in the request builder.
- Single slots reject multi-file drops visibly and retain the current draft. AI appends valid files up to three, reports invalid/overflow files, and deduplicates repeated local file metadata.
- Preserve pet saved-photo replacement-only behavior, community remove/keep-old semantics, and timeline service-photo fallback. Actual payload builders and multipart field names remain unchanged.
- Disabled prop AND effective native fieldset disabling block selection, drop, removal and error clearing. Review caught the fieldset case; fixed it and added explicit saving propagation in the post editor.
- Invalid selection can be cleared without supplying an image so spa/subtask text-only submission remains possible.
- Modal content is viewport-bounded and scrollable; mobile AntD margins are reset locally to keep the footer inside the viewport.

## Verification

- Node: 446 tests total, 445 passed, one pre-existing skip, zero failures. Six new tests cover selection policy, mixed batches, limits/boundaries and shared-component adoption.
- ESLint and production TypeScript/Vite build passed. Existing large-bundle warning remains.
- Chromium real-router QA with isolated mocked API responses at 1366x900, 390x844 and 390x640: pet create/edit fallback, AI three-file handling and keyboard chooser, community post, spa before/after and subtask results for Groomer/Veterinarian. Click/drop, reject/recover, removal/reselection, no automatic uploads, failed-save draft preservation, multipart field names, bounded modals and no horizontal overflow verified.
- Holding a post request verified saving-state drop/removal rejection; separately setting an ancestor fieldset disabled verified the inherited guard. Pet preview replacement/modal close verified object-URL revocation.
- Timeline share regression QA at 1366x900, 390x844 and 390x640: click/drop, size/type validation, selected milestone multipart mapping, deselected image omission, retry/draft retention, cancel/reset, JSON without images, preview failure/empty state, ten-image limit and mobile footer reachability passed.
- No browser page errors. Evidence/scripts/results kept outside the repository under `D:/ki9/Code/outputs/shared-image-*`.
- Browser API requests were intercepted: no production writes or real clinic test records. Real backend persistence/storage upload is not claimed by these browser checks.

## Review and completion

- Independent review completed; inherited fieldset issue resolved with follow-up review. No remaining actionable findings.
- Create/push a review PR against main; do not auto-merge.
- AgentKit journal CLI was unavailable (`ak` not found), so this journal is persisted directly. AgentWiki publish skipped.

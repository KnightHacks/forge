# Career job source adapters Status

Current phase: Implementation and validation

## Decision log

- 2026-11-13: Start with #652, Cron source adapters; keep API, DB, scheduling,
  Discord delivery, and Blade integration out of this slice.
- 2026-11-13: Cron emits a provisional raw observation with source/external
  IDs, track, raw company/title/apply URL, optional source URL/date, original
  location text(s), and optional source fields. Coordinate with #649 before API
  hookup.
- 2026-11-13: Keep source registrations code-owned and easy to extend; Discord
  routing remains officer-configurable separately.
- 2026-11-13: Test source families for valid field mapping and explicit failure
  on HTTP, malformed-payload, and required-field errors; adapters have no API,
  DB, or Discord side effects.
- 2026-11-14: Rebased onto `origin/main` at `98f3f9d3`, bringing in merged #647
  and #648. GitHub feed output now uses `provider`/`boardKey` for `JobSource`
  and listing fields aligned with `Job`/`JobObservation`.
- 2026-11-14: During local verification, PostgreSQL 16 on port 5432 accepted
  the existing ignored root `.env`; `pnpm db:migrate` applied 67 migrations,
  including the merged JobSource, Job, and JobObservation tables. The temporary
  worktree-specific Compose image, port binding, and volume changes have since
  been reverted.
- 2026-11-14: Reverted the temporary `.env.example` and Getting Started edits;
  Compose and setup docs now remain unchanged from upstream.
- 2026-11-14: This checkpoint implements only GitHub Markdown/JSON feeds.
  Jobright, direct ATS, and company API adapters are still required for #652.
- 2026-12-08: Aligned the Cron snapshot envelope with the #649 ingestion
  contract: `complete` describes parse completeness and `inventory` describes
  whether absent listings may be closed. GitHub file feeds emit full
  inventories.
- 2026-12-09: Implemented Jobright, company API, and direct ATS adapter
  families. Added the approved `marked` and `htmlparser2` dependencies.
- 2026-12-11: Verified the strict snapshot/listing schema against
  `origin/api/career-job-ingestion`. Its status records that the #652 owner
  approved `source` identity, optional `track`, and `complete` plus `inventory`
  in #633. Added deterministic fixtures for all 10 direct ATS providers,
  Jobright, and IBM/Microsoft/NVIDIA.
- 2026-12-11: Added the user-supplied 831-row CS Job Poster watchlist for this
  coordinated in-club port. The registry resolves it to 621 unique supported
  boards across all 10 implemented ATS providers.
- 2026-12-13: Fixed four row-level adapter bugs reported on PR #687: skip
  Simplify rows marked closed with a lock instead of an apply URL, split
  newline-separated GitHub locations, bound SmartRecruiters detail lookups and
  isolate individual failures, and skip malformed Jobright cards when valid
  siblings remain.

## Open questions

- Unsupported ATS families in the source watchlist remain excluded until their
  adapters are implemented.

## Task list

- [x] Confirm source-adapter-only scope and provisional handoff.
- [x] Approve observable test cases.
- [x] Implement the GitHub feed registry and Markdown/JSON parsing against the
      merged schema contract.
- [x] Add inventory semantics to the snapshot envelope for #649 ingestion.
- [x] Implement Jobright, direct ATS provider families, and IBM/Microsoft/NVIDIA
      company API adapters.
- [x] Add the supplied company catalog and verify its supported ATS registry
      size (621 unique direct ATS boards).
- [x] Verify the raw snapshot/listing contract with the #649 implementation
      branch and its recorded approval in #633.
- [x] Add deterministic adapter-family tests and reject returned rows missing
      required observation fields.

## Validation / commands

- `pnpm install --frozen-lockfile`: completed; workspace reports Node 22.23.1
  while the repo requests Node `^24.22.1`.
- `pnpm forge:feature career-job-sources "Career job source adapters"`:
  completed.
- `git rebase origin/main`: completed; branch now includes merged #647 and #648.
- `pnpm db:migrate`: passed against local PostgreSQL 16 at port 5432; 67
  migrations applied.
- `pnpm --filter=@forge/db test -- src/tests/career-schema.test.ts src/tests/career-migration.test.ts`:
  passed (7 tests).
- Cron GitHub feed test, typecheck, and lint: passed after schema adaptation.
- Full Cron tests: passed (68 tests); focused GitHub-feed tests: passed (6).
- Scoped ESLint for the two changed Cron TypeScript files, with a 3 GB Node
  heap cap: passed.
- Repository-wide `pnpm verify:precommit` and default-heap ESLint were
  interrupted by Node heap exhaustion; no further concurrent or repo-wide
  checks will be run in this environment.
- 2026-12-08 contract update: `git diff --check` passed. The command
  `pnpm --filter @forge/cron typecheck` could not run because installed pnpm
  11.25.0 does not satisfy the repo's `^9.6.0` engine; `corepack` is
  unavailable in this shell.
- 2026-12-09: Cron TypeScript typecheck passed after building local consts
  declarations. No tests were run during this adapter expansion.
- 2026-12-11: Cron Vitest suite passed: 92 tests. Scoped ESLint and the Cron
  TypeScript typecheck passed. The initial focused test run
  exposed and fixed `__NEXT_DATA__` script-node detection and Workday relative
  application URL resolution. Direct ATS mapping tests cover all 10 providers.
- 2026-12-11: Initial research copy of the upstream CSV was removed while
  permission was unclear. The user subsequently supplied the file and
  authorized this coordinated in-club port; the approved catalog is now bundled
  and wired into the default registry.
- 2026-12-11: Added the user-provided CSV, RFC-style parser, default registry
  wiring, provenance note, and tests for 831 input rows resolving to 621 direct
  ATS boards.
- 2026-12-13: Prettier passed for changed files; scoped cron ESLint reported no
  errors (two max-lines warnings); `pnpm --filter @forge/cron typecheck`
  passed. Tests were not run for this follow-up.

## Links

- PRs:
- Issues: #633, #652, #649
- Discord/thread context:

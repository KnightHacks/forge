# Career job ingestion Status

Current phase: Implemented; review fixes applied, awaiting human review (fixes not committed)

> This file is the maintained progress tracker for the feature/change. Keep it current whenever decisions, tasks, validation, or open questions change.

## Decision log

- 2026-11-13: Cross-source dedupe matches only on IDs: ATS requisition keys and the normalized apply URL, with a source-scoped key as the fallback. No fuzzy or company/title matching, per the #647 SRD.
- 2026-11-13: The API classifies track from the title, using the adapter's track when one is given. Listings that are neither internship nor new grad are rejected.
- 2026-11-13: Listings whose only locations are explicitly outside the U.S. are rejected. Location text that can't be parsed is kept as `unknown`.
- 2026-11-13: Before a source's first successful run finishes, its jobs stay `suppressed`. After that, new jobs become `pending` with a frozen track and the channel that cron passes in. A track with no channel stays `suppressed`.
- 2026-11-17: A closed job that reappears becomes active again with no second Discord post, following #647's one-post-per-job rule. The user first picked "repost", then chose to follow #647 because of spam risk from flaky boards.
- 2026-11-17: When sources disagree on track, the track from the first accepted listing stays. A changed track never causes a repost.
- 2026-11-17: Title, description and compensation update from the latest listing. Apply links prefer the employer's own page over an aggregator. Track and first-seen date never change.
- 2026-11-17: No officer view of ingest results. Ingestion returns counts, including rejections by reason, to cron, and #653 decides how to report them.
- 2026-11-17: Build on the `CareerJobSourceSnapshot` shape from the #652 branch instead of a separate draft.
- 2026-11-19: forge-review (standard) fixes: landing-page and generic Workday URLs are no identity; stale snapshots don't reopen closed jobs; U.S. evidence beats foreign words; each listing is validated alone (`invalid_listing`); long descriptions truncate; company keys always pass `companyKeySchema`.
- 2026-11-28: forge-review of the round-2 fixes: restored URL identity for Workable/BambooHR/slug/iCIMS-style postings (posting route anywhere in the path, years and page numbers excluded); " or " splits only between "City, ST" places; hash routes cleaned like paths; `sourceUrl` NUL check; jsonb check now per string (allows escaped text, rejects lone surrogates). Tests tightened; every fix confirmed by a deliberate break.
- 2026-11-28: CodeRabbit round 2 (18 findings) checked against spec/SRD/#647. Fixed: "constructor" lookups, Greenhouse/Workday domain checks, landing-page paths (`/careers/2026`), hash-route links, " or " location splits, NUL in listings, company match by the job's own key, reopen only with an open observation. Cheap same-source guards: closures limited to locked jobs, conditional baseline, stale observation metadata. Pushed back: persisting learned keys (known limit), same-source concurrent duplicates (JobSource claim, #647/#653). Deferred: batching lookups (performance only). Docs: merges are resolved by API reads; cron passes snapshots as is.
- 2026-11-29: Pre-push forge-review: lone surrogates rejected in every text field (they would make a stored `externalId` mismatch on the next run and stall the source); Workday keys need a real tenant (shared `myworkdaysite.com` hosts read it from the path); `*_id` filter params (`department_id`) no longer make a URL identity; `#//` hash routes no longer throw. Tests added for ATS-only cross-source merge (TC-009), job-level stale reopen (TC-037) and concurrent two-source close (TC-038); every fix confirmed by a deliberate break. Not changed: Ashby/Lever `/embed` keys, foreign cities with no country, plural "Interns" titles, and TC-035 with channels (a run that starts after the other's baseline may legitimately queue).
- 2026-12-09: CodeRabbit round 3 (3 findings, all fixed): a hash route no longer hides a posting ID in the real path (`/jobs/1234#/overview` keeps its URL key); description truncation drops a split surrogate half; SRD gains rollout and rollback/repair notes.
- 2026-12-09: CodeRabbit round 4 (8 findings, all valid). Fixed: an unparseable hash route (`#/\[`) rejects the listing as `invalid_apply_url` instead of aborting the run; a hash route's own query (`#/jobs?jobId=42`) counts as a posting ID; a standalone path number needs 6+ digits so ZIP codes (`/locations/94105`) don't merge postings. SRD corrected: `gh_jid` works on any host, track precedence, non-http URLs are `invalid_listing`, the stored identity key never changes, and how to repair a bad first baseline.
- 2026-12-09: forge-review (standard, 3 reviewers) after round 4. Fixed: a standalone posting number must be a whole 6+ digit token (GUID digits no longer merge postings); a backslash in a hash route counts as a slash (it parsed as a host and dropped a segment, which also made the round-4 try/catch unreachable, so it was removed); `gh_jid` read from a hash-route query; `findJob` locks jobs in id order like `closeMissing`; `postedAt`/`fetchedAt` bounded to 2000–2100. Tests: TC-010 with a channel, TC-037 observation reopen, rejected listing closes on full inventory, split foreign/U.S. location entries. Integration suite run on a local Postgres: 69/69 job-board tests pass. Not changed (open): bare `?id=` as a posting ID, BambooHR IDs that look like years, TC-038 overlap not guaranteed.
- 2026-12-11: Path segments are now decoded before posting-ID checks (malformed escapes ignored), and a decoded space separates digit tokens, so `/jobs/Remote%20Only` no longer gives a `url:` key. State codes and names now count as U.S. evidence only in a place slot (after a comma, as the whole text, after a plain place name, or as `Remote (X)` / `Remote - X`), so `REMOTE IN CANADA` is `non_us`. Spelled-out `Georgia` is U.S. unless the place with it is on the foreign list (Tbilisi, Batumi, Kutaisi, Republic of Georgia). The first all-digit `gh_jid` wins across the URL and hash-route query. New TC-039 and TC-040. Known limit: Census names consolidated cities like "Indianapolis city (balance)", so `Indianapolis, IN` resolves to the state, not the city.
- 2026-12-11: CodeRabbit round 4 follow-up (bad first baseline): the baseline now requires evidence that a full inventory worked. A full run that accepted no listing (empty or all rejected) no longer sets `baselineCompletedAt`, so a broken adapter's first run can't make the corrected run queue the whole board. Rolling feeds unchanged. Tradeoff accepted: postings in the first non-empty run of a really empty full board are not announced. Proven by a new integration test that fails without the change.
- 2026-11-19: Spec amended after review: aggregator-first duplicate limit, null-safe detail updates, and four new acceptance criteria (landing-page links, rejected listings close, stale runs don't reopen, malformed listings don't block a source).
- 2026-11-19: A listing rejected this run counts as unseen, so a full inventory closes its job.
- 2026-11-19: Known limit: an aggregator-first job and a later employer listing of the same posting share no ID, so they aren't matched. No change in #649 fixes it: a per-job key table wouldn't help, and in-place key upgrades rarely fire because #652 uses the apply URL as `externalId` when a row has no ID. Mitigations to propose: employer links from adapters (#652) and a company + title posting guard (#654).

## Open questions

- Resolved 2026-11-17: #652 owner replied "LGTM" to the contract (https://github.com/KnightHacks/forge/issues/633#issuecomment-6961617503): split `complete` into `complete` plus `inventory: "full" | "rolling"`, look up or create `JobSource` by provider and boardKey, make `track` optional, and move the zod schema into `@forge/validators`.
- Resolved 2026-11-19: upstream's "recent catch-up" posting of first-run jobs is not ported; the baseline stays fully silent, matching #649's "silent first-run baseline".

## Task list

- [x] Agree the snapshot contract in #633.
- [x] Complete reverse-prompting for `spec.md`.
- [ ] Human review of `srd.md` (drafted from the approved plan, not reverse-prompted).
- [ ] Human review of `test-cases.md` (drafted from the approved plan, not reverse-prompted).
- [ ] Human approves the full artifact bundle (spec approved 2026-11-17).
- [x] Pure functions: normalize, classify, locations (+ `findUsCity`).
- [x] `ingest.ts` + `job-board.server.ts` export.
- [x] Tests: per-source fixtures + DB ingest scenarios.

## Validation / commands

- 2026-11-17 `pnpm format`: pass
- 2026-11-17 `pnpm lint`: pass (0 errors; one max-lines warning in the new integration test)
- 2026-11-17 `pnpm typecheck`: pass (33/33)
- 2026-11-17 `@forge/api` vitest, full suite against local PostgreSQL 16: 151 files, 1248 tests pass, including 13 rule tests and 12 ingest DB tests
- 2026-11-17 `@forge/validators` vitest: 29 files, 380 tests pass

## Links

- PRs: #670 (#651 router, shares `utils/job-board/`)
- Issues: #633, #649, #652 (branch `career/job-poster-to-cron`), #653, #654
- Discord/thread context:

# Career Discord Delivery Status

Current phase: Implementation, awaiting review

## Decision log

- 2026-12-13: Unknown sends use a stable nonce plus a channel-history marker
  check before any resend. History too long to check gives `uncertain`.
- 2026-12-13: Outside production, posts go out with every mention removed.
- 2026-12-13: Pings past 80 per message go in follow-up messages, tracked by
  marker in channel history, with no schema change.
- 2026-12-13: Suppress jobs that closed before posting or are over 48 hours
  old.
- 2026-12-13: The digest syncs the role, then pings it; a failed sync posts
  without the ping.
- 2026-12-13: Company + track + normalized title repeat check over 30 days,
  pending the lead's sign-off.
- 2026-12-13: Embeds like CS Job Poster, with the marker in the footer.
- 2026-12-15: Fixed 3 issues.
  - Leases and receipts now follow real elapsed time within a run.
  - The daily digest waits until 4:02 PM so jobs posted right at 4 PM aren't
    missed.
  - A fresh claim that fails before posting goes back to `pending`, so the
    closed, too-old and duplicate checks run again.

  Added TC-018 to TC-020. All prechecks and the full test suite pass.
  Deferred:
  - If the release in the third fix also fails, the next recovery skips the
    closed, too-old and duplicate checks.
  - The remaining test gaps.
  - The duplicate helpers (`escapeMarkdown`, `retryAt`, `easternParts`).

- 2026-12-19: Fixed CodeRabbit round 2 (recovery trusts only our bot's
  messages; a worker that died before posting gets the suppression checks
  again; officer sign-off on the seeded digest roles is a rollout gate; the
  opt-out race is a known limit). Redesigned the job post and daily brief
  embeds: CS Job Poster layout for posts; up to 9 pings on the post, more in
  messages under it; shorter `ref` codes shared by a job's messages; briefs
  with a heading, track, date, bold count, numbered rows and the Knight Hacks
  logo. Added the `career-delivery:preview` script. Fixed 4 issues from
  review. Merged `main`.

## Open questions

- Lead sign-off on the repeat check.
- Officer confirmation of the digest roles before role pings go live.
- Development channel IDs, so dev posts stay out of the real channels.

## Task list

- [x] Delivery module, cron, config consumers.
- [x] Integration and wiring tests.
- [ ] Review and PR.

## Validation / commands

- 2026-12-13: `pnpm verify:precommit`, forced lint, `pnpm typecheck`: pass.
- 2026-12-13: `pnpm test` against local Postgres: all 29 tasks pass (API 1322,
  including 17 delivery tests; cron 69; Blade 920).
- 2026-12-13: Breaking the history check or the stable nonce fails 2 and 3
  delivery tests respectively.

## Links

- Issues: #654 (part of #633)
- Depends on: #647, #648, #649, #650

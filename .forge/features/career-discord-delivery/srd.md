# Career Discord Delivery SRD

Status: Draft

## Technical purpose

Claim the `pending` jobs ingestion creates (#649) and the daily `JobDigest`
rows, post them to Discord, and record the receipt, with no duplicates.

## Relevant principles

- The API owns the rules (`packages/api/src/utils/job-board/delivery.ts`).
  Cron is a thin caller (`apps/cron/src/crons/career-delivery.ts`).
- Discord calls happen outside transactions. Every write after a claim is
  fenced on the claim token.

## Access policy

No tRPC procedures. Only cron calls `@forge/api/job-board.server`.

## Architecture / data flow

`runJobDeliveryCycle({ now, limit = 25, gateway })` runs every minute:

1. **Claim** one row at a time with `FOR UPDATE SKIP LOCKED`. A row is due
   when it is `pending` and its `deliveryNextAttemptAt` is null or past, or
   when it is `sending` and its lease has expired (recovery). A claim sets
   `sending`, a new token, a 60 s lease and `deliveryAttempts + 1`. Leases,
   renewals, backoff and `deliveredAt` read the cycle's start time plus real
   elapsed time, so a cycle slowed by rate limits never claims with a lease
   that has already expired.
2. **Suppress** a job whose post isn't in the channel yet (a fresh claim, or
   a recovering claim whose history shows no part 0 because the worker died
   before posting), with the reason in `deliveryError`, when the
   job is inactive, more than 48 h past `firstSeenAt`, or an active job with
   the same `companyKey`, track and normalized title was sent in the last
   30 days. If suppression or building the parts throws on a fresh claim,
   nothing was posted, so the row goes back to `pending` with a backoff and
   the next claim runs these checks again. A recovering claim that throws
   keeps its lease and recovers from history.
3. **Build the parts.** Recipients come from `findAlertRecipientsForJob` (#650)
   at send time, and only in production (or when the preview script passes
   `allowDevMentions`). With 9 or fewer recipients, part 0 is the embed with
   the pings in its content and there are no other parts. With 10 or more, part
   0 is the embed alone, with no mentions, and the pings follow in parts 1..n,
   80 per message. Every part has a marker
   `ref <code>`, where the code is the first 12 hex characters of sha256 of
   `job:<id>`, shared by every message for the job; ping messages add the part,
   `ref <code>-<part>` (the marker is in the embed footer or the ping text). A
   marker only matches when no digit or dash follows it, so `-1` never matches
   inside `-10`. Each part also has a nonce:
   the first 16 bytes of sha256 of the key in base64url, 22 characters.
   Parts are sent with `enforce_nonce: true` and
   `allowed_mentions: { parse: [], users }`.
4. **Recover.** On a recovering claim, read the channel history from the
   job's `firstSeenAt`, up to 10 pages of 100 messages. Only messages written
   by the bot's own user (`GET /users/@me`, cached once it succeeds; a failed
   lookup is retried next time) count, so a quote or mirror bot repeating a
   marker can't stand in for a delivery. Parts whose marker is found are not
   sent again; the rest go out with the same nonce. Recipients are read again
   on recovery, so the count can cross 9 between attempts: the post that went
   out decides the layout. If it carries pings, they're done; if not, the
   current recipients get ping messages under it. A brief found in history is
   recorded as sent before its image is read, so a file problem can't block
   it. If the history is longer than that, mark the row `uncertain` and
   send nothing.
5. **Settle.**
   - All parts sent: `sent`, with the part 0 message id and `deliveredAt`.
   - Part 0 refused (4xx): back to `pending` with a backoff of 30 s × 2^n
     (capped at 30 min). The 8th refusal sets `uncertain`.
   - Follow-up refused: `sent`, with the failure in `deliveryError`.
   - Unknown outcome (5xx, timeout, network): stay `sending`, with the lease
     extended by the backoff, so recovery checks history first.
   - More than 8 claims: `uncertain`.

`runJobDigestCycle({ now, gateway })`, also every minute:

- From 4:02 PM `America/New_York`, insert one `JobDigest` per track for that
  day with `onConflictDoNothing`. The two-minute grace lets a job post still
  finishing at 4 PM save its `deliveredAt` before the brief reads the window.
  Without it, that job could miss both days' briefs. The window is the previous day's 4 PM to
  this one, and the channel is frozen from `career_<track>_channel`.
- Claim, recover and settle as for jobs, with marker `digest:<track>:<date>`.
- Select jobs `sent` with the same `deliveryTrack` and channel and
  `deliveredAt` in `(windowStart, windowEnd]`. A recovering brief already in
  the channel is recorded as `sent` without syncing the role again. Otherwise
  (fresh, or the worker died before posting) an empty window is
  `suppressed`.
- In production, run `reconcileDigestRole` (#650), then ping the role it
  checked with `allowed_mentions.roles`. If the sync fails, or any opt-out
  could not be removed from the role, post without the ping. Failed grants
  don't block the ping: they only mean someone misses it.
- List up to 12 jobs, but only as many as fit Discord's 4,096-character
  description after escaping; the rest are counted in "+N more".

## Validation

Channel ids are already checked by the schema (`^[0-9]{17,20}$`).

## Data / migration / compatibility

No schema change. It uses the #647 delivery columns and `JobDigest`.
Follow-up progress isn't stored: recovery reads it from channel history.

Known limits:

- If preferences change between a crash and recovery, the follow-up
  chunking can shift, so a member could be missed or pinged twice.
- Two jobs with the same title claimed at the same moment both pass the
  repeat check.
- If cron is down at 4 PM, the missed brief is sent late when cron comes
  back, until the next 4 PM. Only the most recent missed day is sent; older
  ones aren't made up.
- A member who opts out in the moment between the role sync and the post can
  still be pinged once by that brief.
- Recovery trusts channel history. The bot needs Read Message History in
  both career channels: without it Discord returns no messages, and a lost
  response could be posted twice once the nonce window passes.

## Previewing in Discord

`pnpm --filter @forge/cron career-delivery:preview --channel <id> --ping
<your discord id>[,...] [--role <test role id>] [--overflow] [--bulk] [--briefs-only]` seeds
curated `preview:` jobs in the local database, then runs one delivery cycle
and one digest cycle with a gateway that always posts to `--channel`.
`--overflow` adds 85 placeholder members so a follow-up ping message shows;
`--bulk` adds 8 jobs so a brief shows "+N more"; `--briefs-only` skips the
jobs and resends just the briefs from the preview jobs already posted there. It never changes role
membership: `--role` must be a role the testers already hold.

It refuses to run when `NODE_ENV` is production, when `DATABASE_URL` isn't
local, when the channel is in the Knight Hacks server, or when other jobs are
pending. The bot needs Send Messages, Embed Links, Attach Files (the brief
image) and Read Message History in the channel.

## Rollout

Migration 0064 seeds production IDs for both digest roles. The first digest
with jobs syncs each role to Blade opt-ins, removing it from everyone else.
Before merge, officers must confirm both roles are new, empty and carry no
Discord permissions.

## Discord integration

- `POST /channels/:id/messages` with a nonce and `enforce_nonce`.
- `GET /channels/:id/messages?after=` for recovery, and `GET /users/@me` for
  the bot's own id.
- Through `@forge/utils/discord` `api`, with the existing bot token.
- No mentions outside production (the preview script can enable them).
- Outside production, the cron only claims jobs and briefs whose channel is
  one of the Career channels' development IDs. A Career channel setting
  without one resolves to the production channel, so with no development IDs
  set it sends nothing.

## Configurability review

- Channels: `career_internship_channel`, `career_new_grad_channel` (frozen on
  the job at ingest, and on the digest when scheduled).
- Roles: `career_internship_digest_role`, `career_new_grad_digest_role`.
- `CONFIG_KEY_CONSUMERS` lists the new readers.

## React / frontend constraints

None.

## Testing / verification strategy

- `packages/api/src/tests/integration/job-board-delivery.test.ts` runs against
  a disposable database with a fake channel that keeps what was posted.
- `apps/cron/src/tests/career-delivery.test.ts` covers the wiring.

## Open questions

See `spec.md`.

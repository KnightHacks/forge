# Career Discord Delivery Test Cases

Status: Draft

## Scope

`packages/api/src/utils/job-board/delivery.ts` and the cron that calls it.

## Test placement plan

- `packages/api/src/tests/integration/job-board-delivery.test.ts`
  (disposable PostgreSQL and a fake Discord channel).
- `apps/cron/src/tests/career-delivery.test.ts` (wiring).

## Test cases

| ID     | Setup                                                             | Action                     | Expected                                                                          |
| ------ | ----------------------------------------------------------------- | -------------------------- | --------------------------------------------------------------------------------- |
| TC-001 | A pending job                                                     | Two cycles                 | One post with a 22-character nonce, `enforce_nonce` and the marker; `sent`        |
| TC-002 | A pending job                                                     | Two workers at once        | One post                                                                          |
| TC-003 | 200 members match the job                                         | Deliver                    | The embed alone, then 3 ping messages; each member pinged once, at most 80 each   |
| TC-004 | Development, 3 matching members                                   | Deliver                    | One post, no `<@`, `parse: []`                                                    |
| TC-005 | Job closed, or first seen 49 hours ago                            | Deliver                    | `suppressed` with the reason; nothing posted                                      |
| TC-006 | Same company and title as a job sent today                        | Deliver                    | `suppressed`, naming the earlier job                                              |
| TC-007 | Discord answers 403                                               | Deliver, then 7 more times | `pending` with a 30 s backoff, then `uncertain` after 8 refusals                  |
| TC-008 | Discord answers 503 and nothing was posted                        | Deliver, recover           | Still claimed during backoff; history checked; resent with the same nonce         |
| TC-009 | The post lands but the response is lost                           | Recover                    | Marker found in history; `sent` with no second post                               |
| TC-010 | 170 matches; the first follow-up fails with 502                   | Recover                    | Only the 3 ping messages are sent; the embed isn't reposted; id is part 0's       |
| TC-011 | Unknown outcome and 1,000+ unrelated messages since               | Recover                    | `uncertain`; nothing posted                                                       |
| TC-012 | Another worker takes the claim during a send                      | Finish                     | The first worker's result is not recorded                                         |
| TC-013 | 10 AM Eastern 2026-11-20; 5 PM Eastern 2026-11-01 (DST end)       | Compute the schedule       | Previous day's 4 PM; a 25-hour window on 11-01                                    |
| TC-014 | Jobs sent inside and before the window                            | Two digest cycles          | One brief per track per day; only inside jobs; role pinged; empty track skipped   |
| TC-015 | Role sync fails                                                   | Digest                     | Brief posted with no ping                                                         |
| TC-016 | 15 jobs in the window                                             | Digest                     | 12 listed, "+ 3 more"                                                             |
| TC-017 | One cycle throws                                                  | Run the cron               | The other cycle still runs                                                        |
| TC-018 | Two jobs; each post takes 90 s of real time                       | Deliver                    | The second claim's lease and `deliveredAt` follow real time, past 90 s            |
| TC-019 | Recipient lookup fails once; the job then closes                  | Deliver, retry             | `pending` with no post, then `suppressed` on retry                                |
| TC-020 | A job sent at 3:59:59 PM Eastern                                  | Digest at 4:01, then 4:02  | No brief at 4:01; the 4:02 brief lists the job                                    |
| TC-021 | 12 jobs whose titles escape to double length                      | Build the brief            | Description at most 4,096 characters; listed plus "+N more" equals 12             |
| TC-022 | Role sync could not remove an opted-out member                    | Digest                     | Brief posted with no ping                                                         |
| TC-023 | A closed job claimed, then the worker died before posting         | Recover                    | History read; `suppressed`; nothing posted                                        |
| TC-024 | Another bot repeats a job's part 0 marker after a lost send       | Recover                    | The marker is ignored; the job is posted and records our message id               |
| TC-025 | An empty brief claimed, then the worker died before posting       | Recover                    | `suppressed`; nothing posted; role not synced                                     |
| TC-026 | 9 members match the job; then 10                                  | Deliver                    | 9: one message, pings above the embed. 10: the embed alone, then one ping message |
| TC-027 | 9 inline pings posted, reply lost; a 10th member joins            | Recover                    | Nothing more is posted; the 9 aren't pinged twice                                 |
| TC-028 | 10 members; post sent, ping message fails; one member leaves      | Recover                    | One ping message for the 9 still following                                        |
| TC-029 | `GET /users/@me` fails once                                       | Recover                    | The next recovery looks it up again instead of failing forever                    |
| TC-030 | Brief posted, reply lost; then the image can't be read            | Recover                    | Recorded `sent`; nothing reposted                                                 |
| TC-031 | Brief outside production, with and without the preview flag       | Digest                     | No role ping or role sync without the flag; ping with it                          |
| TC-032 | One job whose title contains `](https://…)`                       | Digest                     | "role" (singular); Markdown escaped, no injected link                             |
| TC-033 | Outside production; one job on an allowed channel, one on another | Deliver                    | Only the allowed one is posted; the other stays `pending`                         |
| TC-034 | Outside production; no development channel IDs set                | Deliver                    | Nothing is claimed or posted                                                      |
| TC-035 | Outside production; one track's channel not allowed               | Digest                     | No brief is scheduled for that track                                              |
| TC-036 | The job closes while its post is being built                      | Deliver                    | `suppressed`; nothing posted                                                      |
| TC-037 | The post is found early in a history longer than recovery reads   | Recover                    | Recorded `sent`, not `uncertain`                                                  |
| TC-038 | Brief posted, reply lost; then the guild lookup fails             | Recover                    | Recorded `sent`; nothing reposted                                                 |
| TC-039 | Apply URL long enough to break the 4096 limit                     | Deliver                    | Posted without the "Apply here" text; the title still links                       |

## Manual

| ID      | Setup                                                                  | Action                                                                                            | Expected                                                                                                                                                                                                                 |
| ------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MAN-001 | Local DB, a test server channel, your Discord id, a test role you hold | `career-delivery:preview --channel <id> --ping <your id> --role <test role id> --overflow --bulk` | Posts match the CS Job Poster layout; only you are pinged (your user mention on Preview Co posts); one follow-up ping message; long and escaped titles render; both briefs link back to the posts and ping the test role |

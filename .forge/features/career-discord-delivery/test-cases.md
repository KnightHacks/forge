# Career Discord Delivery Test Cases

Status: Draft

## Scope

`packages/api/src/utils/job-board/delivery.ts` and the cron that calls it.

## Test placement plan

- `packages/api/src/tests/integration/job-board-delivery.test.ts`
  (disposable PostgreSQL and a fake Discord channel).
- `apps/cron/src/tests/career-delivery.test.ts` (wiring).

## Test cases

| ID     | Setup                                                       | Action                     | Expected                                                                        |
| ------ | ----------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------- |
| TC-001 | A pending job                                               | Two cycles                 | One post with a 22-character nonce, `enforce_nonce` and the marker; `sent`      |
| TC-002 | A pending job                                               | Two workers at once        | One post                                                                        |
| TC-003 | 200 members match the job                                   | Deliver                    | Post plus 2 follow-ups; each member pinged once, at most 80 per message         |
| TC-004 | Development, 3 matching members                             | Deliver                    | One post, no `<@`, `parse: []`                                                  |
| TC-005 | Job closed, or first seen 49 hours ago                      | Deliver                    | `suppressed` with the reason; nothing posted                                    |
| TC-006 | Same company and title as a job sent today                  | Deliver                    | `suppressed`, naming the earlier job                                            |
| TC-007 | Discord answers 403                                         | Deliver, then 7 more times | `pending` with a 30 s backoff, then `uncertain` after 8 refusals                |
| TC-008 | Discord answers 503 and nothing was posted                  | Deliver, recover           | Still claimed during backoff; history checked; resent with the same nonce       |
| TC-009 | The post lands but the response is lost                     | Recover                    | Marker found in history; `sent` with no second post                             |
| TC-010 | 170 matches; the first follow-up fails with 502             | Recover                    | Only parts 1 and 2 are sent; message id is part 0's                             |
| TC-011 | Unknown outcome and 1,000+ unrelated messages since         | Recover                    | `uncertain`; nothing posted                                                     |
| TC-012 | Another worker takes the claim during a send                | Finish                     | The first worker's result is not recorded                                       |
| TC-013 | 10 AM Eastern 2026-11-20; 5 PM Eastern 2026-11-01 (DST end) | Compute the schedule       | Previous day's 4 PM; a 25-hour window on 11-01                                  |
| TC-014 | Jobs sent inside and before the window                      | Two digest cycles          | One brief per track per day; only inside jobs; role pinged; empty track skipped |
| TC-015 | Role sync fails                                             | Digest                     | Brief posted with no ping                                                       |
| TC-016 | 15 jobs in the window                                       | Digest                     | 12 listed, "+ 3 more"                                                           |
| TC-017 | One cycle throws                                            | Run the cron               | The other cycle still runs                                                      |
| TC-018 | Two jobs; each post takes 90 s of real time                 | Deliver                    | The second claim's lease and `deliveredAt` follow real time, past 90 s          |
| TC-019 | Recipient lookup fails once; the job then closes            | Deliver, retry             | `pending` with no post, then `suppressed` on retry                              |
| TC-020 | A job sent at 3:59:59 PM Eastern                            | Digest at 4:01, then 4:02  | No brief at 4:01; the 4:02 brief lists the job                                  |
| TC-021 | 12 jobs whose titles escape to double length                | Build the brief            | Description at most 4,096 characters; listed plus "+N more" equals 12           |
| TC-022 | Role sync could not remove an opted-out member              | Digest                     | Brief posted with no ping                                                       |

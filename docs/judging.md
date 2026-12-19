# Run judging

Open **Project command center** at `/admin/judging` with `IS_OFFICER`. Check the Hackathon name before you import, send links or reset anything. Judges use `/judge/projects`. Checked-in Hackers use **Judging** in the annual site’s dashboard.

## Set up the event

| Tab          | What to do                                                                                                                                                                      | What to check                                                                                                                                           |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 · Projects | [Import the Devpost CSV](../openspec/specs/judging-projects/spec.md). Review rejected projects, team contacts and prize entries.                                                | A project can appear on several rows. Compare project counts by submission URL.                                                                         |
| 2 · Rubric   | [Group related prizes](../openspec/specs/judging-challenges/spec.md). Choose Scheduled, Unscheduled or Remote for each group and standalone challenge. Add at least one rating. | Check the [audience for each written question](../openspec/specs/judging-evaluation/spec.md) before saving the schedule.                                |
| 3 · Rooms    | Assign a building, room and challenge. Generate a [room QR](../openspec/specs/judging/spec.md) for visiting judges.                                                             | Scan the QR as a guest. A signed-in Member Judge keeps the room selector. Generating the first QR changes how repeat imports work.                      |
| 4 · Schedule | Set the window, setup, judging, teardown and travel times. [Preview the schedule](../openspec/specs/judging-scheduling/spec.md), review reduced breaks and save.                | Include at least one scheduled presentation to generate a schedule. Check room coverage separately. A room can receive bookings before a judge arrives. |
| 5 · Launch   | Open judging. Set the claim URL to the event’s `/dashboard/judging`, send claim links and publish the schedule when ready.                                                      | Check failed deliveries and verify [what a Hacker sees](../openspec/specs/judging-hackers/spec.md) with a claimed project.                              |

The launch checklist marks some steps green when you **can** act. “Begin generating” can turn green before you run the scheduler. A saved rubric with only written questions can satisfy the checklist and still block opening.

## What did that switch change?

| Action                       | Who sees the change?                                                                                                                                       |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Save schedule                | Judges get room assignments and appointment timing. Officers lose access to setup edits.                                                                   |
| Open judging                 | Judges can submit and edit. Closing pauses those writes. Reopen to resume.                                                                                 |
| Display all results          | Member Judges can see challenge averages before submitting. Guest Judges still have to submit.                                                             |
| Send the first claim email   | Checked-in Hackers can open Judging from the dashboard. Each team still needs to claim its project for normal access.                                      |
| **Open schedule**            | Hackers with claims see their own visits and eligible written feedback. Publishing requires a saved schedule.                                              |
| **Emergency project search** | Checked-in Hackers can look up one project at a time. Team details and feedback disappear. Turning off **Open schedule** also clears this switch in Blade. |

A sponsor with two rooms for the same challenge can clear **Show in room only** to browse both lists. The QR still fixes the judge’s assignment. A judge who needs to move between rooms can use a Forge account with a judging grant.

## During judging

Ask judges to open the evaluation **when the team arrives**. A blank timed draft can record attendance at teardown. Opening the form for a team that has yet to arrive can mark a missed visit as attended.

| Someone reports…                                | Where to look                                                                                                                                                                                                                                                                           |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| “I can’t find the team I just saw.”             | Check the [room, challenge and previously judged filters](../openspec/specs/judging/spec.md). Use **Submissions** to finish an evaluation.                                                                                                                                              |
| “We presented, but the site says we missed it.” | Check **Schedule** with the judge. If the team presented and the judge missed the timer, have them open the past appointment in that room and submit the evaluation while judging is open. A late draft alone [leaves the warning in place](../openspec/specs/judging-hackers/spec.md). |
| “We added a late project.”                      | Find its unassigned presentations in **Schedule**. [Assign an opening](../openspec/specs/judging-scheduling/spec.md) for each scheduled challenge.                                                                                                                                      |
| “The sponsor moved rooms.”                      | Check the live roster and reservations. [Send a room announcement](../openspec/specs/judging-operations/spec.md) and check Discord delivery separately.                                                                                                                                 |
| “Why did the score change?”                     | Open **Evaluations** and compare revisions. [Deliberation](../openspec/specs/judging-evaluation/spec.md) never changes the score.                                                                                                                                                       |

**Before a reset**, check [what each reset deletes](../openspec/specs/judging-operations/spec.md). Closing judging preserves submissions and freezes private deliberation lists. Unpublish the Hacker schedule before dropping it. Dropping the schedule alone leaves the publication setting in place.

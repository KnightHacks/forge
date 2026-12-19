# Judging Scheduling Specification

## Purpose

Turn [challenge entries](../judging-challenges/spec.md) into visits. See [challenge groupings](../../../docs/decisions/judging-challenges.md) and [DEC-JUDGING-SCHEDULING](../../../docs/decisions/judging-scheduling.md).

| Mode        | What a judge needs to start with a saved schedule | What appears on the [published itinerary](../judging-hackers/spec.md) |
| ----------- | ------------------------------------------------- | --------------------------------------------------------------------- |
| Scheduled   | Current or past appointment in the assigned room  | Time and room                                                         |
| Unscheduled | No booking                                        | Walk-up locations, or “Ask an organizer for the room”                 |
| Remote      | No booking                                        | No visit or status                                                    |

The starting slot is ten minutes. Setup takes two, judging six and teardown two. Default minimum breaks are ten minutes within a building and twenty between buildings. Without a saved schedule, judging is untimed.

An active booking blocks a judge in that room from starting an unrelated untimed evaluation. [Existing submissions](../judging-evaluation/spec.md) remain editable while judging is open.

## Requirements

### Requirement: JUDGE-SCHED-001 Decide when teams present

Blade SHALL schedule one presentation per project for each scheduled group or standalone challenge it enters. General starts scheduled. MLH Challenges starts unscheduled. Officers can change either mode.

#### Scenario: JUDGE-SCHED-001-S1 One team enters two MLH prizes and General

- GIVEN the Hackathon uses the starter groups and both MLH prizes belong to MLH Challenges
- WHEN the team opens its published itinerary
- THEN it sees one General appointment and one MLH walk-up entry

### Requirement: JUDGE-SCHED-002 Minimize sponsor waits

Blade SHALL compare feasible schedules in the order below. Each step breaks ties from the previous step.

1. Earliest finish for the last opt-in challenge.
2. Least idle time between visits in opt-in rooms.
3. Earliest finish overall.
4. Fewest building changes.
5. Most total break time.

Groups that include every project follow General timing, even when a sponsor runs them.

#### Scenario: JUDGE-SCHED-002-S1 Two schedules finish at the same time

- GIVEN both schedules meet the teams’ travel requirements and finish at 4 pm
- WHEN one lets the last opt-in judge finish at 2 pm and the other at 3 pm
- THEN Blade prefers the 2 pm finish

#### Scenario: JUDGE-SCHED-002-S2 A sponsor reviews every project

- GIVEN both schedules meet travel requirements and tie on opt-in finish and gaps
- WHEN one finishes all judging earlier but keeps an all-project sponsor longer
- THEN Blade prefers the earlier overall finish

### Requirement: JUDGE-SCHED-003 Leave time between presentations

Blade SHALL preserve the configured minimum break between a team’s presentations. It may reduce the longer cross-building break to that minimum only after proving the full travel allowance cannot fit.

#### Scenario: JUDGE-SCHED-003-S1 The search runs out of time

- GIVEN the organizer allows ten minutes within a building and twenty between buildings
- WHEN the search times out without proving the twenty-minute break impossible
- THEN Blade keeps the twenty-minute requirement

### Requirement: JUDGE-SCHED-004 Protect a saved schedule

Officers SHALL be able to compare previews before saving. Saving locks judging setup. An officer can drop the schedule until the first result tied to an appointment, including an incomplete automatic submission.

#### Scenario: JUDGE-SCHED-004-S1 An MLH judge starts early

- GIVEN the only submitted evaluation belongs to an unscheduled MLH group
- WHEN an officer drops the saved schedule
- THEN Blade removes the schedule and preserves the MLH evaluation

### Requirement: JUDGE-SCHED-005 Fit the whole event before saving

Blade SHALL place each scheduled visit in a matching room with a building. Each slot covers setup, judging and teardown. A room and a team can each take only one visit at a time. Officers can continue a search and save a complete, current preview before the window starts after acknowledging any reduced travel breaks.

#### Scenario: JUDGE-SCHED-005-S1 A second room opens

- GIVEN an officer adds another eligible room after generating a preview
- WHEN they try to save the old preview
- THEN Blade requires a fresh preview with the current rooms

#### Scenario: JUDGE-SCHED-005-S2 A judge has yet to arrive

- GIVEN a scheduled room has a building and no judge present
- WHEN the officer generates a schedule
- THEN Blade can book that room and report the staffing gap

### Requirement: JUDGE-SCHED-006 Repair one visit during the event

Officers SHALL be able to assign an unbooked presentation or move a future or missed booking without a result tied to that booking. Blade offers future slots in staffed rooms for that challenge, checks travel breaks again and requires confirmation of reductions. Losing a judge leaves bookings in place.

#### Scenario: JUDGE-SCHED-006-S1 The team arrived late

- GIVEN a missed appointment has no evaluation and another room has an opening
- WHEN an officer moves the team
- THEN only that visit changes on the saved schedule

#### Scenario: JUDGE-SCHED-006-S2 A judge still owes answers

- GIVEN a timed submission is incomplete
- WHEN the officer inspects the appointment
- THEN the booking stays in place and the judge can finish the submission

### Requirement: JUDGE-SCHED-007 Keep untimed reviews out of the queue

Blade SHALL let authorized judges score walk-up and remote entries without a countdown while judging is open and no current booking occupies their room. Neither mode consumes a slot or produces a missed appointment.

#### Scenario: JUDGE-SCHED-007-S1 A remote sponsor reviews a demo

- GIVEN a team enters only a remote prize and General
- WHEN the sponsor completes the remote review
- THEN the team still sees only General on its itinerary

### Requirement: JUDGE-SCHED-008 Give the officer a way to reach the team

When an officer opens reassignment options, Blade SHALL show team contacts, including linked Discord details when available, and request an audit entry for the contact lookup. It offers full travel breaks first and shows reduced choices only if no full-break option fits.

#### Scenario: JUDGE-SCHED-008-S1 An organizer calls a late team

- GIVEN a claimant has a linked Discord account and another teammate has only a Devpost email
- WHEN the organizer checks possible openings
- THEN the organizer can use the available contacts before committing to a move

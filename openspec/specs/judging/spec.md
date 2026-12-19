# Judging Specification

## Purpose

A Member Judge can cover several rooms. A Guest Judge can start with a single QR. See [DEC-JUDGING-ACCESS](../../../docs/decisions/judging-access.md).

[Run judging](../../../docs/judging.md) follows the Command Center from Devpost import to reset. For a single rule, start with the person affected.

| Person    | Question                                          | Capability                                               |
| --------- | ------------------------------------------------- | -------------------------------------------------------- |
| Officer   | What changes on a second import?                  | [Projects](../judging-projects/spec.md)                  |
| Officer   | Who enters General? Which prizes share a judge?   | [Challenges](../judging-challenges/spec.md)              |
| Organizer | Who needs an appointment? Can I move one?         | [Scheduling](../judging-scheduling/spec.md)              |
| Sponsor   | What can I see through a QR?                      | Access rules below                                       |
| Judge     | Can I finish later? Who sees my scores and notes? | [Evaluation](../judging-evaluation/spec.md)              |
| Hacker    | How do I claim a project? Did my visit count?     | [Hacker access and feedback](../judging-hackers/spec.md) |
| Officer   | Who got the announcement? What survives a reset?  | [Operations](../judging-operations/spec.md)              |

## Requirements

### Requirement: JUDGE-ACCESS-004 Enter through a Forge account or a room QR

Blade SHALL let a signed-in User with `IS_JUDGE` or `IS_OFFICER` open Judging directly as a Member Judge. Anyone else with a valid room QR can enter as a Guest Judge without signing in or out.

#### Scenario: JUDGE-ACCESS-004-S2 A Member Judge covers two rooms

- GIVEN a signed-in judge with no room selected
- WHEN they open Judging without a QR
- THEN they can browse projects, select a room, switch rooms or leave the room and keep browsing

#### Scenario: JUDGE-ACCESS-004-S1 A Member Judge scans a sponsor QR

- GIVEN a Member Judge who is already signed in
- WHEN they scan a sponsor’s QR
- THEN Blade selects the room and its challenge
- AND the judge keeps the room selector and can change the challenge filter

#### Scenario: JUDGE-ACCESS-004-S3 A trusted volunteer fills in

- GIVEN a signed-in Member with a volunteer role and no judging permissions
- WHEN they scan the room QR
- THEN they enter as a Guest Judge for that room
- AND their account gains no judging permissions

### Requirement: JUDGE-ACCESS-002 Introduce a Guest Judge

Blade SHALL ask each Guest Judge for a name organizers can recognize. The guest cannot dismiss the prompt or see projects until they submit a valid name. Guest sessions expire eight hours after activation.

#### Scenario: JUDGE-ACCESS-002-S1 A sponsor arrives without a Forge account

- GIVEN a sponsor who scans a room QR without signing in
- WHEN they enter their full name and choose **Enter judging room**
- THEN they see the room’s projects without a room selector

#### Scenario: JUDGE-ACCESS-002-S2 A guest returns after a session expires

- GIVEN eight hours have passed since the guest scanned the QR
- WHEN they scan the still-active QR again
- THEN Blade asks for their name again

### Requirement: JUDGE-ACCESS-003 Keep a Guest Judge in one room

Blade SHALL limit guests to their room’s challenge at the active Hackathon, or the nearest upcoming Hackathon if none is running. Guests can narrow the project list within that challenge. They cannot switch rooms or Hackathons in the workspace.

#### Scenario: JUDGE-ACCESS-003-S1 A sponsor clears the filters

- GIVEN two of three active projects entered an unscheduled sponsor challenge
- WHEN the guest clears the project filters
- THEN only those two projects appear

#### Scenario: JUDGE-ACCESS-003-S2 A group called Grand Prize includes every project

- GIVEN organizers included every project in Grand Prize
- WHEN a guest opens the list with **Show in room only** off and **See previously judged** on
- THEN they see every active project regardless of the group’s name

### Requirement: JUDGE-ACCESS-001 End guest access

Blade SHALL let an officer end one guest session or end access for everyone who used a room link. Rotating the link also gives the officer a replacement QR.

#### Scenario: JUDGE-ACCESS-001-S1 An officer revokes a shared link

- GIVEN a guest with the project list open
- WHEN an officer revokes the room link
- THEN the guest stops receiving live updates and cannot reload the list with that session

#### Scenario: JUDGE-ACCESS-001-S2 One guest leaves a shared device

- GIVEN two guests entered through the same QR
- WHEN an officer ends the session on the shared device
- THEN the other guest can keep judging and the QR still works

### Requirement: JUDGE-ACCESS-005 Reassign a room

When an officer changes the challenge for a room with an active QR, Blade SHALL require confirmation of the current room name and end access through the old QR.

#### Scenario: JUDGE-ACCESS-005-S1 A room switches sponsors

- GIVEN an editable room with no reservations and an active QR for sponsor A
- WHEN an officer confirms the switch to sponsor B
- THEN sponsor A’s guests lose access and the old QR stops working
- AND the officer must generate a new QR for sponsor B

### Requirement: JUDGE-ACCESS-006 Put the next team first

For a selected challenge, Blade SHALL list projects by earliest appointment first, place untimed entries last and hide projects this judge has already evaluated. A scheduled room starts with its own bookings. **See previously judged** brings back prior work.

#### Scenario: JUDGE-ACCESS-006-S1 Two sponsors share a room

- GIVEN one judge submitted a partial evaluation and the other has yet to start
- WHEN both return to the default project list
- THEN the project disappears only for the first judge
- AND that judge can finish it from **Submissions**

### Requirement: JUDGE-ACCESS-007 Filter bookings without switching rooms

For a saved schedule and a scheduled challenge, **Show in room only** SHALL narrow the list to the current room’s bookings. Turning it off keeps the guest’s challenge and room assignment. Only Member Judges can switch rooms.

#### Scenario: JUDGE-ACCESS-007-S1 One sponsor runs two rooms

- GIVEN two rooms share a scheduled challenge
- WHEN a Guest Judge turns off **Show in room only**
- THEN the judge can browse both rooms’ projects in the same challenge
- AND a future booking in the other room stays unavailable for scoring

### Requirement: JUDGE-ACCESS-008 Read past events

Member Judges SHALL be able to browse completed Hackathons. Only officers can select another upcoming event outside the default event. Blade keeps the judge workspace read-only outside the current or nearest upcoming event.

#### Scenario: JUDGE-ACCESS-008-S1 A returning judge looks up last year’s demo

- GIVEN another Hackathon is active
- WHEN the judge selects last year’s Hackathon
- THEN they can browse projects without submission or deliberation controls

### Requirement: JUDGE-ACCESS-009 Show team names and judging progress

The judge directory SHALL show names without participant email addresses or universities. A challenge badge turns green when any judge completes an evaluation there. The previously judged filter tracks the current judge separately.

#### Scenario: JUDGE-ACCESS-009-S1 A panel divides the work

- GIVEN a colleague completed a project’s first evaluation
- WHEN a second judge opens the same challenge
- THEN the project still appears in their queue with a green challenge badge
- AND they can see the team names without access to the team’s contact list

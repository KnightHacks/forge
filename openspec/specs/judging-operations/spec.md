# Judging Operations Specification

## Purpose

Use the [Command Center guide](../../../docs/judging.md) to launch judging. During the event, use **Room timeline** to spot gaps, **Full room agendas** to follow one panel and **Project itinerary** to follow a team.

### What a reset removes

**These actions delete event data.** Confirm the selected Hackathon by name in the reset dialog.

| Action                           | Removes or changes                                                                                                                       | What to check                                                                                       |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Drop evaluations                 | Drafts, submissions, answers and revisions. Clears the first scheduled result flag.                                                      | The schedule and launch settings remain.                                                            |
| Reset schedule                   | Reservations and generation jobs                                                                                                         | Blocked after a scheduled result. Untimed evaluations remain.                                       |
| Drop all room configuration      | Rooms, access links, sessions, presence and announcements                                                                                | Drop the schedule first. Existing Discord threads remain.                                           |
| Reset projects                   | Active and deleted projects, contacts, claims, deliberation entries and imported challenges                                              | Clear evaluations, drafts, schedule jobs, schedule and rooms first. Custom groups remain.           |
| Reset challenge and rubric setup | Rubric and custom groups. Restores starter groups and resets imported prizes to standalone scheduled mode.                               | Clear rooms, schedule, evaluations and drafts first. Projects remain.                               |
| Reset launch settings            | Claims, links and claim URL. Returns to Draft, hides challenge results before submission and turns off publication and emergency search. | Existing evaluations and bookings remain.                                                           |
| Reset all judging                | All judging data for this Hackathon, including judges, deliberation, announcements and configuration                                     | Blade restores starter groups. The Hackathon, shared buildings and existing Discord threads remain. |

## Requirements

### Requirement: JUDGE-OPS-001 Track who is in the room

Blade SHALL count a room as staffed for scheduling repairs when a judge has active presence within the last 15 minutes and any guest session is valid. Removing a Member Judge ends room presence. Revoking a guest ends that session.

#### Scenario: JUDGE-OPS-001-S1 A judge steps away

- GIVEN the last judge stops sending updates for more than 15 minutes
- WHEN an officer checks for openings to move a team
- THEN the room keeps existing appointments but cannot take a reassignment until staffed

### Requirement: JUDGE-OPS-002 Retire a room

Archiving an editable room SHALL revoke its QR and end active presence. Deleting a room requires its name and no remaining reservations. Deletion removes Blade access and the room announcement. The Discord thread remains.

#### Scenario: JUDGE-OPS-002-S1 An organizer closes a room before scheduling

- GIVEN two visitors entered by QR
- WHEN the organizer archives the room
- THEN the visitors lose access and the room drops out of scheduling

### Requirement: JUDGE-OPS-003 Reach the right judges

To [keep presentations free of radio interruptions](../../../docs/decisions/judging-evaluation.md), Blade SHALL show one current event announcement and one for the judge’s current room. Only messages marked to include guests appear in guest workspaces. Urgent messages open a dialog. Other messages appear as banners. Dismissal is local. Officers can replace or clear a message for its audience.

#### Scenario: JUDGE-OPS-003-S1 A room changes its instructions

- GIVEN a global banner and a room notice are active
- WHEN an officer posts an urgent replacement in that room for members only
- THEN Member Judges there see the dialog and the global banner
- AND guests stop seeing the old room notice and cannot see the replacement

### Requirement: JUDGE-OPS-004 Report Discord delivery separately

Officers SHALL be able to connect a Knight Hacks text channel, provision room threads and send a room QR. Global announcements go to the channel and room notices go to the room thread. Changing channels clears active thread mappings. Failed delivery leaves Blade access and announcements intact.

#### Scenario: JUDGE-OPS-004-S1 The bot loses permission

- GIVEN an active room QR already exists
- WHEN the officer tries to send it and Discord rejects delivery
- THEN Blade reports the failure and the same QR still works

### Requirement: JUDGE-OPS-005 Inspect an appointment or a correction

Officers SHALL see which judges have drafts, partial submissions or complete results in the appointment view. Only complete evaluations supply answers and scores there. Officers can compare saved revisions in **Evaluations** when a judge [returns to finish a form](../../../docs/decisions/judging-evaluation.md).

#### Scenario: JUDGE-OPS-005-S1 A judge corrects a rating

- GIVEN a project’s rating changed after the team left
- WHEN an officer compares the two submissions in revision history
- THEN the officer can trace the edit while the current average counts the latest evaluation once

### Requirement: JUDGE-OPS-006 Reset only the selected data

Blade SHALL apply each reset in the table to the selected Hackathon. Closing judging preserves data. Resetting launch removes Hacker access even if the officer keeps the schedule.

#### Scenario: JUDGE-OPS-006-S1 An officer needs to stop new edits

- GIVEN the team wants to keep claims and feedback available
- WHEN the officer closes judging and leaves the schedule published
- THEN judges cannot change evaluations and claimants retain their itineraries

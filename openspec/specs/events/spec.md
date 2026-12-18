# Events Specification

## Purpose

Every Event belongs to the [Club](../club-events/spec.md) or to [one Hackathon](../hackathon-events/spec.md). The following rules cover tags, points and QR check-in for both programs.

## Requirements

### Requirement: EVENT-003 Keep attendance and points within the event’s program

Blade SHALL check Club eligibility against the Member and Hackathon eligibility against the Hacker’s record for that Hackathon. Each check-in SHALL affect attendance and points only in the event’s program.

#### Scenario: EVENT-003-S1 One User participates in both programs

- GIVEN a Member also checked in as a Hacker
- WHEN they attend a Club workshop worth five points
- THEN Blade records the Member’s visit and adds five Club points
- AND their Hackathon attendance and points stay unchanged

### Requirement: EVENT-001 Set points from the event tag

Blade SHALL use the selected tag’s default points unless the editor sets a value for this event.

#### Scenario: EVENT-001-S1 A workshop offers extra points

- GIVEN the Workshop tag defaults to five points
- WHEN an editor sets one workshop to ten points
- THEN that workshop offers ten points and the tag still defaults to five

### Requirement: EVENT-002 Record return visits without awarding more points

Blade SHALL reject duplicate check-ins by default. Staff can enable [repeat visits](../../../docs/decisions/event-repeats.md) at a QR scanner. Each accepted return visit SHALL record a separate attendance entry worth zero points.

#### Scenario: EVENT-002-S1 A workshop attendee scans twice

- GIVEN a workshop attendee has checked in and the scanner uses its default settings
- WHEN staff scan the same QR code again
- THEN Blade rejects the duplicate and leaves the visit count and points unchanged

#### Scenario: EVENT-002-S2 A Member comes back for seconds

- GIVEN ten Members checked in once each at GBM and GBM Food
- WHEN Team Members enable repeats at the GBM Food scanner and three Members return for seconds
- THEN GBM Food shows thirteen visits and GBM still shows ten
- AND the three extra visits award no points

### Requirement: EVENT-004 Compare turnout by event

Blade SHALL show officers each event’s name, date, start time, tag and [attendance count](../../../docs/decisions/event-turnout.md). The count includes accepted repeat visits and excludes removed or voided visits.

#### Scenario: EVENT-004-S1 Compare two workshops

- GIVEN two workshops have the same tag and different start times
- WHEN an officer lists events with that tag
- THEN each workshop has its own time and visit count

### Requirement: EVENT-005 Publish changes from Blade

Blade SHALL use its [event record](../../../docs/decisions/event-calendar.md) to create, update and repair listings on each enabled calendar. A change made directly on a calendar SHALL leave the Blade record unchanged.

#### Scenario: EVENT-005-S1 A workshop moves rooms

- GIVEN Discord and Google Calendar both list a workshop in Room 101
- WHEN an officer changes the room to 204 in Blade and both calendars finish updating
- THEN each calendar lists the workshop once in Room 204

#### Scenario: EVENT-005-S2 An officer corrects a calendar discrepancy

- GIVEN a Discord listing was edited directly and now differs from Blade
- WHEN an officer repairs that listing from Blade
- THEN Discord shows the details stored in Blade

### Requirement: EVENT-006 Let authorized staff record attendance

Blade SHALL require check-in permission to record a visit. Staff can [scan the attendee’s QR code](../../../docs/decisions/event-check-in.md) or look them up manually. Both paths SHALL enforce the event’s eligibility rules.

#### Scenario: EVENT-006-S1 An attendee cannot show their code

- GIVEN an eligible attendee with a dead phone
- WHEN authorized staff find the attendee and confirm their first check-in manually
- THEN Blade records the visit and awards the event’s points

#### Scenario: EVENT-006-S2 An attendee opens a form from a posted QR code

- GIVEN an attendee has yet to check in
- WHEN they open a form from its QR code
- THEN their event attendance and points stay unchanged

### Requirement: EVENT-007 Reverse the original award

Blade SHALL allow an authorized officer to [correct an ordinary event visit](../../../docs/decisions/event-corrections.md) after the event ends. The correction SHALL remove the visit from turnout and reverse its recorded points once. If the original award is unknown, Blade SHALL stop the correction.

#### Scenario: EVENT-007-S1 The event value changed after check-in

- GIVEN a workshop awarded five points at check-in and an editor later changed its value to ten
- WHEN an officer corrects a mistaken visit after the workshop
- THEN Blade subtracts five points and removes one visit from the count

### Requirement: EVENT-008 Keep the core feedback questions consistent

Blade SHALL use the [event feedback rubric](../../../docs/decisions/event-feedback.md) when creating a feedback form. It covers overall experience, fun, learning, how attendees heard about the event, what worked and what to improve.

#### Scenario: EVENT-008-S1 A workshop needs a question about equipment

- GIVEN an event feedback form includes the core rubric
- WHEN an editor adds a question about equipment
- THEN the form retains the core questions alongside the new question

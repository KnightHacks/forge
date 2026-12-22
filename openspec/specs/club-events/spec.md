# Club Events Specification

## Purpose

A Club event uses the [Event rules](../events/spec.md) and records attendance against a Member. Officers choose the audience and calendar destination separately.

## Requirements

### Requirement: EVENT-VIS-001 Show Members which Club events they can attend

Blade SHALL show [dues events](../../../docs/decisions/event-visibility.md) with a lock for Members without active dues. For selected-role events, Blade SHALL show the listing only to Members who hold at least one selected role. The public Club site SHALL exclude internal and selected-role events and label dues events.

#### Scenario: EVENT-VIS-001-S1 A Member plans their week

- GIVEN a Member without active dues or an officer role
- WHEN they browse a published dues workshop and an officers-only meeting in Blade
- THEN they see the workshop location and dues lock
- AND the meeting is absent from their calendar

### Requirement: EVENT-VIS-002 Choose calendar destinations independently of the Blade audience

Blade SHALL publish internal events to the internal Google Calendar and use the selected Discord voice or stage channel. For a selected-role event with Internal off, the editor SHALL warn that the public Discord listing can reach people outside the selected roles.

#### Scenario: EVENT-VIS-002-S1 Officers meet in person

- GIVEN an internal meeting with a room in Blade and an officer-only voice channel
- WHEN Blade publishes the meeting
- THEN Discord lists the channel as the location
- AND eligible Members can still see the room in Blade

#### Scenario: EVENT-VIS-002-S2 Kickstart participants use the main calendar

- GIVEN an officer selects the Kickstart role and leaves Internal event off
- WHEN the officer publishes after seeing the Discord visibility warning
- THEN the event appears on the main Google Calendar and the server-wide Discord calendar
- AND only Members with the Kickstart role see it in their Blade event list
- AND the public Club site omits it

### Requirement: CLUB-EVENT-001 Preserve the Member’s attendance history

Blade SHALL show Members their [Club visits](../../../docs/decisions/club-event-history.md) and the points recorded at check-in, even after their dues expire or they lose a role.

#### Scenario: CLUB-EVENT-001-S1 A Member looks back after Kickstart

- GIVEN a Member earned five points at a Kickstart workshop
- WHEN they open their history after losing the Kickstart role
- THEN they still see the workshop and the five points they earned

### Requirement: CLUB-EVENT-002 Reward one response per Member and event

For a qualifying Club event, Blade SHALL award [five Club points](../../../docs/decisions/event-feedback.md) for the first valid feedback submission from a checked-in Member. The form closes seven days after the event ends.

#### Scenario: CLUB-EVENT-002-S1 A Member checked in twice

- GIVEN a Member recorded two visits to one event
- WHEN the Member completes feedback and retries the submission
- THEN Blade retains one response and awards five points in total

### Requirement: CLUB-EVENT-003 Check the audience before offering feedback

Blade SHALL exclude a Club event from [feedback](../../../docs/decisions/club-event-feedback.md) if any selected audience role excludes feedback. The Internal event switch alone SHALL leave feedback eligibility and attendance points unchanged.

#### Scenario: CLUB-EVENT-003-S1 A team meeting carries attendance points

- GIVEN an internal Dev Team meeting requires a role that excludes feedback and uses an Operations tag worth five points
- WHEN an eligible Team Member checks in for the first time
- THEN the Team Member earns five attendance points and receives no feedback opportunity

### Requirement: CLUB-EVENT-004 Wait for both calendars before listing a new event

Blade SHALL list a new Club event for its audience only once Discord and Google Calendar have both accepted the current revision. Editors can repair an incomplete publication without recreating a successful listing.

#### Scenario: CLUB-EVENT-004-S1 Google Calendar fails after Discord succeeds

- GIVEN Discord created a workshop listing and Google Calendar rejected the request
- WHEN a Member checks Blade before the editor repairs Google Calendar
- THEN the workshop is absent from the Member’s calendar
- AND a successful repair uses the existing Discord listing

#### Scenario: CLUB-EVENT-004-S2 Discord may already have created the event

- GIVEN an upcoming event has an unknown Discord creation outcome and no linked Discord event
- WHEN an editor selects **Review Discord candidates** and finds the matching listing
- THEN the editor can link that listing without creating a duplicate

### Requirement: CLUB-EVENT-005 Limit access while a calendar edit is pending

After first publication, Blade SHALL keep a Club event visible only to people eligible under both the last synchronized audience and the requested audience until both calendars accept the change.

#### Scenario: CLUB-EVENT-005-S1 A private workshop opens to all Members

- GIVEN a published Kickstart workshop changes to Public and only Discord accepts the edit
- WHEN Members browse Blade
- THEN Kickstart participants can still see the workshop
- AND other Members gain access once Google Calendar accepts the edit

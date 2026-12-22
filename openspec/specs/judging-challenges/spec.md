# Judging Challenges Specification

## Purpose

A **challenge** is an award category. Teams can enter several prizes on Devpost. Some categories include every project automatically. A **group** combines challenges into one judging assignment. See [DEC-JUDGING-CHALLENGES](../../../docs/decisions/judging-challenges.md).

| What the officer configures | How a project qualifies      | What the team does by default         |
| --------------------------- | ---------------------------- | ------------------------------------- |
| Standalone prize            | Select it on Devpost         | Present for that prize                |
| MLH Challenges              | Enter any prize in the group | Walk up once for all matching entries |
| General                     | Submit a project             | Present once even with no opt-ins     |

Officers can change the [mode](../judging-scheduling/spec.md) independently of who qualifies.

## Requirements

### Requirement: JUDGE-GROUP-001 Choose who enters a group

Blade SHALL start each Hackathon with General, Knight Hacks’ own track for every project, and MLH Challenges for matching prize entries. Officers can rename or remove either group and choose whether any group includes every project.

#### Scenario: JUDGE-GROUP-001-S1 A sponsor reviews the whole field

- GIVEN a sponsor group configured to include every project
- WHEN a team enters no sponsor prizes
- THEN the sponsor judge still sees that team’s project in the [guest workspace](../judging/spec.md)

#### Scenario: JUDGE-GROUP-001-S2 Organizers run only opt-in judging

- GIVEN no group includes every project
- WHEN the officers prepare a schedule
- THEN Blade does not require them to add General

#### Scenario: JUDGE-GROUP-001-S3 A team enters no sponsor prizes

- GIVEN Knight Hacks judges Best Overall and Best AI through General
- WHEN a team submits its project without selecting a prize
- THEN the team gets one General presentation covering both awards

### Requirement: JUDGE-GROUP-002 Collapse related prizes

When an officer groups imported prizes, Blade SHALL preserve each project’s individual entries and use one evaluation per judge for the group. The group determines the [judging mode](../judging-scheduling/spec.md) for all its prizes.

#### Scenario: JUDGE-GROUP-002-S1 A team enters two MLH prizes

- GIVEN a project entered Best Use of Arm and Best Use of ElevenLabs in the MLH group
- WHEN an MLH judge opens the evaluation
- THEN the judge sees both entries and completes one evaluation for the project

### Requirement: JUDGE-GROUP-003 Keep organizer choices on import

Blade SHALL place newly imported prize names containing “MLH” in the designated group regardless of capitalization. Changing the default affects only new prizes. Without a default, new MLH prizes stand alone.

#### Scenario: JUDGE-GROUP-003-S1 An officer moves one prize out of MLH

- GIVEN the officer separated one prize and renamed the default group
- WHEN the next Devpost import includes that prize and a new MLH prize
- THEN the separated prize stays independent and the new prize joins the renamed group

### Requirement: JUDGE-GROUP-004 Show the prizes behind a group

Blade SHALL show the group on project cards and the project’s individual entries in details and evaluation. Selecting a child prize filters entries and keeps scoring on the parent. Groups that include every project stay out of the prize filter.

#### Scenario: JUDGE-GROUP-004-S1 A sponsor wants to compare one prize

- GIVEN a project entered two MLH prizes and an unrelated sponsor prize
- WHEN an MLH guest narrows the list to one matching prize and opens the form
- THEN the judge sees both MLH entries and no unrelated sponsor entry

### Requirement: JUDGE-GROUP-005 Change which prizes share a visit

Officers SHALL be able to collapse a standalone challenge into one group or separate it again before schedule save and the first draft or evaluation. An active room assigned to that challenge must move or close first. Groups cannot nest.

#### Scenario: JUDGE-GROUP-005-S1 A prize gets its own panel

- GIVEN an officer separates a prize from MLH before scheduling
- WHEN the officer sets that prize to Scheduled
- THEN only projects entered in that prize need the extra appointment

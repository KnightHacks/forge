# Judging Projects Specification

## Purpose

Use the Devpost submission URL to identify a project within one Hackathon. The imported roster determines [who receives a claim link](../judging-hackers/spec.md) to [connect the project to Forge](../../../docs/decisions/judging-claims.md). Each **Opt-In Prize** supplies a [challenge entry](../judging-challenges/spec.md).

Keep the Devpost headers intact. Blade requires `Project Title`, `Submission Url`, `Project Status`, `Project Created At`, `Project Submitted At`, `Submitter First Name`, `Submitter Last Name`, `Submitter Email` and `Additional Team Member Count`. Each additional contact occupies the next three columns in first name, last name and email order.

## Requirements

### Requirement: JUDGE-IMPORT-001 Read one project across several CSV rows

Blade SHALL accept a Devpost CSV up to 25 MiB, skip drafts, accept teams of one to four and combine submitted rows by normalized submission URL. Conflicting project details or an invalid URL reject that project. A file with no valid submitted project leaves the inventory untouched.

#### Scenario: JUDGE-IMPORT-001-S1 Two prizes share a submission

- GIVEN two submitted rows with the same URL and different prizes
- WHEN an officer imports the file
- THEN Blade lists one project with both prize entries

#### Scenario: JUDGE-IMPORT-001-S2 Two teams share a title

- GIVEN two projects named Knight Light with different submission URLs
- WHEN the officer imports both
- THEN each team keeps its own roster and entries

### Requirement: JUDGE-IMPORT-002 Add late entries without replacing live projects

An ordinary import SHALL replace the inventory until the first room QR, project claim, saved schedule or evaluation makes imports add-only. In add-only mode Blade skips known URLs and leaves existing reservations alone.

#### Scenario: JUDGE-IMPORT-002-S1 A late team joins after scheduling

- GIVEN a new export contains an existing team with a corrected title and a new team
- WHEN the officer imports it after saving the schedule
- THEN the existing title and booking stay unchanged
- AND the new team needs a separate booking for each scheduled challenge

### Requirement: JUDGE-IMPORT-003 Replace inventory after distributing QRs

Blade SHALL require the Hackathon name to replace locked inventory and revoke active room links and guest sessions on replacement. A claim, saved schedule or submitted evaluation blocks replacement. Active rooms must retain their challenges.

#### Scenario: JUDGE-IMPORT-003-S1 A sponsor already has the QR

- GIVEN the first QR is out and no team has claimed, received a booking or been judged
- WHEN an officer confirms replacement with a compatible export
- THEN the officer must distribute a new QR

### Requirement: JUDGE-IMPORT-004 Correct a team before scheduling

Before schedule save, officers SHALL be able to edit project details, remove unclaimed projects from judging and restore them. Claim links or claims protect the existing roster. Officers select imported prizes and Blade derives groups.

#### Scenario: JUDGE-IMPORT-004-S1 A missing teammate asks for help

- GIVEN the roster already has claim links
- WHEN an officer edits the title
- THEN the contacts stay intact and a claimant can invite a missing teammate if space remains

### Requirement: JUDGE-IMPORT-005 Discard a practice import

Before the inventory locks, an officer SHALL be able to drop all projects after archiving active rooms and confirming the Hackathon name. This removes deleted projects and imported prizes too. Judging groups remain.

#### Scenario: JUDGE-IMPORT-005-S1 An officer loaded a sample export

- GIVEN no QR, claim, schedule or evaluation exists and all rooms are archived
- WHEN the officer drops the projects
- THEN the custom sponsor group is ready for the real export

# Hacker Applications Specification

## Purpose

A Hacker uses [one account across yearly sites](../../../docs/decisions/hacker-portal.md) and applies once per Hackathon. Blade preserves the [application snapshot](../../../docs/decisions/hacker-identity.md). [Leadership decides admissions](../../../docs/decisions/hacker-admissions.md).

## Requirements

### Requirement: HACK-APP-001 Submit one application per Hackathon

Blade SHALL accept a valid first submission during the application window and before the Hackathon starts. The application starts pending.

#### Scenario: HACK-APP-001-S1 A Hacker returns next year

- GIVEN a Hacker applied last year and this year’s applications are open
- WHEN they submit this year’s application
- THEN this year’s application starts pending and last year’s result stays intact

### Requirement: HACK-APP-002 Understand the applicant pool

Blade SHALL let Organizers filter applications by school, gender and first-time status and see status counts for the filtered pool. Changing filters leaves admission decisions unchanged.

#### Scenario: HACK-APP-002-S1 A partner asks about first-time Hackers

- GIVEN some applications have no recorded first-time answer
- WHEN an Organizer checks how many applicants reported their first Hackathon
- THEN the count includes only affirmative answers
- AND missing answers remain distinct from returning Hackers

### Requirement: HACK-APP-003 Confirm a place after acceptance

The portal SHALL allow an accepted Hacker to confirm through the confirmation deadline, before the Hackathon starts and while capacity remains. Confirmed and checked-in Hackers count toward the limit.

#### Scenario: HACK-APP-003-S1 Two accepted Hackers request the last place

- GIVEN one place remains and both Hackers meet the confirmation requirements
- WHEN they confirm at the same time
- THEN one gets the place and the other learns that capacity is full

### Requirement: HACK-APP-004 Require confirmation at the check-in desk

The Hackathon check-in desk SHALL require [confirmation](../../../docs/decisions/hacker-confirmation.md) before admitting a Hacker for the first time. Acceptance alone does not unlock the admission pass.

#### Scenario: HACK-APP-004-S1 A Hacker arrives with an acceptance email

- GIVEN the Hacker received an offer but never confirmed
- WHEN a volunteer looks up the application at check-in
- THEN Blade reports the accepted status and leaves the Hacker unchecked in

#### Scenario: HACK-APP-004-S2 An officer makes an exception at the door

- GIVEN an accepted Hacker travelled to the event without confirming and has no check-in group, pending join request or blacklist flag
- WHEN an officer explicitly confirms check-in through the bulk roster action
- THEN Blade marks the Hacker checked in without sending a status email

### Requirement: HACK-APP-005 Keep the blacklist separate from status

Blade SHALL keep the [blacklist](../../../docs/decisions/hacker-blacklist.md) flag and reason private to officers. Setting it requires a reason and changes neither status nor mail. Roster actions skip flagged Applicants except for capacity rejection. The flag alone does not cancel an offer or prevent self-service confirmation or regular check-in.

#### Scenario: HACK-APP-005-S1 Flag an Applicant after acceptance

- GIVEN an officer flags an accepted Applicant and leaves the offer in place
- WHEN the Applicant meets the confirmation requirements and confirms
- THEN the portal records confirmation without exposing the flag

### Requirement: HACK-APP-006 Recheck a roster batch

Blade SHALL show eligible and skipped Applicants before an Organizer confirms a [bulk status change](../../../docs/decisions/hacker-roster.md) and recheck eligibility when applying it.

#### Scenario: HACK-APP-006-S1 A flag arrives during preview

- GIVEN an Organizer previews offers and an officer then flags one Applicant
- WHEN the Organizer confirms the batch
- THEN Blade skips that Applicant and sends them no offer

### Requirement: HACK-APP-007 Let existing Applicants correct their answers

The portal SHALL allow edits before the Hackathon starts for pending, waitlisted, accepted, confirmed and checked-in Applicants. Closing new applications leaves that edit window intact. Blade SHALL reject profile changes based on a stale revision. An Officer editing VIP alone SHALL change only that application.

#### Scenario: HACK-APP-007-S1 A waitlisted Hacker corrects a response

- GIVEN applications closed yesterday and the Hackathon starts next week
- WHEN a waitlisted Hacker corrects an editable answer
- THEN the portal saves the correction without changing the waitlist status

#### Scenario: HACK-APP-007-S2 Another editor saved a change

- GIVEN an Officer opened the current profile from a historical application
- WHEN someone else saves a newer revision before the Officer submits a profile correction
- THEN Blade rejects the stale correction and offers the current values for review
- AND the historical application keeps its original fields

### Requirement: HACK-APP-008 Withdraw before the Hackathon starts

Pending, waitlisted, accepted and confirmed Applicants SHALL be able to withdraw before the Hackathon starts. The portal revokes the pass and keeps the withdrawn application on record.

#### Scenario: HACK-APP-008-S1 Travel plans change

- GIVEN a confirmed Hacker can no longer attend
- WHEN they withdraw before the Hackathon starts
- THEN their pass stops working and they cannot submit a second application for that Hackathon

### Requirement: HACK-APP-009 Keep the active résumé current

Until the Hackathon ends, Blade SHALL let a pending, waitlisted, accepted, confirmed or checked-in Hacker replace or remove their résumé. After the start, only the résumé follows that change on this application.

#### Scenario: HACK-APP-009-S1 A Hacker replaces a résumé during the event

- GIVEN the Hacker has checked in and their current school differs from the application
- WHEN the Hacker uploads a replacement
- THEN new sponsor downloads for this event use the replacement and the application still shows its original school

#### Scenario: HACK-APP-009-S2 A Hacker removes a résumé

- GIVEN a confirmed Hacker has a résumé on the active application
- WHEN the Hacker removes it before the event ends
- THEN a new sponsor download for this event excludes that résumé

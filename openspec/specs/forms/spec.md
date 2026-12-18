# Forms Specification

## Purpose

Club teams collect responses in Blade, control [who can see them](../../../docs/decisions/form-access.md) and configure [follow-up actions](../../../docs/decisions/form-automation.md).

## Requirements

### Requirement: FORMS-001 Check eligibility on the form itself

Blade SHALL enforce any dues requirement and require at least one selected respondent role when the form lists roles. A direct link or QR code SHALL preserve these checks.

#### Scenario: FORMS-001-S1 Someone forwards an Organizer link

- GIVEN a form accepts only Organizers
- WHEN a Member with only the Design Team role follows its link
- THEN Blade withholds the questions and rejects submissions

### Requirement: FORMS-002 Restrict review by section

Blade SHALL allow Officers to manage all sections. Other Team Members SHALL need a viewer or editor role for the section and permission to read responses before they can review submissions. The response list and CSV export SHALL put the newest submissions first.

#### Scenario: FORMS-002-S1 A form editor lacks response access

- GIVEN a Team Member can edit a form but lacks permission to read responses
- WHEN they request the submissions
- THEN Blade withholds the answers

### Requirement: FORMS-003 Configure registered actions

Blade SHALL offer only registered tRPC form callbacks. Each callback declares its required permission and which inputs can come from an answer, the respondent’s account or a fixed value. Blade SHALL queue active callbacks when it saves a new general form response.

#### Scenario: FORMS-003-S1 A team receives an application

- GIVEN an editor configured a recruiting notification for Outreach
- WHEN Blade processes the notification after submission
- THEN it targets the Outreach Director role in the recruiting channel

#### Scenario: FORMS-003-S2 A Member signs up for Project Launch

- GIVEN a form has an active Discord role assignment callback
- WHEN Blade processes a signup
- THEN it uses the respondent’s linked Discord account and the fixed role approved for the callback

### Requirement: FORMS-004 Keep publication separate from discovery

Blade SHALL let teams [distribute forms directly](../../../docs/decisions/form-distribution.md) without listing open forms on the Member dashboard. A respondent link SHALL keep a draft unavailable.

#### Scenario: FORMS-004-S1 A team prepares a recruiting announcement

- GIVEN a team publishes an application before announcing it
- WHEN an eligible Member who has never submitted it visits **Previous forms**
- THEN the application is absent from their history
- AND the Member can open it through its link during the response window

### Requirement: FORMS-005 Return to a submission

Blade SHALL link each general form submission to the signed-in User and list the Member’s own retained responses in **Previous forms**. It SHALL permit edits only while the Member remains eligible, the form is open and its response mode is **One, editable**.

#### Scenario: FORMS-005-S1 A Director follows up on a team application

- GIVEN a Member submitted a team application
- WHEN a Director with response access reviews the application
- THEN Blade identifies the Member who submitted it

#### Scenario: FORMS-005-S2 The deadline passes

- GIVEN a Member submitted an editable application
- WHEN the Member chooses **Review response** after the deadline
- THEN Blade shows their answers and prevents further edits

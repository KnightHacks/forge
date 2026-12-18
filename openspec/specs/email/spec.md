# Email Specification

## Purpose

Authorized senders [choose recipients in Blade](../../../docs/decisions/email-audiences.md) using Club and Hackathon records. Blade hands the campaign to Listmonk for delivery.

## Requirements

### Requirement: EMAIL-001 Resolve audiences from Blade records

Blade SHALL support targeting a linked role or a selected Hackathon and set of application statuses. The preview SHALL count each eligible email address once across selected audiences.

#### Scenario: EMAIL-001-S1 A Kickstart participant also belongs to another program

- GIVEN a sender selects two program roles
- WHEN a Member matches both roles with the same eligible address
- THEN the preview counts that address once

#### Scenario: EMAIL-001-S2 An Organizer reminds accepted Hackers to confirm

- GIVEN a Hacker has confirmed this year and held an accepted application last year
- WHEN the Organizer targets only accepted applications for this year
- THEN the Hacker’s previous application does not qualify them for the reminder

#### Scenario: EMAIL-001-S3 A recipient unsubscribes

- GIVEN an address matches the selected audience
- WHEN Listmonk reports the address as unsubscribed or blocklisted before delivery
- THEN Blade excludes that address from the campaign

### Requirement: EMAIL-003 Recover individual failed deliveries

For [manual recovery](../../../docs/decisions/global-overrides.md), Blade SHALL let an authorized sender review a failed campaign and select recipients with confirmed temporary delivery failures for a retry. Before retrying, Blade SHALL verify that the delivery evidence is current and each selected recipient remains eligible.

#### Scenario: EMAIL-003-S1 Only one recipient needs another attempt

- GIVEN one address temporarily rejected a campaign and another permanently rejected it
- WHEN the sender selects the temporary failure and confirms the retry
- THEN Blade creates a new send for that address alone

#### Scenario: EMAIL-003-S2 Delivery evidence changes during review

- GIVEN a sender reviewed a failure and selected a recipient
- WHEN the delivery evidence changes before the sender confirms
- THEN Blade requires a fresh review and sends no retry

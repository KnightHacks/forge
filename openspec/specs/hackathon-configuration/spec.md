# Hackathon Configuration Specification

## Purpose

Officers [configure each Hackathon](../../../docs/decisions/hackathon-configuration.md) for its annual site and roster.

## Requirements

### Requirement: HACK-CONFIG-001 Keep links and applications intact

Blade SHALL preserve the original route name when an officer edits the display name and refuse to delete a Hackathon with applications.

#### Scenario: HACK-CONFIG-001-S1 Correct a published name

- GIVEN an officer shared a link before discovering a typo
- WHEN the officer fixes the display name
- THEN the original link still opens the same Hackathon

### Requirement: HACK-CONFIG-002 Set the application calendar

Officers SHALL be able to set opening, application deadline, confirmation deadline, start and end in order, with an optional confirmation limit. The Hackathon must end after it starts.

#### Scenario: HACK-CONFIG-002-S1 Extend an application window

- GIVEN the confirmation deadline is September 20
- WHEN an officer moves the application deadline to September 21 without adjusting confirmation
- THEN Blade rejects the conflicting dates

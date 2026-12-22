# Admin logs Specification

## Purpose

Officers use [Blade’s action history](../../../docs/decisions/admin-logs.md) to investigate administrative access across the Club and Hackathon. Routine Member submissions have their own timestamps. Current coverage is partial. The [coverage list](../../../packages/api/src/utils/audit/coverage.ts) identifies exclusions, including viewing a list of form responses.

## Requirements

### Requirement: LOGS-001 Restrict the action history to Officers

Blade SHALL require Officer access for the Admin logs and their underlying queries.

#### Scenario: LOGS-001-S1 A Director has access to the affected form

- GIVEN a Director can review form responses and lacks Officer access
- WHEN the Director requests the audit history for that form
- THEN Blade denies access to the history

### Requirement: LOGS-002 Identify the actor and affected resources

For each audited operation, Blade SHALL record the actor, action, time, affected resources and outcome. Blade SHALL limit metadata to fields registered for that action.

#### Scenario: LOGS-002-S1 An Officer investigates an export

- GIVEN a Team Member exported responses to a recruiting form
- WHEN an Officer inspects the export entry
- THEN the Officer can identify the Team Member, form, time, outcome and response count
- AND the entry omits the submitted answers

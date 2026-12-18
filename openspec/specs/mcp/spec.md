# Blade MCP Specification

## Purpose

Team Members use the Model Context Protocol (MCP) to [act through their Forge accounts](../../../docs/decisions/mcp-access.md). Officers can also [investigate operational questions](../../../docs/decisions/mcp-investigations.md).

**In progress** · [Sprint 04, issue #634](https://github.com/KnightHacks/forge/issues/634) tracks implementation. These requirements include planned behavior.

## Requirements

### Requirement: MCP-001 Apply current Blade permissions to each call

Blade SHALL resolve the connected User and current permissions on each call. The catalog SHALL expose only registered actions the User can access. Calls SHALL use the underlying procedure’s validation and record access checks.

#### Scenario: MCP-001-S1 A Director hands off a role

- GIVEN a Director used an agent to create an event
- WHEN the Director loses event editing access and asks the same agent to create another event
- THEN Blade denies the request and creates no event

#### Scenario: MCP-001-S2 A Team Member can edit some issues

- GIVEN a Team Member can edit Design issues and has read-only access to a Workshop issue
- WHEN their agent calls the issue editor on the Workshop issue
- THEN Blade denies the edit even though the editor appears in the catalog

### Requirement: MCP-002 Reserve database queries for Officers

Blade SHALL require Officer access for database inspection and queries. The [Officer investigation scope](../../../docs/decisions/mcp-investigations.md) includes authentication and session records. Database queries SHALL be read-only. Changes SHALL go through authorized Blade actions.

#### Scenario: MCP-002-S1 A Director can create events

- GIVEN a Director has event editing access and lacks Officer access
- WHEN their agent requests a database query
- THEN Blade denies the query

#### Scenario: MCP-002-S2 An Officer investigates attendance

- GIVEN an Officer asks for a breakdown of check-ins
- WHEN the agent requests a change through the database query tool
- THEN Blade rejects the change and preserves the attendance records

#### Scenario: MCP-002-S3 An Officer investigates a sign-in failure

- GIVEN an Officer investigates a session through a connected client
- WHEN Blade records the investigation
- THEN the activity entry identifies the Officer, client and outcome
- AND it contains neither credentials nor returned rows

### Requirement: MCP-003 Make agent activity traceable

Blade SHALL record the actor, client, requested operation, target, time and outcome for successful, failed and denied calls. Activity records SHALL omit returned database rows and credentials. Users SHALL be able to inspect their own activity and revoke a connection. Officers SHALL be able to review activity across accounts.

#### Scenario: MCP-003-S1 A User disconnects a client

- GIVEN a User has two authorized clients
- WHEN they revoke one connection
- THEN the revoked client loses access and the other connection remains authorized

# Issues Specification

## Purpose

Teams coordinate Club work in Blade. Officers can see and manage issues across teams.

## Requirements

### Requirement: ISSUES-001 Limit sharing to the selected issue

Blade SHALL let the owning team [share an issue](../../../docs/decisions/issue-ownership.md) with other teams for reading. Editing requires edit access through the owning team or Officer access.

#### Scenario: ISSUES-001-S1 Workshops needs artwork

- GIVEN Design shares a workshop artwork issue with Workshops
- WHEN a Team Member with issue access only through Workshops opens the board
- THEN they can read the artwork issue
- AND they cannot edit it or see unrelated private Design issues

#### Scenario: ISSUES-001-S2 A Team Member changes a parent issue

- GIVEN Design owns an artwork issue
- WHEN an editor selects a Workshop issue as its parent
- THEN Blade rejects the change and keeps the existing parent

### Requirement: ISSUES-002 Keep the announcement current

When an edit changes a published issue summary, Blade SHALL update the [Discord announcement](../../../docs/decisions/issue-discord.md) in place and keep its discussion thread.

#### Scenario: ISSUES-002-S1 A due date changes

- GIVEN a team has discussed an issue in its Discord thread
- WHEN an editor changes the deadline in Blade and the update reaches Discord
- THEN the original announcement shows the new deadline and the replies remain in place

### Requirement: ISSUES-003 Apply template deadlines to the draft

Blade SHALL calculate each template deadline from the local calendar day the Team Member applies the template.

#### Scenario: ISSUES-003-S1 A Team Member prepares a workshop

- GIVEN a template sets the artwork deadline seven days after application
- WHEN a Team Member applies it on September 1 for a September 30 workshop
- THEN the draft shows September 8 as the artwork deadline

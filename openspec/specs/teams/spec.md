# Teams Specification

## Purpose

Blade uses roles to identify [Team Members](../../../docs/decisions/team-membership.md), select audiences and grant permissions. Each use has its own rules.

## Requirements

### Requirement: TEAMS-001 Keep the roster stable through role renames

Blade SHALL let Officers classify roles for the Club roster and preserve each classification by role ID.

#### Scenario: TEAMS-001-S1 A team changes its name

- GIVEN an Officer has mapped a role to a team
- WHEN the role is renamed
- THEN the same role still places its holders on that team’s roster

### Requirement: TEAMS-002 Allow program audiences without admin permissions

Blade SHALL allow a cosmetic role to satisfy a role restriction without granting administrative permissions.

#### Scenario: TEAMS-002-S1 A Member joins Kickstart

- GIVEN a Member has only a cosmetic Kickstart role with no roster classification
- WHEN Blade checks the audience for a Kickstart event
- THEN the Member meets the role requirement
- AND the Member gains no admin permissions or place on the Club roster

### Requirement: TEAMS-003 Separate assignment from configuration

Blade SHALL check **Assign Roles** when someone grants or revokes an existing role and **Configure Roles** when someone edits its permissions. Officers have both. Only an existing Officer may grant or revoke Officer access.

#### Scenario: TEAMS-003-S1 A Director onboards a Team Member

- GIVEN an Officer has [delegated role assignments](../../../docs/decisions/team-delegation.md) to a Director who lacks **Configure Roles**
- WHEN the Director grants the Workshop Team role
- THEN the new Team Member receives its existing permissions
- AND Blade rejects any attempt by that Director to edit the role’s permissions

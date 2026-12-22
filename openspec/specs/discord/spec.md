# Discord Specification

## Purpose

Blade connects a Forge account to the [Discord account](../../../docs/decisions/discord-identity.md) its owner uses in the Knight Hacks community.

## Requirements

### Requirement: DISCORD-001 Identify the signed-in account

Blade SHALL take the Discord user ID from OAuth and retain the Forge User ID as the account’s internal identifier.

#### Scenario: DISCORD-001-S1 A User changes their Discord name

- GIVEN a User signed in before changing their Discord username
- WHEN they sign in again with the same Discord account
- THEN Blade recognizes the same Forge User and Discord ID

### Requirement: DISCORD-002 Attempt server membership after sign-in

After creating a session, Blade SHALL attempt to join the User to the configured server when the Discord access token includes the required scope. A failed join SHALL leave the session intact.

#### Scenario: DISCORD-002-S1 Discord cannot complete the join

- GIVEN Blade has created a session
- WHEN Discord rejects the server join request
- THEN the User remains signed in

### Requirement: DISCORD-003 Resolve configured destinations at runtime

When both IDs are configured, the reader SHALL select the production ID for a production process and the [development ID](../../../docs/decisions/discord-development.md) otherwise.

**Known gap.** When a development ID is missing, the reader currently returns the production value. This affects server, channel and role settings. Check the destination before testing. Career delivery skips Career channels without a development ID ([CAREER-007](../career/spec.md)).

#### Scenario: DISCORD-003-S1 A channel has no development ID

- GIVEN a channel setting has only a production ID
- WHEN a development process reads that setting
- THEN the current reader returns the production channel ID

#### Scenario: DISCORD-003-S2 An Officer configures both log channels

- GIVEN the audit log has separate production and development channel IDs
- WHEN Blade resolves the log channel in development
- THEN Blade uses the development channel

### Requirement: DISCORD-004 Apply linked role changes from Blade

For each [grant or revocation](../../../docs/decisions/discord-roles.md), Blade SHALL update Discord before changing the local assignment. If the local write fails, Blade SHALL attempt to reverse the Discord change and report the failure.

#### Scenario: DISCORD-004-S1 Discord rejects a grant

- GIVEN a Team Member requests a linked role for a User
- WHEN Discord rejects that assignment
- THEN Blade reports the failed grant and leaves the User’s local access unchanged

### Requirement: DISCORD-005 Reconcile direct Discord edits

Cron SHALL reconcile linked role assignments daily against the roles returned by Discord. Blade SHALL allow an authorized operator to run **Sync now** for one role.

#### Scenario: DISCORD-005-S1 A role changes directly in Discord

- GIVEN a User holds a linked role in Blade
- WHEN a sync finds the User in Discord without that role
- THEN Blade removes the corresponding assignment

#### Scenario: DISCORD-005-S2 Discord cannot find the User in the server

- GIVEN a User holds a linked role in Blade
- WHEN Discord reports that the server member was not found during the daily sync
- THEN Cron skips the User and leaves the assignment unchanged

### Requirement: DISCORD-006 Summarize community participation

Blade SHALL show [community activity](../../../docs/decisions/discord-archive.md) over time in Club Analytics. Authorized reviewers SHALL see a Member’s activity by day and top channels without message text.

#### Scenario: DISCORD-006-S1 A Team Member reviews an application

- GIVEN a reviewer with access to the applicant’s Member record
- WHEN the reviewer opens the Discord activity summary
- THEN Blade shows the Member’s activity by local calendar day and excludes deleted messages and automated posts

### Requirement: DISCORD-007 Clear deleted message content

When Discord reports a deletion, Forge SHALL clear the archived message content and retain a record of the deletion.

#### Scenario: DISCORD-007-S1 A Member deletes a message

- GIVEN the archive contains a message from the Member
- WHEN Forge processes its deletion
- THEN the archive retains the message ID and deletion time with no message text

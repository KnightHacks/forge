# Cron Specification

## Purpose

[Cron runs scheduled work](../../../docs/decisions/cron-schedule.md) for the community and the people who maintain Forge.

## Requirements

### Requirement: CRON-001 Run recurring operations independently

Cron SHALL schedule Discord role reconciliation, alumni role updates and the filtered development database refresh independently of Blade visits and TK commands.

#### Scenario: CRON-001-S1 No one has opened Blade

- GIVEN Cron is running and no one is using Blade or TK
- WHEN the role reconciliation job comes due
- THEN Cron starts the scheduled sync

### Requirement: CRON-002 Deliver daily Discord posts

Cron SHALL send the daily animal posts and LeetCode challenge through their configured Discord webhooks. The GOAT post SHALL select at random from eligible Members with a visible Guild profile and a profile picture.

#### Scenario: CRON-002-S1 A Member has hidden their profile

- GIVEN one eligible Member has a visible Guild profile and a picture
- AND another Member has a picture but has hidden their profile
- WHEN Cron selects the daily GOAT
- THEN only the Member with the visible profile can appear

#### Scenario: CRON-002-S2 A challenge is available

- GIVEN LeetCode returns the daily challenge
- WHEN the scheduled challenge runs
- THEN Cron posts the challenge through the LeetCode webhook without waiting for a command

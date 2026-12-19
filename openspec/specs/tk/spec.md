# TK Specification

## Purpose

Knight Hacks keeps [TK in Discord](../../../docs/decisions/tk-discord.md) so people can request a response directly in the server. Cron handles scheduled posts.

## Requirements

### Requirement: TK-001 Respond to commands independently of scheduled posts

TK SHALL register its available slash commands when it connects to a server and respond to a recognized command without changing the schedule in Cron.

#### Scenario: TK-001-S1 A Member requests a duck

- GIVEN the daily duck has already appeared and the image service is available
- WHEN a Member runs `/duck`
- THEN TK replies with a duck image
- AND the next daily post stays on schedule

### Requirement: TK-002 Keep the bot available after a command fails

TK SHALL continue handling commands if one command fails.

#### Scenario: TK-002-S1 A command fails during a conversation

- GIVEN a command fails while TK is connected
- WHEN someone runs another registered command
- THEN TK handles the new request without a restart

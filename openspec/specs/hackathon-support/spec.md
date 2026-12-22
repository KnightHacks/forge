# Hackathon Support Specification

## Purpose

Help Hackers [navigate the venue](../../../docs/decisions/hackathon-map.md) and [reach Organizers](../../../docs/decisions/hackathon-reporting.md) from the annual site.

## Requirements

### Requirement: HACK-SUPPORT-001 Find a room before check-in

The portal SHALL open the map to confirmed and checked-in Hackers on the Hackathon’s start date in the venue time zone. Hackers can move from campus to a mapped building and floor and see which rooms are available.

#### Scenario: HACK-SUPPORT-001-S1 A visitor arrives before opening ceremonies

- GIVEN a confirmed Hacker arrives on the morning the Hackathon begins
- WHEN they select a building and floor on the map
- THEN they can locate the room before checking in

### Requirement: HACK-SUPPORT-002 Route reports to the event’s Organizers

Blade SHALL send the description, event and reporter’s Discord identity to the configured private channel. Only the optional configured role can receive a ping. Without a channel, Blade directs the Hacker to an Organizer in person.

#### Scenario: HACK-SUPPORT-002-S1 The Organizer role is unset

- GIVEN an officer configured a channel without a role
- WHEN a Hacker submits a report containing a mention
- THEN the channel receives the report without a ping

### Requirement: HACK-SUPPORT-003 Confirm delivery

The portal SHALL show success only after Discord accepts the report. A failed delivery preserves the draft and offers a retry or in-person help.

#### Scenario: HACK-SUPPORT-003-S1 Discord is unavailable

- GIVEN a Hacker has described where they need help
- WHEN delivery fails
- THEN they can retry without retyping the description

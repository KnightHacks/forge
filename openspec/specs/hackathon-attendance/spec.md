# Hackathon Attendance Specification

## Purpose

The [primary check-in](../hacker-applications/spec.md) admits a Hacker to the Hackathon. Later scans record visits to [Hackathon events](../hackathon-events/spec.md).

## Requirements

### Requirement: HACK-ATTEND-001 Assign a class on arrival

Blade SHALL assign a [regular class](../../../docs/decisions/hackathon-classes.md) at primary check-in. Solo Hackers enter a smallest class. A check-in group that chose to stay together follows its first arrival’s class. Otherwise Blade prefers the class with the fewest people from that group, then the fewest Hackers.

#### Scenario: HACK-ATTEND-001-S1 Friends arrive separately

- GIVEN a check-in group chose to stay together and its first Hacker joined Blue
- WHEN the next friend arrives after another class becomes smaller
- THEN the friend still joins Blue

### Requirement: HACK-ATTEND-002 Deliver Discord roles after recording arrival

Discord sign-in attempts to join the Knight Hacks server. Blade SHALL record primary check-in before attempting [role delivery](../../../docs/decisions/hackathon-discord.md) of the general Hacker role, assigned class role and applicable VIP role. Organizers at check-in can retry delivery without repeating admission.

#### Scenario: HACK-ATTEND-002-S1 Discord is unavailable

- GIVEN a confirmed Hacker arrives and the required roles are configured
- WHEN Discord fails to grant the class role
- THEN the Hacker remains checked in and Organizers can retry the grant

#### Scenario: HACK-ATTEND-002-S2 A confirmed Hacker joins the server

- GIVEN a Hacker has confirmed but has yet to arrive
- WHEN they join the Knight Hacks Discord server
- THEN they receive no Hackathon roles from joining or confirming

### Requirement: HACK-ATTEND-005 Lock the check-in group at first arrival

Confirmed Hackers SHALL be able to choose a [check-in group](../../../docs/decisions/hackathon-groups.md) before arrival. The first group member to check in freezes the roster and class preference and clears pending requests. This choice imposes no restriction on Devpost team membership.

#### Scenario: HACK-ATTEND-005-S1 Friends meet another Hacker after lunch

- GIVEN two friends have checked in together
- WHEN they submit a project with a third Hacker from another class
- THEN the Devpost roster includes all three without changing their class assignments

### Requirement: HACK-ATTEND-006 Keep earnings separate from spending

Blade SHALL track a Hacker’s earned points for that Hackathon separately from store purchases. The available balance is earned points less spending, with a minimum of zero.

#### Scenario: HACK-ATTEND-006-S1 A Hacker redeems points for merchandise

- GIVEN a Hacker earned 100 points and has no previous purchases
- WHEN they spend 40 points at the Hackathon store
- THEN they have 60 available and still have 100 earned
- AND the purchase leaves their leaderboard position unchanged

### Requirement: HACK-ATTEND-007 Rank checked-in Hackers by earned points

Confirmed and checked-in Hackers SHALL be able to view overall and class rankings by [earned points](../../../docs/decisions/hackathon-leaderboard.md) for their Hackathon. Only checked-in Hackers appear in the standings. Equal point totals share a rank.

#### Scenario: HACK-ATTEND-007-S1 Watch the standings before arrival

- GIVEN a Hacker has confirmed and has yet to arrive
- WHEN they open the leaderboard
- THEN they can see how other Hackers rank but have no place on the board yet

# Hackathon Events Specification

## Purpose

A Hackathon event uses the [Event rules](../events/spec.md) and records attendance for that Hackathon. [Primary check-in](../hackathon-attendance/spec.md) assigns each Hacker a class so Organizers can call one class at a time.

**Known gap · Feedback.** Blade creates feedback forms for Hackathon events, but submission requires Club attendance. The [annual feedback bonus](../../../docs/decisions/event-feedback.md) has no Organizer setting or Hacker payout yet.

## Requirements

### Requirement: HACK-EVENT-001 Publish the schedule separately to each calendar

Blade SHALL start each Hackathon with [Discord and Google Calendar publication](../../../docs/decisions/hackathon-schedule.md) off. Enabling one destination SHALL queue the existing schedule and subsequent events for that destination independently of the other.

#### Scenario: HACK-EVENT-001-S1 Organizers enable Discord first

- GIVEN both destinations are off and two events already exist
- WHEN an officer enables Discord and adds a third event
- THEN Blade queues all three for Discord and leaves Google Calendar off

### Requirement: HACK-ATTEND-003 Honor the class called for an event

When Organizers [call a class](../../../docs/decisions/hackathon-classes.md), Blade SHALL admit a checked-in Hacker from that class or a VIP from any class, subject to other event requirements.

#### Scenario: HACK-ATTEND-003-S1 A VIP arrives with another class

- GIVEN a VIP belongs to Blue
- WHEN Organizers scan the VIP while calling Gold
- THEN Blade accepts the class check and keeps the VIP in Blue

### Requirement: HACK-ATTEND-004 Award event points once

Blade SHALL award the configured [Hackathon points](../../../docs/decisions/hackathon-points.md) on first attendance only. Allowing another scan or correcting a prior visit does not make the Hacker eligible for a second award.

**Known risk · Overlapping events.** Blade checks prior visits to the same event. A Hacker can earn points from two concurrent workshops by scanning into both without staying for either.

#### Scenario: HACK-ATTEND-004-S1 A Hacker returns after a correction

- GIVEN a Hacker earned five points on the first visit and Organizers later voided that visit
- WHEN a scanner accepts a new visit to that event
- THEN the second visit adds zero points

### Requirement: HACK-EVENT-002 Correct individual visits

Blade SHALL require a reason to void a Hackathon event visit. Before voiding a first visit that earned points, the officer SHALL void any later active repeat visits. This action cannot reverse primary Hackathon admission.

#### Scenario: HACK-EVENT-002-S1 An officer corrects a food pickup

- GIVEN a Hacker has a first pickup worth points and a second pickup worth zero
- WHEN an officer tries to void the first pickup
- THEN Blade keeps both visits and asks the officer to void the repeat first

### Requirement: HACK-EVENT-003 Require arrival before recording an event visit

Blade SHALL use the [physical location](../../../docs/decisions/hackathon-event-audience.md) for published Discord events and the public calendar for Google listings. Reminders SHALL mention that Hackathon’s general Hacker role. Blade SHALL require primary check-in at that Hackathon before accepting an ordinary event visit.

#### Scenario: HACK-EVENT-003-S1 A confirmed Hacker finds the workshop on Discord

- GIVEN a confirmed Hacker can see the workshop room on Discord and has yet to complete primary check-in
- WHEN an Organizer scans their pass at the workshop
- THEN Blade declines the visit and awards no points

### Requirement: HACK-EVENT-004 Schedule access before check-in (known gap)

Current behavior conflicts with the [check-in decision](../../../docs/decisions/hackathon-schedule.md). The scenario below describes the existing SDK contract pending a fix.

Blade SHALL allow confirmed and checked-in Hackers to retrieve their Hackathon’s schedule through the SDK independently of the Discord and Google Calendar switches.

#### Scenario: HACK-EVENT-004-S1 A portal requests the schedule before opening day

- GIVEN a confirmed Hacker and an upcoming workshop with both calendar switches off
- WHEN the portal requests that Hacker’s schedule
- THEN Blade returns the workshop time and location

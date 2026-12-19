# Hackathon Analytics Specification

## Purpose

Organizers [compare Hackathons](../../../docs/decisions/hackathon-trends.md) and [prepare partner reports](../../../docs/decisions/hackathon-reports.md) from the records in Blade.

## Requirements

### Requirement: HACK-ANALYTICS-001 Distinguish growth in demand from attendance

Blade SHALL compare applicant, pending, accepted, confirmed and checked-in counts across two selected Hackathons. For each measure it SHALL show the current value and the difference from the comparison year.

#### Scenario: HACK-ANALYTICS-001-S1 More Hackers apply

- GIVEN this year has 200 more Applicants and the same number of check-ins as last year
- WHEN an Organizer compares the two Hackathons
- THEN Blade shows an increase of 200 Applicants and a change of zero check-ins

### Requirement: HACK-ANALYTICS-002 Count participation across sessions

Blade SHALL distinguish the number of Hackers who attended events from the number of distinct Hacker and event pairs.

#### Scenario: HACK-ANALYTICS-002-S1 Two workshops draw the same audience

- GIVEN the same 20 Hackers attend both workshops
- WHEN an Organizer reviews attendance for those two events
- THEN the workshops account for 40 attendances from 20 distinct Hackers

### Requirement: HACK-ANALYTICS-003 Export reports for different audiences

Blade SHALL let authorized Organizers export individual report sections. The **MLH / UCF institutional summary** and **Sponsor-safe report** SHALL cover the whole Hackathon and identify Applicants as the population for audience composition.

#### Scenario: HACK-ANALYTICS-003-S1 An Organizer exports after filtering to one workshop

- GIVEN an Organizer selected one workshop in the dashboard
- WHEN they export the institutional summary
- THEN the file reports exact Hackathon totals and identifies the denominators used

### Requirement: HACK-ANALYTICS-004 Protect small groups in sponsor reports

The sponsor report SHALL suppress a category when its count or the remaining population is below five. If only one category would be suppressed and another is available, Blade SHALL also suppress the smallest remaining category to prevent subtraction from revealing the first count.

#### Scenario: HACK-ANALYTICS-004-S1 One category has three Applicants

- GIVEN an audience breakdown has categories of 3, 12 and 85 Applicants
- WHEN an Organizer exports the sponsor report
- THEN the report withholds the individual counts for the two smallest categories
- AND the report contains no individual Hacker records

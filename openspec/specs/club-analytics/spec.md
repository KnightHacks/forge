# Club Analytics Specification

## Purpose

Help Officers [review growth and participation](../../../docs/decisions/club-trends.md) over time using Member profiles and Club event attendance.

## Requirements

### Requirement: CLUB-ANALYTICS-001 Distinguish joining from attending

Blade SHALL report new Member profiles separately from Members who attended Club events in the selected period. Comparisons SHALL apply the same counting rules to both periods.

#### Scenario: CLUB-ANALYTICS-001-S1 A Member joins before their first workshop

- GIVEN a Member creates a profile in August and first attends a Club event in September
- WHEN an Officer compares the two months
- THEN the profile counts as new in August and the first visit counts in September

### Requirement: CLUB-ANALYTICS-002 Count return visits across distinct events

Blade SHALL count each Member once per Club event in attendance summaries. The repeat attendee rate SHALL measure the share of distinct attendees who attended at least two different Club events in the selected period.

#### Scenario: CLUB-ANALYTICS-002-S1 Two Members check in twice

- GIVEN one Member checks in twice at a single food pickup
- AND another Member attends two different workshops
- WHEN an Officer reviews those events together
- THEN Blade reports two distinct attendees and three event attendances
- AND the repeat attendee rate is 50 percent

### Requirement: CLUB-ANALYTICS-003 Compare one team activity measure at a time

Blade SHALL show [Team Member activity](../../../docs/decisions/team-activity.md) across issues, Discord and Club events. Rankings SHALL use the selected measure without combining the measures into a performance score.

#### Scenario: CLUB-ANALYTICS-003-S1 An Officer switches measures

- GIVEN one Team Member owns the most issues and another attended the most distinct Club events
- WHEN an Officer switches from **Issues owned** to **Events attended**
- THEN the Team Member who attended the most events appears first
- AND their issue and Discord counts remain visible

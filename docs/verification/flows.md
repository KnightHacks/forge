# Follow a change across Forge

Start in the [feature map](features.md) for the implementation and tests. Follow the failure branch as well as the successful one. The linked specs cover exceptions.

## Career source polling

[CAREER-001 and CAREER-002](../../openspec/specs/career/spec.md)

```mermaid
flowchart TD
  A[Scheduled tick] --> R[Reconcile explicit catalog retirements]
  R --> B[Claim a due source before fetching]
  B --> C[Fetch and parse]
  C -->|Usable result and valid lease| D[Ingest readable listings and log row skips]
  C -->|Lease lost before ingest| G[Skip the snapshot]
  D -->|Lease lost during ingest| H[Stop ingesting and retain already committed listings]
  C -->|Workday 429| E[Record the failure and pause Workday]
  C -->|Other fetch failure| F[Record the source failure and continue]
```

## Hacker applications

[HACK-APP-003](../../openspec/specs/hacker-applications/spec.md) · [Check-in](../../openspec/specs/hackathon-attendance/spec.md) · [Last-place model](README.md#the-last-place)

```mermaid
stateDiagram-v2
  [*] --> Pending: Apply
  Pending --> Waitlisted
  Pending --> Accepted
  Pending --> Denied
  Waitlisted --> Accepted
  Accepted --> Accepted: No capacity
  Accepted --> Confirmed: Place available
  Confirmed --> CheckedIn: Officer checks arrival
  Pending --> Withdrawn
  Waitlisted --> Withdrawn
  Accepted --> Withdrawn
  Confirmed --> Withdrawn
```

Withdrawal closes at the start. An Officer can make an explicit exception to normal admission rules. A blacklist flag remains separate from status.

## Judging appointments

[JUDGE-SCHED-005](../../openspec/specs/judging-scheduling/spec.md) · [Evaluations](../../openspec/specs/judging-evaluation/spec.md)

```mermaid
flowchart TD
  A[Imported projects and prize groups] --> B{Scheduled visit?}
  B -->|No| U[Walk-up or remote review]
  B -->|Yes| C[Group prizes by panel and team]
  C --> D{Rooms, time and travel fit?}
  D -->|No| E[Adjust setup before saving]
  E --> C
  D -->|Yes| F[Save schedule and lock setup]
  F --> G[Room queue and team itinerary]
  G --> H{Team presents?}
  H -->|Missed| I[Check eligibility for reassignment]
  I -->|Rebooked| G
  H -->|Yes| J[Record visit and save evaluation]
  U --> J
```

## Event publication

[Club events](../../openspec/specs/club-events/spec.md) · [Hackathon events](../../openspec/specs/hackathon-events/spec.md)

```mermaid
flowchart TD
  A[Edit in Blade] --> B{Program}
  B -->|Club| C[Choose audience and calendar separately]
  C --> D{Both calendars accepted the revision?}
  D -->|Yes| E[List to the selected audience]
  D -->|No| F[Hide new event or intersect old and new audiences]
  F --> G[Repair publication]
  G --> D
  B -->|Hackathon| H[Plan in Blade]
  H --> I[Enable Discord for this edition]
  H --> J[Enable Google Calendar for this edition]
```

Calendar switches govern publication. See HACK-EVENT-004 for the separate portal visibility gap.

## Dues and rollover

[CLUB-MEMBER-004 and 005](../../openspec/specs/club-membership/spec.md) · The July split below describes the existing edge case.

```mermaid
flowchart TD
  A[Open checkout] --> B{May 31 through July 31 UTC?}
  B -->|No| C[Offer current academic year]
  B -->|Yes| D[Show late payment warning]
  D --> E{Prior payment invalidated in early rollover?}
  E -->|Yes| F[Offer next academic year]
  E -->|No or first payment| C
  G[August 1 UTC] --> H[New academic year begins]
  H --> C
```

## Linked roles

[DISCORD-004 and 005](../../openspec/specs/discord/spec.md) · [Delegation](../../openspec/specs/teams/spec.md)

```mermaid
flowchart TD
  A[Authorized Blade edit] --> B{Discord change succeeds?}
  B -->|No| C[Report failure]
  B -->|Yes| D{Local assignment saved?}
  D -->|Yes| E[Updated Blade permissions]
  D -->|No| F[Attempt to undo Discord change]
  F --> C
  G[Direct Discord edit] --> H[Daily Cron or Sync now]
  H --> I[Reconcile returned assignments]
  I --> E
```

## Form submissions

[FORMS-001 to 005](../../openspec/specs/forms/spec.md)

```mermaid
flowchart TD
  A[Open link or QR code] --> B{Open and eligible?}
  B -->|No| C[Stop before submission]
  B -->|Yes| D[Validate and save identified response]
  D --> E[Show previous submission to Member]
  D --> F[Queue active registered callbacks]
  F --> G[Map answers, account fields and fixed values]
  G --> H[Run configured action]
  D --> I{Officer or authorized section reviewer?}
  I -->|Yes| J[Review responses]
  I -->|No| K[Deny review]
```

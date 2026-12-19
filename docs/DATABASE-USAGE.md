# Which record do I need?

Start with the [people and events](vocabulary.md) in the question. The [product schema](../packages/db/src/schemas/knight-hacks.ts) defines the tables. The API decides which records the caller may use. For schema changes, follow the [migration guide](../packages/db/README.md).

## Start with a Member

Use `Member.id` for Club activity. Follow `Member.userId` to the Forge account for grants, issues and forms.

```text
Member
├─ id
│  ├─ EventAttendee.memberId ──── Event
│  ├─ DuesPayment.memberId
│  ├─ Employment.memberId ─────── Company
│  └─ JobApplication.memberId ─── Job
└─ userId → User.id
   ├─ Permissions.userId ───────── Roles
   ├─ IssuesToUsersAssignment.userId ── Issue
   ├─ Issue.creator
   ├─ FormResponse.userId ─────── FormsSchemas
   └─ HackerProfile.userId
```

| Question                                                    | Join or lookup                                                                                                                                                                                     |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Which roles does this User hold?                            | `Permissions.roleId → Roles.id`. [Roles](../packages/db/src/schemas/auth.ts) stores the permission bits and Discord role ID.                                                                       |
| Where do they appear on the Club site?                      | [`ClubTeamRole.roleId → Roles.id`](../packages/db/src/schemas/club-team.ts). The [roster](../packages/api/src/utils/guild/club-roster.ts) uses `kind`, `rank` and optional `teamId → ClubTeam.id`. |
| Who owns an [issue](../packages/api/src/routers/issues.ts)? | `Issue.team → Roles.id`. Additional visibility uses `IssuesToTeamsVisibility(issueId, teamId)`, where `teamId` also points to `Roles.id`.                                                          |
| Who worked on it?                                           | `IssuesToUsersAssignment(issueId, userId)` lists assignees. `IssueHistory.actorId` identifies who made each change.                                                                                |
| What did they submit?                                       | [`FormResponse.form → FormsSchemas.id`](../packages/api/src/utils/forms/database-responses.ts). Read `responseData` with the saved `responseSnapshot` and `formRevision`.                          |
| Which roles can respond?                                    | `FormResponseRoles(formId, roleId)` links the form to respondent roles.                                                                                                                            |
| Who can administer the form?                                | `FormsSchemas.sectionId → FormSections.id`. [Access checks](../packages/api/src/utils/forms/access.ts) combine permissions with `FormSectionViewRole` and `FormSectionEditRole`.                   |

For a Member’s assigned issues, match `IssuesToUsersAssignment.userId = Member.userId`. Joining through role grants instead finds team work, including issues assigned to someone else.

## One Hacker, two applications

```mermaid
erDiagram
    User ||--o{ Member : "Club profile"
    User ||--o| HackerProfile : "Hackathon profile"
    HackerProfile ||--o{ HackerProfileRevision : versions
    HackerProfile ||--o{ HackerAttendee : applies
    HackerProfileRevision ||--o{ HackerAttendee : "snapshot for"
    Hackathon ||--o{ HackerAttendee : receives
    HackerAttendee ||--o{ HackerEventAttendee : "checks in"
    Event ||--o{ HackerEventAttendee : records
    Member ||--o{ EventAttendee : "checks in"
    Event ||--o{ EventAttendee : records
```

`HackerProfile.userId` is unique. `Member.userId` has no unique constraint, so a join to Member can multiply rows.

The unique key on `(profileId, hackathonId)` permits one application per Hacker per Hackathon. Count distinct `profileId` values for people and application IDs for applications.

For a Hackathon roster, start with the application and [read its snapshot](decisions/hacker-identity.md).

```sql
SELECT a.id, a.status, a.is_first_time, r.email, r.school
FROM knight_hacks_hacker_attendee AS a
JOIN knight_hacks_hacker_profile_revision AS r
  ON r.id = a.profile_revision_id
WHERE a.hackathon_id = $1;
```

The composite foreign key `(profileRevisionId, profileId)` prevents an application from using another Hacker’s revision. Joining on `profileId` alone returns every revision and inflates counts.

The [submission handler](../packages/api/src/hacker-portal/mutations.ts) stores application answers and timestamps on `HackerAttendee`. A null `isFirstTime` means the answer is unknown. Use `HackerAgreementAcceptance` for consent evidence. Use `User.discordUserId` for the Discord ID.

For Officer edits, load the current profile and compare its revision at save time. The application can still show a historical revision. During an event a résumé replacement can create a separate revision that keeps the original application fields. See [migration 0067](contributing/hacker-rollout.md) before deploying.

## Find the right event

Use `Hackathon.name` for the route slug and `displayName` for the label. Specify the time window. The next Hackathon to start may already have closed applications.

- **Club.** `EventAttendee` links a Member to an Event. Check [dues](../packages/api/src/utils/dues) for the relevant year. `DuesConfiguration` controls payment availability. `DuesPayment` records payment.
- **Hackathon.** `HackerAttendee.status` describes the application and admission. `classId` holds the class assignment. `HackerEventAttendee` records a check-in within the Hackathon. Two foreign keys require the event and Applicant to belong to that same Hackathon.
- **Points.** `HackerAttendee.points` tracks earnings and adjustments. [Store purchases](../packages/api/src/utils/point-store/queries.ts) have their own receipts. Subtract non-voided spending and floor the balance at zero.

## Distinguish teams and projects

| Context         | What membership means                                                                                                                                                                                       |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hackathon teams | [`HackerTeamMember`](../packages/api/src/utils/hacker-teams) records a request or membership. Team changes and check-in share an allocation lock because the first arrival can determine class assignments. |
| Judging         | `ProjectMember` is a roster entry on an imported project. [`ProjectClaim.memberId`](../packages/api/src/routers/project-claims.ts) identifies that entry, which can exist before a User claims it.          |

A Devpost submission URL identifies a project within one Hackathon. [Judging groups](../packages/api/src/utils/projects/challenge-configuration.ts) can include every project through `isGeneral`. Renaming a group leaves that setting intact. Use `isScheduled` to determine whether it needs appointments.

## Trace work across tables

| Task             | Where to look                                                                                                                                                                                                          |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Form callback    | `FormCallbackConfiguration` selects an action. `FormCallbackExecution` tracks an action through retries. The [worker](../packages/api/src/utils/forms/database-callbacks.ts) can reclaim an expired lease.             |
| Event feedback   | [Feedback](../packages/api/src/utils/events/feedback.ts) uses `EventFeedbackConfig` to find the form. Read answers from `FormResponse` and awards from `EventFeedbackReward`.                                          |
| Email            | [Delivery](../packages/api/src/utils/email/delivery.ts) tracks a send, individual recipients and events. A send can have different outcomes for different recipients.                                                  |
| Job listings     | [`JobObservation`](../packages/db/src/schemas/job-board.ts) identifies an upstream listing. Multiple observations can refer to one `Job`. When matching a key by its hash, compare the original value before updating. |
| Job applications | [Application changes](../packages/api/src/utils/job-board/applications.ts) update the current record and history together. Order the timeline by `changedAt`. Keep private notes out of community views.               |

## Development backups

Two jobs can change roles. [Role reconciliation](API-AND-PERMISSIONS.md#trace-a-role-change) updates database grants. The [backup job](../apps/cron/src/crons/backup-filtered-db.ts) runs [`seed_devdb.ts`](../apps/cron/src/scripts/seed_devdb.ts), which can create roles in the development Discord server. It matches referenced roles by name and permissions before preparing the filtered snapshot.

[`pnpm db:pull`](../packages/db/scripts/get_prod_db.ts) restores that snapshot into the database selected by `DATABASE_URL`. It does not create Discord roles. Verify the target before using [the restore instructions](GETTING-STARTED.md).

For a channel or role ID, use the [Discord config reader](../packages/utils/src/discord-config.ts). Outside production, [the resolver](../packages/db/src/schemas/discord-config.ts) uses the production ID when the development ID is missing. Check the resolved destination before sending a test message.

Each process caches its own copy for up to a minute. A [Blade configuration update](../packages/api/src/routers/discord-config.ts) invalidates the writer's cache. Other processes can still see the previous value until their caches expire.

### Check the filtered development backup

Cron runs the refresh at 08:00 in the scheduler's timezone. It verifies the uploaded size and ETag. At 09:00 it checks the object independently and reports missing, empty, inaccessible or stale data to the Discord log channel. A stopped scheduler cannot send that alert. Check the last-modified time of `dev-db-backups/backup.sql` directly before a release. CI reads that key on each upgrade run.

Look for `backup filtered db` in Cron logs. The last stage distinguishes copying, Discord sync, filtering, upload and cleanup. The deployed image needs the PostgreSQL 16 clients. A normal refresh reads production, creates and drops a uniquely named scratch database on the same server, can change development Discord and replaces the development object. Coordinate manual runs with the operator. Keep the previous file private until a restore succeeds. This filtered file cannot restore production.

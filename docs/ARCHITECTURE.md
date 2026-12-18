# How Forge fits together

Knight Hacks runs the Club and the Hackathon on one PostgreSQL database. A person can use the same account for both. The [Club and Hackathon profiles](vocabulary.md) keep separate records, so joining the Club and applying to a Hackathon remain independent.

The apps in [`apps/`](../apps) run separately. The packages in [`packages/`](../packages) ship with the apps that import them. For example, Blade hosts the web API, but Guild can also run the same API code inside its own server.

## Who calls whom?

```text
Club site ──────────────┐
Guild browser ──────────┼─ HTTP ── Blade ───────────┐
Blade browser ──────────┘                           │
                                                    ▼
Guild server ───────────── local call ────────── @forge/api
Blade server ───────────── local call ───────────────┤
                                                    │
Yearly site ── Hacker SDK ── Blade participant API ──┤
                                                    ▼
TK and Cron ── API functions or direct queries ── @forge/db ── PostgreSQL
```

### Web apps

| App                                                                                                                                                                                    | What it provides                                                                | How it gets data                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Blade](../apps/blade)                                                                                                                                                                 | Member and officer dashboards, [judging](judging.md), sign-in and web endpoints | [Server components](../apps/blade/src/trpc/server.ts) call the router locally. [Browser components](../apps/blade/src/trpc/react.tsx) call `/api/trpc`.      |
| [Club](../apps/club)                                                                                                                                                                   | Public events, teams and Club information                                       | A [tRPC client](../apps/club/src/app/_lib/blade-trpc.ts) reads public data from Blade.                                                                       |
| [Guild](../apps/guild)                                                                                                                                                                 | Public Member profiles, companies and directory search                          | Its [server](../apps/guild/src/trpc/server.ts) calls the router locally. Its [browser client](../apps/guild/src/trpc/react.tsx) uses `NEXT_PUBLIC_TRPC_URL`. |
| [Knight Hacks IX](../apps/2026)                                                                                                                                                        | Themed Hackathon site and Hacker portal                                         | The [site adapter](../apps/2026/src/app/api/hacker-sdk) connects the SDK to [Blade's participant endpoints](../apps/blade/src/app/api/hacker/v1).            |
| [2020](../apps/2020), [2021](../apps/2021), [2023](../apps/2023), [2024](../apps/2024), [2025](../apps/2025), [BloomKnights](../apps/bloomknights), [GemiKnights](../apps/gemiknights) | Sites for past events                                                           | These apps preserve each event's presentation. They have no Hacker SDK dependency.                                                                           |

A local caller runs the same procedure checks as an HTTP caller. It needs access to the services the procedure uses. A Guild server query can reach PostgreSQL without appearing in Blade's HTTP logs.

### Background processes

[TK](../apps/tk/src) handles Discord events and commands. [Cron](../apps/cron/src/index.ts) schedules work such as email delivery, role reconciliation and database backups. Both can use shared API functions and query the database directly.

A completed request can leave work for Cron. For example, the API records a form submission and queues its callback. The [worker](../apps/cron/src/crons/form-callbacks.ts) runs the [callback](../packages/api/src/utils/forms/database-callbacks.ts) separately.

## What each package owns

| Package                                    | Responsibility                                                                                                                                            |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`api`](../packages/api/src)               | Product rules, the [main router](../packages/api/src/root.ts), the [participant router](../packages/api/src/hacker-portal/router.ts) and server workflows |
| [`auth`](../packages/auth/src)             | Discord sign-in, account sessions and portal authorization                                                                                                |
| [`hacker-sdk`](../packages/hacker-sdk)     | Participant contracts, React hooks, client and Next.js adapter for yearly sites                                                                           |
| [`db`](../packages/db)                     | PostgreSQL client, Drizzle schemas, relations and migrations                                                                                              |
| [`validators`](../packages/validators/src) | Shared input schemas and validation rules                                                                                                                 |
| [`email`](../packages/email/src)           | Message templates and delivery provider integration                                                                                                       |
| [`ui`](../packages/ui)                     | Reusable controls and styles                                                                                                                              |
| [`consts`](../packages/consts/src)         | Shared values such as permission keys and application states                                                                                              |
| [`utils`](../packages/utils/src)           | Shared helpers and integrations, including Discord configuration                                                                                          |

For a change, start with [file placement](contributing/principles.md), [access checks](API-AND-PERMISSIONS.md) or [data ownership](DATABASE-USAGE.md). See [why the portal lives outside Blade](decisions/hacker-portal.md) for the boundary between the yearly site and the platform.

## What ships together?

Each app builds its own copy of the shared packages it uses. Updating Blade leaves an already deployed Guild server on its previous build.

The database is shared across releases. [CI](../.github/workflows/ci.yml) can apply production migrations after a successful build on `main` when `ENABLE_PROD_DB_MIGRATIONS` is enabled. Before deploying code that reads a new column, verify that the migration finished.

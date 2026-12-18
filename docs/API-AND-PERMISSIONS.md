# API and permissions

Start at the [router](../packages/api/src/root.ts) for the action. Check how the caller signs in, which permissions the action requires and which records the caller can access.

## Identify the caller

Blade handles [Discord sign-in](../packages/auth/src/config.ts) through Better Auth. [Blade page checks](../apps/blade/src/lib/admin-access.ts) control navigation. The API must check each request because a caller can skip the page.

| [Main router procedure](../packages/api/src/trpc.ts) | What it establishes                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `publicProcedure`                                    | Anyone can call it. Return only public fields.                                                                                                                                                                                                                                      |
| `protectedProcedure`                                 | The session identifies a User. Check ownership before returning private data.                                                                                                                                                                                                       |
| `permProcedure`                                      | Forge loads the User's permissions. If the procedure declares `meta.mcp`, middleware also checks its action rule. Otherwise the resolver owns the full permission check.                                                                                                            |
| `judgeProcedure`                                     | [Judge access](../packages/api/src/utils/judging/principal.ts) recognizes a signed-in judge or officer, or a [guest with a completed room session](../openspec/specs/judging/spec.md). Check [judging scope](../packages/api/src/utils/judging/scope.ts) for the requested project. |
| `formCallbackProcedure`                              | The request carries context for a [registered form action](../packages/api/src/utils/forms/procedures.ts).                                                                                                                                                                          |

The Hacker portal has [separate middleware](../packages/api/src/hacker-portal/trpc.ts). `portalProcedure` requires an enabled portal client. `participantProcedure` also requires a participant session. A client ID identifies a portal. It cannot establish who submitted an application.

## Check the action and the record

In [the auth schema](../packages/db/src/schemas/auth.ts), `Permissions` links a User to a role. `Roles.permissions` stores a bit string. Each position represents a [permission key](../packages/consts/src/permissions.ts).

[Loading permissions](../packages/api/src/utils/permissions-db.ts) combines grants across roles. [`controlPerms.or`](../packages/utils/src/permissions.ts) requires any listed key. `controlPerms.and` requires all of them. Both allow `IS_OFFICER`. The combined result loses the identity of the granting role.

Consider a non-officer who belongs to Dev and Design. Only Dev grants `EDIT_ISSUES`.

- [Issues](../packages/api/src/utils/issues/access.ts) checks the owning role. The User can edit a Dev issue. Sharing a Design issue with Dev can grant read access, but Dev's grant cannot authorize edits to Design's issue.
- [Forms](../packages/api/src/utils/forms/access.ts) combines a global permission with section membership. Editing requires `EDIT_FORMS` and an editor role for the section. Reading answers requires `READ_FORM_RESPONSES` and a viewer or editor role.

Compare the [issue tests](../packages/api/src/tests/issues/access.test.ts) and [form tests](../packages/api/src/tests/forms/access.test.ts) before reusing a guard.

## Trace a role change

[Start in Blade](decisions/discord-roles.md). Open **Admin → Roles → Assignments** to grant or revoke a linked role. The [roles router](../packages/api/src/routers/roles.ts) updates Discord first, then saves the Blade assignment. Check the result for each User and role.

If someone edited a role directly in Discord, open the role in Blade and choose **Sync now** if you have permission. The [daily sync](../apps/cron/src/crons/role-sync.ts) also picks up changes. It skips Users Discord cannot find in the server.

For roles appearing in the development Discord server, see [development backups](DATABASE-USAGE.md#development-backups).

## Record an administrative action

Review [audit coverage](decisions/admin-logs.md) for every new administrative operation in Blade, including reads, exports, crawls and background jobs. Check what an Officer can reconstruct from [Blade's logs](../apps/blade/src/app/admin/logs).

Register new actions in the [audit catalog](../packages/validators/src/audit.ts) and update its [tests](../packages/validators/src/tests/audit.test.ts). For queued work, distinguish who requested it from the process that performed it.

Declare each permission-aware procedure as audited, hybrid or excluded in the [coverage list](../packages/api/src/utils/audit/coverage.ts). Use the router filename as the prefix. An export can require an audit event even if it changes no rows.

For an audited mutation, capture the actor before deleting data needed for the snapshot. Pass the transaction to [`createAdminAuditEvent`](../packages/api/src/utils/audit/service.ts) so a rollback also removes the audit entry. Ordinary Member activity can rely on record timestamps. Review destructive self-service actions and payments separately.

The [coverage test](../packages/api/src/tests/audit/coverage.test.ts) checks declarations and calls. Inspect the actor, target and outcome in the resulting event when testing the change.

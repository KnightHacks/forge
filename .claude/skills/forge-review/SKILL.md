---
name: forge-review
description: "Review Forge changes before a PR or merge. Check behavior, access, consumers and evidence against the affected scenarios."
---

# Forge review

Read all five [global decisions](../../../docs/contributing/principles.md#global-decisions) before implementation. Follow the decisions linked from the affected capability.

Run `pnpm verify:precommit` and `pnpm forge:specs`. Identify failing or blocked checks before claiming readiness. Inspect the whole diff against the intended base.

- Follow every removed or renamed procedure through router registration, SDK, apps, tests and documentation. Search string references as well as typed calls.
- Check server permissions before side effects. Verify role scope and navigation against the [access guide](../../../docs/API-AND-PERMISSIONS.md). Check administrative reads, exports and changes against the audit coverage registry.
- Trace writes, retries, stale state, time boundaries and rollback. For migrations, require a fresh install and a representative upgrade. Check old consumers and the deployment order.
- Check UI states and keyboard access. For user-facing changes, reproduce the path with [verify-forge](../verify-forge/SKILL.md).

Report concrete failure scenarios by severity with file, line and evidence. Separate verified defects, untested boundaries and deferred product choices. One reviewer can follow these checks in sequence.

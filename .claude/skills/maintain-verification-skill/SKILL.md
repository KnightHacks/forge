---
name: maintain-verification-skill
description: "Periodic pass that keeps a project's verification skill and feature map honest: parallel source readers per feature, one live session driving every feature, at most one PR of proven corrections. Use for /maintain-verification-skill or \"audit the verify skill\"."
---

Read all five [global decisions](../../../docs/contributing/principles.md#global-decisions) before implementation. Follow the decisions linked from the affected capability.

# Maintain a verification skill

Check the [map](../../../docs/verification/features.md), [runner](../../../scripts/verify-local.sh) and [verification skill](../verify-forge/SKILL.md) together. Run `pnpm forge:check` and compare changed routes, permissions and tests against each affected row.

Trace each entry from source. Group checks that use the same fixture. Run each changed recipe in isolation, exercise the live path where available and check teardown after failures. Retain evidence outside the checkout. For a full audit, account for every row and distinguish source inspection from running a live path.

Fix confirmed drift in the map, skill or harness and rerun the example. Report product defects separately. Give the scope, evidence and outstanding blockers. Follow the user’s PR instructions.

---
name: verify-forge
description: "Verify a Forge capability or regression against its OpenSpec scenarios using the local Vitest, Playwright and confirmation checks. Use when collecting evidence for a change."
---

# Verify forge

Read all five [global decisions](../../../docs/contributing/principles.md#global-decisions) before implementation. Follow the decisions linked from the affected capability.

1. Find the actor, route, source and first test in the [feature map](../../../docs/verification/features.md). Open the scenario. Check permission, initial state and failure path. Read [flows](../../../docs/verification/flows.md) when the change crosses services.
2. From the root run `pnpm forge:verify hacker-applications`, substituting the mapped slug. Check the printed targets. Follow the [setup and isolation instructions](../../../docs/verification/README.md) before appending `--run`. If Docker or a clean checkout is missing, report the specific blocked test. Never substitute a connected database.
3. For the Officer edit path, run `pnpm forge:browser hacker-management.spec.ts`. The editor case toggles VIP on a profile with an unlisted school. It checks both the badge and the stored profile revision. Use the corresponding real entry point for other changes. Record missing coverage.
4. For a capacity change, run the [confirmation model](../../../docs/verification/README.md#the-last-place) and concurrent database test. Check that the unlocked control still fails on CapacityHeld.
5. Run `pnpm forge:check` and `pnpm forge:specs`. Report the scenario, observed result, command and any remaining risk. Keep sensitive evidence local. Repair stale map paths in the same change.

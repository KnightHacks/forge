---
name: forge-spec-writer
description: "Write or revise a Forge OpenSpec capability, decision or scenario when product behavior changes."
---

# Forge spec writer

Read all five [global decisions](../../../docs/contributing/principles.md#global-decisions) before implementation. Follow the decisions linked from the affected capability.

Use the [writing guide](../../../docs/writing.md) and [map](../../../docs/verification/features.md). Identify the actor, their goal, the boundary and who owns the rule. Ask about unresolved product choices. Inspect existing callers and tests before proposing a rule.

Keep the reason in a decision. Link the spec and decision both ways and cite relevant global IDs. Describe observable behavior in `openspec/specs/<capability>/spec.md`. Preserve IDs. Include access, a realistic success and a consequential failure or retry. Label planned behavior and gaps.

Put technical design, rollout, rollback and verification in the PR or a linked runbook. Follow the approval rules in AGENTS.md for sensitive changes. Add a focused regression test, update the map and run [verify-forge](../verify-forge/SKILL.md).

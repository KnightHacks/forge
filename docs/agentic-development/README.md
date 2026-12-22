# Change a feature

Read all five [global decisions](../contributing/principles.md#global-decisions). Find the actor and entry point in the [feature map](../verification/features.md). Follow the linked spec and decisions. Check the actual callers, tests and [engineering principles](forge-engineering-principles.md).

## Decide what changes

- For a correction, reproduce the failing scenario and restore the contract. Leave the requirement alone if it still describes the intended behavior.
- For new behavior, agree on the user-visible outcome and permissions. Draft the change in the PR. For work that needs a separate design or staged rollout, link its proposal, affected requirements, design and tasks from the PR. Keep rollout instructions in a runbook.
- When a rule changes, update the capability in `openspec/specs/<capability>/spec.md`. Keep existing IDs. Add the reason to a decision only if a future contributor needs it. Follow the [writing guide](../writing.md).
- If code and intent disagree, flag the difference with the scenario ID and evidence. Preserve pending work as a known gap until resolved.

## Prove the outcome

Follow the [verification guide](../verification/README.md). Test the permitted path and the failure that matters. Update the affected map row and flow diagram. Include evidence, remaining risks and the rollout plan in the PR. Use the [skill index](agent-skills.md) for specialized tasks.

[Implementation prompt](implementation-prompt.md) · [Test prompt](test-generation-prompt.md) · [Earlier work](history.md)

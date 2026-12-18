# Write for the next contributor

Start with the question a contributor came to answer. Use the name they will see in Forge. Check the [vocabulary](vocabulary.md) when two roles sound alike.

## Choose one home

| If the reader needs to…                 | Write it in…                             |
| --------------------------------------- | ---------------------------------------- |
| Run a command or recover from a failure | The guide for that task                  |
| Find the component that owns a rule     | Architecture                             |
| Predict what someone can do             | The capability spec                      |
| Understand why an alternative failed    | The decision record or archived proposal |
| Review a proposed change                | The proposal and its pull request        |

Link to the rule wherever else it matters. Keep dates, review comments and open questions out of current behavior.

## Write a procedure

Put prerequisites before the first step. Start each step with an action. Give the expected result when success is hard to recognize. Place a warning immediately before a destructive command.

Keep commands, flags, field names and interface labels exact. Use short sentences. Keep the condition that tells the reader when a step applies.

## Record a decision

Explain the choice a future team might undo and who would be affected. Give each decision a stable `id` in YAML front matter, such as `DEC-JUDGING-ACCESS`. Keep the ID when a file moves. Link the [decision](decisions/judging-access.md) and the [capability](../openspec/specs/judging/spec.md) to each other when both exist.

For each relevant [global decision](contributing/principles.md#global-decisions), link its ID at the end of the decision record. Use the exact ID from the target’s front matter. See [Career connections](decisions/career-peers.md). Omit links that would add no guidance.

## Write a requirement

Name the actor, the action and the scope. Use `SHALL` for required behavior. Give each requirement and scenario a stable ID. Retire an ID when the rule disappears.

Choose a situation someone can encounter in the product. A sponsor scans a QR, enters a name and sees one room. A volunteer can do the same while signed in. Keep direct requests that bypass the name prompt in the [access tests](../packages/api/src/tests/integration/judging-access.test.ts).

## Review the edit

Read the result without the pull request. Can you tell who can act, when the rule applies and how to verify it? Compare permissions, limits, defaults and failure behavior with the source. If they disagree, ask the owner before changing the rule.

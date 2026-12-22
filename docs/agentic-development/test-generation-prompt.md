# Test a scenario

Read the [global decisions](../contributing/principles.md#global-decisions) and affected [capability](../verification/features.md). Pick one outcome a user could observe. Set up the smallest synthetic fixture, use the real entry point and assert the outcome. Include a denied request, retry or concurrent change when the rule depends on it.

Extend the nearest suite. Keep fixtures independent of the current year and of production accounts. Check the regression fails for the intended reason before the fix. Report the scenario ID, command, observed result and any remaining gap.

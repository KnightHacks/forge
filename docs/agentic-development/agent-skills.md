# Choose a skill

Read the [global decisions](../contributing/principles.md#global-decisions) before implementation. Skills live in [the repository](../../.claude/skills/). Choose the narrowest match.

| Task | Skill | Boundary |
| --- | --- | --- |
| Change an access rule or add a scenario | forge-spec-writer | A typo needs no proposal |
| Choose a home for a helper | forge-placement | Check for a second consumer before sharing |
| Change a procedure or guard | forge-api | Follow the caller across app boundaries |
| Change a query, schema or migration | postgres-drizzle | Put orchestration in the API |
| Shape a new screen | frontend-design | Use the app's design system |
| Change Blade component state | forge-react | Other apps keep their own conventions |
| Inspect component structure | react-analyzer | Static analysis cannot verify interaction |
| Verify an existing behavior | verify-forge | Start with the mapped test |
| Explore a browser path outside a suite | playwright-skill | Use a disposable local instance |
| Review a branch | forge-review | Include removed procedures and consumers |
| Edit prose | deslop | Preserve contract wording and IDs |
| Add a verification recipe | create-verification-skill | Extend the map in place |
| Repair drift in the map | maintain-verification-skill | Report product defects separately |
| Model a race or retry | create-formal-verification-skill | Identify an invariant and bounds first |
| Check a model and inspect transitions | statechart | Pair a model with a real test |
| Record a long run | show-me-your-work | Keep the log local and redact data |

The last five skills adapt [pstack](https://github.com/cursor/plugins/tree/2fe20ae5594afb9531310e2757d2b9b07d931124/pstack) by Lauren Tan under the MIT license included with each skill. The [talk](https://ai.engineer/talks/O_zcc6Xl12g-all-code-is-slop-except-mine) inspired the emphasis on repeatable evidence. Forge uses one map and the existing Vitest and Playwright suites. The statechart runner includes the runtime scripts and references. Upstream test fixtures stay upstream.

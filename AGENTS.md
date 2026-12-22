# Work on Forge

Start with the [README](README.md) and [contribution guide](CONTRIBUTING.md). Check the [vocabulary](docs/vocabulary.md) before choosing a record or role.

## Before implementation

Read all five [global decisions](docs/contributing/principles.md#global-decisions) before implementing any change. Find the affected [OpenSpec capabilities](openspec/specs/) and follow their decision links. If a capability is missing, search [the decision records](docs/decisions/) by feature. Check which global decisions apply. If a change conflicts with one, flag the conflict by ID before changing the behavior.

## Before editing

Create a task branch before editing. Keep `main` clean. For nontrivial work, tell the contributor the goal, affected apps and packages, likely files, checks and assumptions. Ask about unclear requirements and tradeoffs. Prefer a written plan for changes across files, packages, schemas, dependencies or interface behavior.

Read the [feature workflow](docs/agentic-development/README.md) and [engineering principles](docs/agentic-development/forge-engineering-principles.md). Search for existing patterns before adding a dependency, route, helper, schema field, component or workflow.

| Task                                 | Read before changing it                                                                                                                 |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Environment or setup                 | [Getting started](docs/GETTING-STARTED.md)                                                                                              |
| File placement or package boundaries | [Repository conventions](docs/REPO-CONVENTIONS.md)                                                                                      |
| Schema, query or table meaning       | [Database usage](docs/DATABASE-USAGE.md) and [migrations](packages/db/README.md)                                                        |
| Access control                       | [API guide](docs/API-AND-PERMISSIONS.md) and the relevant [server checks](packages/api/src/trpc.ts)                                     |
| Interface design                     | [Frontend guidance](docs/agentic-development/frontend-design-skill.md) and, for Blade, the [design system](apps/blade/DESIGN_SYSTEM.md) |
| Documentation                        | [Writing guide](docs/writing.md)                                                                                                        |
| Task-specific skills                 | [Skill index](docs/agentic-development/agent-skills.md)                                                                                 |
| Branches, commits and pull requests  | [GitHub etiquette](docs/GITHUB-ETIQUETTE.md)                                                                                            |

Use the [feature map](docs/verification/features.md) to find the entry point and first test. Read the relevant [flows](docs/verification/flows.md). Preserve decision, requirement and scenario IDs. Update affected specs and the map in the same PR. If behavior stays the same, explain briefly in the PR. Keep temporary plans and verification logs out of maintained specs.

## Keep changes in scope

Change one app and the packages it needs unless the task names other apps. Share behavior across packages only when multiple consumers need it. Check every affected consumer. Review `git diff` and `git status` for unrelated changes, generated files and untracked work.

Get explicit human approval before changing schemas, migrations, dependencies, environment variables, authentication, authorization, payments, email, uploads, deployment, repository tooling, lint, formatting settings or CI. Preserve existing migrations. Never commit secrets, local configuration, production data or sensitive artifacts.

Use existing UI tokens and components. Choose one visual detail that helps with the specific task. Inspect desktop and mobile screenshots for meaningful UI changes.

## Before committing

Run `pnpm forge:check` and `pnpm forge:specs`. Use [verify-forge](.claude/skills/verify-forge/SKILL.md) for evidence. Run `pnpm format`, `pnpm lint` and `pnpm typecheck` from the root. For meaningful React changes, also run `pnpm analyze:react:changed`. Run relevant tests, builds and migration checks. Follow the [submission checklist](CONTRIBUTING.md#verify-the-result).

Remove debugging code and abandoned experiments. Do not hide failures with `any`, broad casts, lint suppressions or ignored promises. Explain any necessary exception.

For automated commits, include the correct co-author trailer, such as `Co-authored-by: Codex <codex@openai.com>`. Report changed files, decisions, checks, limitations and deferred work. Include the command and error for blocked checks. Claim only results you observed. Mark checklist items complete only after verification.

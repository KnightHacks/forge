# Contribute to Forge

[Set up Forge](docs/GETTING-STARTED.md) once. Run the commands below from the repository root.

## Start the app you need

| Working on                             | Command                         | Local address         |
| -------------------------------------- | ------------------------------- | --------------------- |
| Blade or its API                       | `pnpm dev:blade`                | http://localhost:3000 |
| Club site                              | `pnpm --filter=@forge/club dev` | http://localhost:3001 |
| Knight Hacks IX site and Hacker portal | `pnpm --filter=@forge/2026 dev` | http://localhost:3007 |

To test a local API change on the Club site, start Blade in a second terminal. Check that the Club app’s [`BLADE_URL`](apps/club/src/env.ts) points to `http://localhost:3000`. Otherwise the site can show events from a different server.

## Work on an issue

1. Find or open an issue. For a first contribution, try an [Onboarding issue](https://github.com/KnightHacks/forge/issues?q=is%3Aissue%20is%3Aopen%20label%3AOnboarding). Comment to claim it.
2. Create a [task branch](docs/GITHUB-ETIQUETTE.md#branch-naming) from `main`.
3. Reproduce the behavior for the affected [audience](docs/vocabulary.md). Read the [global decisions](docs/contributing/principles.md#global-decisions). [Trace the request](docs/contributing/principles.md#where-should-a-change-go) to the app or package that owns the change.
4. For a feature or behavior change, follow the [feature workflow](docs/agentic-development/README.md). Agree on an example that proves the change works.

## Find a task guide

| Task                                   | Guide                                              |
| -------------------------------------- | -------------------------------------------------- |
| Change Blade’s interface               | [Blade design system](apps/blade/DESIGN_SYSTEM.md) |
| Change a table or generate a migration | [Database workflow](packages/db/README.md)         |
| Write documentation                    | [Writing guide](docs/writing.md)                   |
| Work with an agent                     | [Agent instructions](AGENTS.md)                    |

To add a shared UI component, run `pnpm ui-add <component-name>`. For an approved new package, run `pnpm turbo gen init` from the repository root.

## Verify the result

Find the relevant [feature](docs/verification/features.md) and check its scenario. Run `pnpm forge:check` and `pnpm forge:specs`. Include the evidence in your PR. See the [verification guide](docs/verification/README.md).

Run the tests in the workspace you changed. For example, this command checks event visibility in the API.

```sh
pnpm --filter=@forge/api test src/tests/events/discovery.test.ts
```

If you changed the event response, also run `pnpm --filter=@forge/club test src/tests/club-events-contract.test.ts`. For other shared changes, check each affected consumer.

For a schema change, generate and commit the migration. Apply pending migrations to your local database with `pnpm db:migrate`.

Run these checks from the repository root before submitting.

```sh
pnpm format
pnpm lint
pnpm typecheck
pnpm build
```

## Open a pull request

Use a short, lowercase commit message. Follow the [pull request guide](docs/GITHUB-ETIQUETTE.md) for the title, labels and issue link. Describe what you tested, what you observed and what you could not verify. Include screenshots or a video for interface changes.

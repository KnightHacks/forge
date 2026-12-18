# Verify one change

1. Find the actor and entry point in the [feature map](features.md). Open the spec and its decisions. Use the [flow diagrams](flows.md) when state crosses a boundary.
2. Run `pnpm forge:verify hacker-applications` to see the files. Replace the slug with any first-column entry. Append `--run` to execute the mapped Vitest files. Each set is a starting point. Add the regression test for the changed scenario.
3. Check the user-visible outcome. For Blade, run `pnpm forge:browser hacker-management.spec.ts` or omit the filename for the roster, Hackathon events and analytics. Other Blade suites accept their exact filename. Inspect failures under `apps/blade/.playwright-results`.
4. Run `pnpm forge:check` for the map, IDs and links. Run `pnpm forge:specs` for strict OpenSpec validation. Both run in CI. Run `pnpm verify:precommit` for the static checks.

Use Node 24, the repository pnpm version and a clean checkout with dependencies installed. The test commands require Docker and OpenSSL. Browser checks also need Playwright Chromium and port 3100 free. The runner starts PostgreSQL 16 on a random loopback port, uses example settings, refuses local env files and removes the container on exit. It will not attach to a running Blade instance. Run one browser suite at a time.

The default browser run covers three suites. Extra suites may require their own fixtures. The Member dashboard upload path needs a disposable S3-compatible HTTPS endpoint on port 443. The printing portal suite skips its two viewports unless the local 2026 site is running on port 3007. Check the skip count before reporting coverage.

## Evidence for the reviewer

Give the scenario ID, initial state, action, expected and observed result, command and any untested boundary. For a bug, show what failed before the change. Keep fixtures synthetic. Redact private details from traces and screenshots. Use a local log for long runs, then summarize it in the PR.

A passing test of one path does not certify a whole capability. For example, a map configuration test leaves Discord report delivery untested. A permission test cannot establish that an external service received a message. Mark external delivery, real credentials and production data out of scope unless separately authorized and verified.

## The last place

[HACK-APP-003](../../openspec/specs/hacker-applications/spec.md) asks what happens when two Hackers try to confirm the final place. The [portal transaction](../../packages/api/src/hacker-portal/mutations.ts) locks the Hackathon before counting occupied places. Run `pnpm forge:verify hacker-applications --run` for the concurrent database test.

The [TLA+ model](../../openspec/models/confirmation/Confirmation.tla) explores two eligible requests with one checked-in Hacker and capacity two. It checks that occupancy never exceeds two and that exactly one request wins at completion. It assumes the window stays open and excludes overrides, withdrawal and infrastructure failures.

Install Java 21 and set `TLA2TOOLS` to the absolute path of [TLC 1.7.4](https://github.com/tlaplus/tlaplus/releases/tag/v1.7.4) (`tla2tools.jar`). From the repo root, run `bash scripts/confirmation.sh`. Expect seven distinct states and a counterexample when serialization is disabled. Read the chart in the printed temporary directory. The counterexample demonstrates why two independent capacity reads are unsafe. The database test connects that model to Forge.

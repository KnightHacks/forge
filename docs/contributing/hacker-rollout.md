# Retire the Hacker table · 0067

**Coordinate a maintenance window before squash-merging.** Old builds query `knight_hacks_hacker`. [CI](../../.github/workflows/ci.yml) can apply 0067 automatically after a successful build on main. Coolify can independently deploy changes from main.

## Rehearse on a private restore

1. Restore the production database at 0066 on an isolated server. Run `psql -X -v ON_ERROR_STOP=1 -f packages/db/scripts/preflight-0067.sql` against the restore. Check the target first. The [read-only report](../../packages/db/scripts/preflight-0067.sql) returns counts only. Empty applications or acceptances cannot validate this upgrade.
2. Stop for missing profile links or conflicts. Compare the legacy record with its pinned revision, answers and agreement history. Never choose a winner by timestamp. The guard in [0067](../../packages/db/drizzle/0067_retire_hacker.sql) repeats these checks under lock.
3. Run `pnpm db:migrate` twice against the restore. Compare every application, its previous sponsor-facing résumé (including blank values), answers and acceptances. Confirm the second run changes nothing.
4. Count unlinked legacy records separately. Each needs a matching revision and another application on that profile. The migration stores the remaining fields in owner-only history. These rows grant no consent and create no applications. Shared revisions stay immutable. The migration can reuse an exact snapshot or append a résumé-only copy while retaining the current profile.

## Merge and deploy

1. Require a green upgrade smoke test, successful rehearsal and Code Owner approval. Verify the production migration gate and check which Coolify apps watch the changed paths. Pause automatic deployments and stage the matching release.
2. Drain traffic and stop old readers, writers and jobs, including Blade, Guild, TK, Cron and affected annual sites. Take a restorable rollback backup. Repeat the read-only check with writes paused.
3. Squash-merge once. With `ENABLE_PROD_DB_MIGRATIONS=true`, wait for `migrate_prod` on that main commit. It runs the backfill and schema changes together using the stored production connection. Do not run a second migration manually.
4. Verify the journal and data comparisons. Deploy the same commit, check a returning Hacker, roster, check-in, sponsor downloads and prior-year analytics. Resume traffic, jobs and automatic deployment. Refresh the filtered development backup for the new schema and verify a restore.

If migration fails, check the journal and old table before restarting old services. Once 0067 succeeds, keep writes paused and fix forward or restore the matching backup and old builds together. Reverting application code alone will break readers.

Keep restored data, identifying values and database logs out of the repository and PR.

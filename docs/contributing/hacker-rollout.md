# Retire the Hacker table · 0067 · High risk

**Before merging**, rehearse on a populated restore and coordinate the cutover. Migration 0067 drops `knight_hacks_hacker`. Old builds still query it.

1. Check [CI](../../.github/workflows/ci.yml) before merging. A push to main can apply 0067 after build when `ENABLE_PROD_DB_MIGRATIONS` is true. The job does not stop running services.
2. Rehearse `pnpm db:migrate` twice on a restored copy with applications. If the first run reports conflicts, compare the reported Hacker ID with the pinned revision, answers and consent records. Resolve each discrepancy before retrying.
3. Prepare the new builds and a verified backup. Stop old readers, writers and scheduled jobs before the production migration runs. Keep them stopped until the new builds are live.
4. Verify the roster, a returning Hacker’s application and a prior year’s analytics. Refresh the development backup for the new schema.

If 0067 fails, verify the old table and migration journal before resuming old services. After it succeeds, an old build needs the old schema. Fix forward or restore the matching backup with writes paused.

## Rehearsal requirements

A filtered restore with empty applications or acceptances cannot validate this migration. Truncating email history with cascade can remove both through the attendance foreign key. Compare counts before and after filtering. Verify that returning Hackers, distinct snapshots, answers and consent records survive. Check for legacy profiles without applications and investigate any unmatched history before proceeding. Keep the migration guard enabled.

Use synthetic data in automated tests. Keep restored data, queries with identifying values and database logs out of the repository and PR.

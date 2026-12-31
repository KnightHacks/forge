# Company watchlist provenance

`company-watchlist-seed.csv` is the 831-row catalog supplied by the Forge
maintainer from Knight Hacks' CS Job Poster repository for this authorized
in-club port. The project is coordinating with the original creator. The cron
adapter reads only the company name, career URL, tier, and active columns.

The catalog currently produces 582 unique direct boards.
Inactive rows, duplicate boards, and URLs for unsupported
providers are excluded. Curated adapter boards are retained as fallbacks.

For [#693](https://github.com/KnightHacks/forge/issues/693), the Age of Learning
registration moved from Lever `aofl` (HTTP 404) to Greenhouse
`ageoflearninginc`. Ashby board names with spaces now receive one round of URL
encoding. Other entries that returned HTTP 404 on both audit attempts are
inactive with the reason recorded in the CSV. The curated ByteDance registration
was removed after its public search endpoint returned HTTP 400 through the Cron
client. Retain rate-limited and temporarily unavailable boards for a later retry.

For [#705](https://github.com/KnightHacks/forge/issues/705), 14 abandoned
SmartRecruiters boards were retired. Their newest postings were one to eleven
years old, but the boards still listed them as open. Northwestern Mutual moved to
its current Workday board, `CORPORATE-CAREERS`. The other 13 rows are inactive
with the date of the newest posting recorded in the CSV.

When removing or deactivating a previously polled board with no fallback,
add its provider, board key, and label to `RETIRED_JOB_SOURCES` in `registry.ts`.
Cron disables the source and closes its observations. Jobs still reported by
another source remain active. Keep the retirement entry for deployments that
skip releases. Restoring the board requires removing the retirement entry,
restoring the adapter, and explicitly re-enabling the persisted source.

Oracle and Amazon boards list hundreds or thousands of jobs, so Cron searches
them for student roles instead of reading their newest page. Each search reads
up to three pages. These boards use a `student-search:` board key. The keys from
before the searches are retired automatically, which keeps the wider first
import silent. Each names its replacement in `replacedBy`, so its jobs stay open,
and their queued posts still go out, until the new key's first import. When changing a search so that it returns older jobs, change the
key prefix and retire the previous one, or Cron announces the whole backlog.
The automatic list covers only boards still in the catalog. When removing an
Oracle or Amazon board, retire both its `student-search:` key and its old key.
Workday and SmartRecruiters boards still read only the first page.

Polling in #653 logs the nonzero `skippedRows` reasons once per source
run. `closed` and `editorial_note` are informational. The remaining reasons
can hide observations, so ingestion saves readable jobs while deferring closures
and any pending silent baseline. An unusable response still fails the source run.

Each 15-minute tick can poll up to ten Workday boards, one at a time, with
at least two seconds between board polls. A Workday 429 stops that tick's
Workday pass and sets a pause for the Cron process using `Retry-After` or
30 minutes when the header is absent. The failed board's retry time is
persisted. Other Workday boards remain due. An unthrottled pass over the 265
seeded Workday boards takes roughly seven hours at the initial cap.

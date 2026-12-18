# Career job source adapters SRD

Status: Approved for implementation

## Technical purpose

Implement Cron-owned adapters that fetch each current job source and parse
source records into raw observations. The snapshot/listing contract was agreed
with the #649 owner and is implemented by `@forge/validators` on the
`api/career-job-ingestion` branch.

## Relevant principles

- Follow the package boundaries in
  [`docs/REPO-CONVENTIONS.md`](../../../docs/REPO-CONVENTIONS.md).
- Keep API-side job rules in `@forge/api`; Cron only fetches and extracts.
- Surface fetch and parse failures. Do not silently drop malformed data or
  return partial success.
- The approved `marked` and `htmlparser2` dependencies render Markdown tables
  and parse HTML-backed tables and embedded JSON.
- Do not add environment variables, bot identities, or organizational IDs.

## Access policy

Adapters run inside the Cron process and fetch public source data. They do not
serve a user request, require member authentication, or access member data.

## Architecture / data flow

`apps/cron` owns source definitions, HTTP requests, and parsing. Each adapter
returns a complete `CareerJobSourceSnapshot` containing:

- `source`: stable `provider`, `boardKey`, and human-readable `label`; ingestion
  looks up or creates `JobSource` by provider and board key.
- `fetchedAt`, `complete`, and `inventory`. `complete` indicates the entire
  source response parsed; `inventory` is `full` or `rolling` and tells
  ingestion whether absent listings can be closed. Static GitHub files and
  complete Greenhouse, Lever, and Ashby boards are full inventories. Jobright,
  company APIs, and the other direct ATS adapters are rolling inventories.
- `listings` with `externalId`, optional `track`, `companyLabel`, `title`,
  `applyUrl`, optional `postedAt`, `description`, and `compensation`, plus
  `locationTexts`, `sourceUrl`, and JSON-safe `sourceData`.

These fields match `careerJobSourceSnapshotSchema` and
`careerJobListingSchema` in `@forge/validators` on the #649 branch. The API
validates each listing independently and records invalid-listing rejections;
Cron does not gate a complete snapshot on the strict whole-snapshot schema.
Cron fails the source run when the source response itself is malformed or
required row data such as company/title is missing. Source-specific row
exceptions are isolated: Markdown feed rows with a lock marker instead of an
application URL, failed SmartRecruiters detail lookups, and malformed Jobright
cards are skipped without discarding valid sibling listings. SmartRecruiters
detail lookups are bounded to five concurrent requests.

These fields align with `JobSource`, `Job`, and `JobObservation` in the merged
`@forge/db` schema. The API owns company/title/location normalization,
classification, cross-source identity, source-row resolution, and persistence.
The adapter marks a snapshot complete only after the entire response parses.
It does not schedule polling, write to the database, or call API services.

Posted date text and every unmodified source field remain in `sourceData`, even
when the adapter cannot parse a source date into the schema's `postedAt` date.

## tRPC/API behavior

None. These are Cron-internal adapters, not tRPC procedures or REST endpoints.

## Validation

Adapters must validate source responses and required observation fields before
returning records. A malformed top-level response or missing required company
or title must reject that source run. The source-specific row exceptions above
skip only the affected row so a locked feed entry, one failed details endpoint,
or one malformed card cannot discard valid sibling listings.

Keep the source's posted-date and location text separate from any later API-side
normalization.

## Data / migration / compatibility

No schema, migration, or persisted state changes are in scope. Source
registrations remain code-owned so feed/board adapters can be extended with
code review. The direct ATS board list is generated from the supplied 831-row
Knight Hacks CS Job Poster watchlist, with active supported boards deduplicated
by provider and board token; curated boards remain as fallbacks. Officers
configure Discord routing separately in the parent feature.

## Discord integration

None in this slice. Adapters do not post, ping, or send digests.

## Configurability review

Would this require a developer change next year?

- Answer: Yes. Source URLs, parser behavior, and recruiting-season feed
  registrations can change. Keep the source catalog easy to extend in code.
- Officer-configurable source registration is out of scope; the user confirmed
  that Discord routing, not source registrations, is the admin-managed concern.

## React / frontend constraints

None. This slice does not change Blade.

## Testing / verification strategy

Use deterministic Vitest fixtures in `apps/cron/src/tests` for each source
family. Cover field mapping and preservation for valid responses, and errors
for malformed payloads, missing required fields, and HTTP failures.

Run `pnpm --filter=@forge/cron test` and `pnpm --filter=@forge/cron typecheck`.

## Open questions

- None for the source catalog. The user supplied the 831-row watchlist for this
  coordinated in-club port; the adapter rules resolve it to 621 supported
  direct ATS boards.

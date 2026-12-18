# Career job source adapters Test Cases

Status: Approved

## Scope

Verify that Cron source adapters fetch and parse source responses into complete
snapshots aligned with the merged `JobSource`, `Job`, and `JobObservation`
schema. API normalization/deduplication, persistence, scheduling, and Discord
delivery are tested in their owning tasks.

## Test placement plan

Use deterministic Vitest unit tests in `apps/cron/src/tests`.
Run `pnpm --filter=@forge/cron test`.

## Test cases

### TC-001: GitHub Markdown feeds map to schema-aligned snapshots

Setup:

- A Markdown feed contains a valid job row with company, title, apply URL, and
  location, plus optional source-provided date and fields.

Action:

- Parse the feed using its configured source ID and track.

Expected observations:

- The adapter returns a complete snapshot with provider `github`, stable
  `boardKey`, label, and `inventory: "full"`.
- Each listing has a stable external ID, track, company label, title, apply URL,
  optional parsed `postedAt`, source URL, source data, and original location
  text.

### TC-002: GitHub JSON feeds map to schema-aligned snapshots

Setup:

- A JSON feed contains valid job records and optional source fields.

Action:

- Parse the feed using its configured source ID and track.

Expected observations:

- Each valid record maps to the same listing contract as Markdown feeds,
  preserving source-provided date text in `sourceData` and original location
  text.

### TC-003: Other source families preserve the raw handoff

Setup:

- Jobright, first-party company API, or direct ATS source returns a valid record.

Action:

- Parse the source response.

Expected observations:

- The adapter returns a complete source snapshot, and each listing carries the
  source-specific data required by `Job` and `JobObservation`.
- GitHub file snapshots and complete Greenhouse, Lever, and Ashby boards use
  `inventory: "full"`; rolling sources use `inventory: "rolling"`.
- The source identity, optional `track`, and listing fields match the agreed
  #649 validator contract.

### TC-004: Provider-specific direct ATS records are mapped

Setup:

- Each supported ATS provider returns a valid provider-shaped response. The
  Workday and Oracle board keys contain their tenant/site data.

Action:

- Fetch the board through its registered adapter.

Expected observations:

- Greenhouse, Lever, Ashby, SmartRecruiters, Workday, Oracle, ByteDance,
  Rippling, Amazon, and Optiver map their IDs, titles, URLs, and locations.
- Complete APIs are marked full; rolling/search-window APIs are marked rolling.

### TC-005: GitHub Markdown closed rows and multi-location cells

Setup:

- A Markdown feed includes a locked/closed row without an application URL and a
  valid row; a location cell includes multiple locations separated by `<br>`.

Action:

- Parse the feed.

Expected observations:

- The row without an application URL is skipped without dropping valid rows;
  if all rows are closed, the adapter returns an empty complete listing set.
- Each location separated by an HTML line break becomes a separate
  `locationTexts` value.

### TC-006: Isolate row-level adapter failures

Setup:

- SmartRecruiters returns multiple posting references, one of which fails with
  HTTP 429; Jobright returns one malformed card and one valid card.

Action:

- Fetch each source.

Expected observations:

- SmartRecruiters limits concurrent detail requests, skips the failed row, and
  retains its successful postings.
- Jobright skips the malformed card and retains its valid posting.

## Negative / regression cases

### TC-NEG-001: Top-level HTTP and malformed-payload failures surface

Setup:

- A source's board-level request returns a non-success HTTP status or an
  invalid/unexpected payload.

Action:

- Fetch and parse the source.

Expected observations:

- The adapter rejects with a source error and does not return partial success.
- SmartRecruiters per-posting detail request failures are isolated as described
  in TC-006; failure of the board-level request still rejects the source run.

### TC-NEG-002: Missing required fields fail unless the source row is skippable

Setup:

- A non-skippable record is missing a required company, title, or application
  URL.

Action:

- Parse the response.

Expected observations:

- The source fails explicitly for missing company/title or other malformed
  required data.
- GitHub Markdown rows without a valid application URL are the explicit
  exception: they are skipped because closed Simplify rows commonly have a lock
  icon instead of an application link. Valid sibling rows are preserved.
- SmartRecruiters detail-request failures and malformed Jobright cards are
  isolated to their individual rows as specified in TC-006.

### TC-NEG-003: Adapters have no unrelated side effects

Setup:

- A valid source fixture is available.

Action:

- Run the adapter.

Expected observations:

- It only fetches/parses source data; it does not call `@forge/api`, write to
  the database, or send Discord messages.

## Open questions

- No outstanding contract question. The snapshot/listing contract was checked
  against the #649 implementation branch and the recorded approval in #633.

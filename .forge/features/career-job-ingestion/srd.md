# Career job ingestion SRD

Status: Draft, awaiting human review

## Technical purpose

`@forge/api` owns the job rules for #633. Cron hands `ingestJobSnapshot` one
source's parsed snapshot. Ingestion classifies, deduplicates, and writes `Job`,
`JobObservation`, `JobLocation`, and `JobSource` state. It doesn't fetch, poll,
or send anything.

## Relevant principles

- Keep pure rules (normalize, classify, locations) separate from DB writes so they
  can be unit-tested without a database (forge-api "where workflow logic lives").
- No Discord calls. Ingestion only sets delivery state for #654 to claim.
- Reuse `normalizeCompanyName` (`@forge/validators`) and the U.S. city catalog
  (`utils/career/us-cities.ts`).

## Access policy

There is no tRPC procedure. The service is exported only through
`@forge/api/job-board.server`, following the `discord-archive.server` pattern,
for cron. Nothing in Blade imports it.

## Architecture / data flow

1. Cron adapter (#652) builds a `CareerJobSourceSnapshot` and passes it as is.
   Cron must not gate on `careerJobSourceSnapshotSchema`: it rejects the whole
   snapshot for one bad listing, while ingestion validates the envelope and then
   each listing on its own.
2. Cron reads channel IDs from the #648 config keys and calls
   `ingestJobSnapshot(snapshot, destinations)`.
3. Ingestion rejects the snapshot if `complete` is false, or if the snapshot's
   envelope (source, fetchedAt, inventory) is invalid. Otherwise it finds or
   creates the `JobSource` row by (provider, boardKey).
4. Each listing is validated on its own (an invalid one is counted as
   `invalid_listing`, and the rest still ingest), then goes through a pure prepare step: clean the apply URL, decide the
   track, parse locations, classify the category, and build the company key and
   the identity keys. A rejected listing is counted by reason.
5. Each accepted listing then runs in its own transaction:
   - Find the job by observation (sourceId + externalId), then by any identity
     key, and insert one only if neither exists.
   - Insert or update the observation.
   - Refresh the job's fields and add any new location rows.
6. If `inventory = "full"`, observations missing from this run close. A job with
   no open observations goes inactive.
7. A successful run sets `lastSuccessAt`, and `baselineCompletedAt` if unset.
   A full inventory that accepted no listing (empty, or every listing
   rejected) doesn't set the baseline: it is far likelier a broken adapter
   than an empty board. A rolling feed baselines on any successful run.
   Attempts and errors (`lastAttemptAt`, `lastError`) belong to #653.

### Identity

- Candidate keys, strongest first:
  - `ats:greenhouse:<id>`, `ats:lever:<id>`, `ats:ashby:<id>`, `ats:workday:<tenant>:<req>` from the apply URL;
  - `url:<cleaned apply URL>`, only when the URL identifies one posting: some
    path segment has a non-year digit right after a posting route (`/jobs/1234/title`,
    `/j/AB12CD` on Workable, `/careers/123` on BambooHR), or a whole token
    of 6+ digits between `-`, `_`, `.`, `~` or a space (so a ZIP code like
    `/locations/94105` or the digits inside a GUID aren't one), or an
    ID-named query parameter (`jobId`, `job`, `gh_jid`) has a digit. Years and
    page numbers never count, so `/careers/2026`, `/careers/summer-2026` and
    `/jobs/page-2` are landing pages. A hash route (`#/jobs/42`) is kept,
    cleaned like the path, and checked along with the real path and its own
    query (`#/jobs?jobId=42`). Path segments are checked decoded, so the `20`
    of `/jobs/Remote%20Only` is not an ID (a malformed escape is ignored).
    An aggregator URL is never a `url:` identity.
    ATS keys need the ATS's own domain (or a subdomain), except a numeric
    `gh_jid` query parameter (the first all-digit one, from the URL then the
    hash route's query):
    Greenhouse job IDs are global, so it gives
    `ats:greenhouse:<id>` on any host, including an employer's own careers
    page or an aggregator link that carries it. Greenhouse IDs must be
    numeric and a Workday key needs a
    `_<requisition>` suffix and a tenant (the first host label, or the path
    segment after `recruiting` on shared hosts; no key on `www`/`wdN` hosts
    without one). A filter parameter such as `department_id` is not a posting
    ID;
  - `source:["<provider>","<boardKey>","<externalId>"]` (JSON, so a `:` inside
    a part can't make two keys equal).
- A new job's `identityKey` is the strongest key its first listing has, and it
  never changes. Lookup matches a listing's keys against that one stored key, so
  a later listing finds the job only if one of its keys equals it. A later
  source with a stronger key still matches when it also carries the stored
  (weaker) key, such as the same `url:`; otherwise it creates a second job (see
  the known limit below).
- Lookups compare the hash column (Node SHA-256 of the UTF-8 key, which matches
  the generated column) and also compare the raw key. A row with a matching hash
  but a different raw key is an error.
- A job insert uses `ON CONFLICT (identity_hash) DO NOTHING` and selects the row
  again, so two concurrent ingests produce one job.
- Company and title never form an identity.
- Known limit: if an aggregator listing (source key only) creates a job and an
  employer board later lists the same posting, the two share no ID, so they
  don't match and the job is posted twice. Storing more keys per job wouldn't
  help, and upgrading a job's key in place rarely fires because #652 falls back
  to the apply URL as `externalId`. Mitigations live outside #649: adapters
  send the employer link when a feed row has one (#652), and a company + title
  posting guard (#654, needs lead sign-off).

### Field rules

- `track`: on a new job, use the adapter's track if given, otherwise classify it
  from the title. On an existing job it never changes.
- `title`, `description`, `compensation`, `postedAt`, `category`: take the latest
  listing's values. Description and compensation aren't overwritten with null.
- `applyUrl`: keep the employer's own link over an aggregator's (jobright,
  simplify, speedyapply). Otherwise take the latest.
- `companyLabel` and `companyKey` come from the first listing. `companyId` is set
  when an approved `Company` matches the job's own `companyKey` by
  `normalizedDisplayName` or by a normalized alias. Ingestion doesn't follow
  `mergedIntoCompanyId`; API reads resolve company merges (#647). Ingestion
  never inserts a `Company`.
- A job that reappears gets `active = true` and `inactiveAt = null`. Its delivery
  state and receipt stay as they were, so it isn't posted again. It reopens only
  when the sighting leaves its observation open and is newer than the job's
  closing; a stale snapshot doesn't reopen either, or replace newer job details
  or observation metadata.
- A listing rejected this run counts as unseen, so a full inventory closes its
  job.

### Concurrency

- Callers run one ingest per source at a time, holding the `JobSource` claim
  (#647 claim columns, #653 polling). Runs of different sources may overlap:
  job row locks (taken in id order, before closing observations) and insert
  conflict handling keep that correct.
- Two runs of the same source at once, or an older snapshot finishing after a
  newer one, are guarded only where it's cheap: closures are limited to locked
  jobs, the baseline is set by one conditional update, and stale sightings don't
  reopen jobs or overwrite metadata. A concurrent same-source run can still
  create a duplicate job, or re-add a posting a newer full inventory dropped;
  the claim prevents those.

### Delivery state on insert

- The job is `pending`, with `deliveryTrack = track` and `discordChannelId` set,
  only when the source already has `baselineCompletedAt` and
  `destinations[track]` is set.
- Otherwise it keeps the default `suppressed`.

### Track and location rejection

- `not_student_role`: checked in order, first match wins. An adapter track is
  trusted as is. Otherwise an internship signal (intern, internship, co-op)
  gives `internship`, even with a seniority word ("Senior Design Intern"). Then
  a seniority signal (senior, staff, principal, director, vp, architect)
  rejects, then a new-grad signal gives `new_grad`. A title with none of these
  is rejected.
- `non_us`: every location is explicitly outside the U.S. Any U.S. evidence
  keeps a text in scope, so "London, KY" and "ON-SITE - Austin, TX" stay.
  U.S. evidence is "United States", "USA", "US", "NYC", "SF", or a state code
  or name in a place slot: after a comma ("Indianapolis, IN", "Seattle,
  Washington"), as the whole text ("Florida"), after a plain place name
  ("Austin TX", "Seattle Washington"; no separators and no remote/hybrid
  words), or as "Remote (X)" or "Remote - X". A state code or name anywhere
  else is prose, so "REMOTE IN CANADA" and "Canada, Washington hours" are
  foreign. "Georgia" spelled out is U.S. unless the place with it is on the
  foreign list: Tbilisi, Batumi, Kutaisi and "Republic of Georgia" are foreign,
  "Augusta, Georgia" stays U.S. (a city lookup can't be used: Census names
  Augusta, Athens and Macon as consolidated governments). A province code counts only after a comma.
- `remote_us`: a remote text with U.S. evidence. "Remote, CA", "Remote (CA)"
  and "Remote - CA" qualify; "CA - Remote", "Remote: CA" and "Remote in Texas"
  stay `unknown` (kept, but not tagged).
- `invalid_apply_url`: the URL has credentials. A URL that isn't http(s) fails
  the listing schema first, so it counts as `invalid_listing`.
- `invalid_listing`: the listing fails the schema, or its company label has no
  ASCII letters or digits to build a company key from. The schema rejects NUL and
  lone surrogates in any stored text (including `sourceUrl`) and anywhere in
  `sourceData`. Postgres can't store NUL, and stores a lone surrogate as U+FFFD,
  so a stored ID would no longer equal the listing's and every later run would
  fail its identity check.
- Locations: "A or B" splits only when both sides are "City, ST" places, so
  "US or Canada (Remote)" stays one `remote_us` location.
- No locations, or unparsed text, keeps the job with an `unknown` location.

## tRPC/API behavior

No procedures. `ingestJobSnapshot` returns:

```
{ created, updated, rejected: Record<reason, number>, deactivated, baselined }
```

## Validation

Add `careerJobSourceSnapshotSchema` and its inferred type to
`packages/validators/src/job-board.ts`. The fields are the ones agreed in #633:
`source`, `fetchedAt`, `complete`, `inventory`, and `listings[]` with optional
`track`, `postedAt`, `description`, and `compensation`. Listings are strict (an
unknown field rejects that listing). A description longer than 20,000
characters is truncated, not rejected (never splitting an emoji). `postedAt`
and `fetchedAt` must fall between 2000 and 2100: a misparsed feed date would
otherwise fail the insert, or push `lastSeenAt` past every later run.

## Data / migration / compatibility

No schema change. Uses the 0065 tables as merged. #670 also writes to
`utils/job-board/` with different file names.

Rollout: nothing calls ingestion until #652 (adapters) and #653 (polling) wire
it in, and nothing posts until #654 claims `pending` rows. Each source's first
successful run is the silent baseline, so enabling a source never floods
Discord.

Rollback / repair: ingestion has no flag of its own; turning off a source's
polling (#653) stops it. A bad or empty `full` snapshot closes that source's
observations and deactivates jobs no other source still sees. The next correct
full run reopens them (see "A job that reappears") without reposting, since
delivery state is left as it was. No manual data repair is needed unless a
source stays broken, in which case disable it until its adapter is fixed.

A bad first run needs no repair either. An empty or all-rejected first full
snapshot doesn't set `baselineCompletedAt` (step 7), so the corrected run is
still the silent baseline. Tradeoff: a full board that really is empty stays
unbaselined until its first non-empty run, and the postings in that run are
not announced. If a source is ever baselined by mistake, disable its polling,
set `JobSource.baselineCompletedAt` back to null, then re-enable it.

## Discord integration

None. #654 claims `pending` rows.

## Configurability review

The channel for each track comes from DiscordConfig through the caller. Sources
are rows, not code constants. Category regexes and aggregator hosts are
code-owned rules, like upstream.

## React / frontend constraints

None.

## Testing / verification strategy

- Unit tests (no database) for normalize, classify, and locations, with fixtures
  for each source type.
- Database tests through `provisionDisposableDatabase` cover the ingest flow and
  are skipped when no loopback DB is available.

## Open questions

- Resolved 2026-11-19: upstream's recent catch-up of baseline jobs is not ported.

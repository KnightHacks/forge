# Career job ingestion Test Cases

Status: Draft, awaiting human review

## Scope

The rules and ingest flow in `@forge/api` `utils/job-board`.

## Test placement plan

- `packages/api/src/tests/job-board/ingestion-rules.test.ts` covers the pure
  rules, with no database.
- `packages/api/src/tests/integration/job-board-ingest.test.ts` covers the
  ingest flow against a disposable PostgreSQL database.

## Test cases

| ID     | Setup                                                                                                                                                | Action                 | Expected                                                                                                          |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------- |
| TC-001 | Apply URLs from Greenhouse (`gh_jid`, path), Lever, Ashby and Workday                                                                                | Build identity keys    | Each yields its `ats:` key first, then `url:` and `source:`                                                       |
| TC-002 | URL with `utm_*`, `ref` and a trailing `/apply`                                                                                                      | Clean it               | Tracking parameters and `/apply` are removed and the host is lowercased                                           |
| TC-003 | Title "Software Engineer Intern", no adapter track                                                                                                   | Classify track         | `internship`                                                                                                      |
| TC-004 | "New Grad SWE" / "Senior Software Engineer"                                                                                                          | Classify track         | `new_grad` / rejected                                                                                             |
| TC-005 | Adapter track given                                                                                                                                  | Classify track         | The adapter's track wins                                                                                          |
| TC-006 | Titles for each category                                                                                                                             | Classify category      | Matches the upstream rules, with unknown roles going to `other`                                                   |
| TC-007 | "Orlando, FL", "Florida", "Remote - US", "Seattle, Washington, United States", "Remote"                                                              | Parse locations        | City (with state and cityKey), state, `remote_us`, city, and `unknown`                                            |
| TC-008 | "London, UK" alone; "London, UK" + "Austin, TX"                                                                                                      | Check U.S. scope       | Rejected `non_us` / kept                                                                                          |
| TC-009 | Same Greenhouse job from a GitHub feed (`?gh_jid=123` link) and the Greenhouse board (`/jobs/123`)                                                   | Ingest both            | One Job keyed `ats:greenhouse:123`, with two observations                                                         |
| TC-010 | Same snapshot ingested twice                                                                                                                         | Ingest                 | Second run: 0 created, every field but `lastSeenAt` unchanged                                                     |
| TC-011 | New source                                                                                                                                           | First ingest           | All jobs `suppressed`, `baselineCompletedAt` set                                                                  |
| TC-012 | Baselined source, internship channel set                                                                                                             | New internship listing | `pending`, with `deliveryTrack` and channel set                                                                   |
| TC-013 | Baselined source, no new-grad channel                                                                                                                | New new-grad listing   | `suppressed`                                                                                                      |
| TC-014 | Full inventory missing a listing                                                                                                                     | Ingest                 | Observation and job closed; after reopening they can close again                                                  |
| TC-015 | Rolling feed missing a listing                                                                                                                       | Ingest                 | Job stays active                                                                                                  |
| TC-016 | Inactive `sent` job (with receipt) reappears                                                                                                         | Ingest                 | Active again, observation open, still `sent` with the same receipt                                                |
| TC-017 | Existing internship job, new source says `new_grad`                                                                                                  | Ingest                 | Track stays `internship`                                                                                          |
| TC-018 | Aggregator URL first, employer URL later                                                                                                             | Ingest                 | `applyUrl` becomes the employer's link                                                                            |
| TC-019 | Approved Company whose alias matches                                                                                                                 | Ingest                 | `companyId` set, no Company inserted                                                                              |
| TC-020 | Job also listed by a second source; the full source drops it                                                                                         | Ingest                 | Job stays active                                                                                                  |
| TC-021 | Snapshot with listings rejected for each reason plus one valid                                                                                       | Ingest                 | Counts per reason; the valid listing is created                                                                   |
| TC-022 | Run fetched before a newer run closed the job                                                                                                        | Ingest stale run       | Job and observation stay closed                                                                                   |
| TC-023 | Richer source stored description/compensation; sparse feed re-sees job                                                                               | Ingest                 | Stored values kept                                                                                                |
| TC-024 | Two listings with the same careers landing-page URL                                                                                                  | Ingest                 | Two jobs                                                                                                          |
| TC-025 | "ON-SITE - Austin, TX", "London, KY", "Mexico, MO", "Austin, TX or Toronto, ON"                                                                      | Check U.S. scope       | All kept; "Toronto, ON", "London, UK" foreign                                                                     |
| TC-026 | Company label with no ASCII; 120+ character name                                                                                                     | Build company key      | Rejected `invalid_listing`; key passes `companyKeySchema`                                                         |
| TC-027 | `"constructor"`; `notgreenhouse.io/acme/jobs/search`; `/careers/2026`; `?department_id=4`; `#/jobs/42`; `#//jobs/42`                                 | Parse / build keys     | `unknown`; no ATS key; no URL key; no URL key; hash route kept and keyed; cleaned to `#/jobs/42` without throwing |
| TC-028 | "Austin, TX or Toronto, ON" and "Portland, OR"                                                                                                       | Parse locations        | Austin and Portland cities; Toronto dropped as foreign                                                            |
| TC-029 | Listing with NUL or a lone surrogate (half an emoji) in a text field or `sourceData`                                                                 | Validate               | Rejected as `invalid_listing`                                                                                     |
| TC-030 | A t20 run closes a job after B closed at t40; B's t30 replay, then a t50 sighting                                                                    | Ingest                 | Stays closed after the replay; reopens at t50                                                                     |
| TC-031 | Older snapshot replays an observation                                                                                                                | Ingest                 | Newer `sourceData` kept                                                                                           |
| TC-032 | Unlinked "Acme" job later listed as approved company "Beta"                                                                                          | Ingest                 | `companyId` stays null                                                                                            |
| TC-033 | Workable `/j/AB12CD34EF`, BambooHR `/careers/123`, iCIMS `/jobs/1234/title/job`, `/jobs/page-2`                                                      | Build keys             | URL key for the postings; none for the page                                                                       |
| TC-034 | "US or Canada (Remote)"; "Salem, OR or Portland, OR"                                                                                                 | Parse locations        | One `remote_us`; two Oregon cities                                                                                |
| TC-035 | Two first runs of one new source at once                                                                                                             | Ingest concurrently    | Exactly one reports `baselined`                                                                                   |
| TC-036 | Workday `wd5.myworkdaysite.com/recruiting/acme/...` and `/recruiting/beta/...` with the same requisition; `wd5.myworkdayjobs.com/...` with no tenant | Build keys             | `ats:workday:acme:…` and `ats:workday:beta:…`; no Workday key                                                     |
| TC-037 | Job closed at t40; a delayed t30 run of a source whose observation closed at t10                                                                     | Ingest stale run       | The observation reopens, the job stays closed                                                                     |
| TC-038 | Two full sources drop their shared job at the same time                                                                                              | Ingest concurrently    | The job closes, reported once                                                                                     |
| TC-039 | Two listings with different external IDs share `https://acme.com/jobs/Remote%20Only`                                                                 | Ingest                 | Two jobs: the `20` of `%20` is not a posting ID                                                                   |
| TC-040 | `REMOTE IN CANADA`, `Tbilisi, Georgia`, `Remote in Canada, Washington hours`; also `Indianapolis, IN`, `Austin TX`, `Remote (CA)`, `Remote - TX`     | Prepare listing        | The first three are `non_us`; the rest stay U.S. (`Remote (CA)` and `Remote - TX` are `remote_us`)               |

## Negative / regression cases

| ID         | Setup                                       | Expected                   |
| ---------- | ------------------------------------------- | -------------------------- |
| TC-NEG-001 | `complete: false`                           | Rejected before any write  |
| TC-NEG-002 | Four concurrent ingests of one identity     | One Job created, 3 updated |
| TC-NEG-003 | Invalid listing (non-http URL, blank title) | Fails validation           |
| TC-NEG-004 | Destination that isn't a Discord ID         | Rejected before any write  |

## Open questions

- None.

# Career Specification

## Purpose

Members [discover jobs](../../../docs/decisions/career-listings.md) in Discord and Blade, track applications and [find peers](../../../docs/decisions/career-peers.md) preparing for the same interviews.

[Sprint 04](https://github.com/KnightHacks/forge/issues/633) includes source adapters, application tracking, private notes and alert preferences. Verify scheduled delivery separately from saving a preference. The proposed Guild employer lookup remains future work.

## Requirements

### Requirement: CAREER-001 Keep one listing per opening

Forge SHALL combine observations of the same job from multiple sources. Cron SHALL import a new source’s existing listings silently and announce each new opening at most once in the configured Discord channel.

#### Scenario: CAREER-001-S1 A second board lists the same internship

- GIVEN Cron has announced a new internship
- WHEN another source reports the same opening
- THEN Blade shows one listing and Cron sends no duplicate announcement

#### Scenario: CAREER-001-S2 A worker loses its source lease during a poll

- GIVEN a scheduled worker is fetching a source and its lease expires
- WHEN a second worker claims the source before the first worker writes its snapshot
- THEN the first worker cannot change listings, observations, or the source baseline

### Requirement: CAREER-002 Preserve application history when a listing closes

Blade SHALL let signed-in Members search internships and new graduate jobs by company, location, category and date. Closed jobs SHALL leave default search results and remain available on existing applications.

#### Scenario: CAREER-002-S1 A company stops accepting applications

- GIVEN a Member has an interview scheduled
- WHEN the company closes the listing
- THEN the Member can still update their interview progress in Blade

#### Scenario: CAREER-002-S2 A source provides a posting date

- GIVEN a source reports a usable posting date for an opening
- WHEN Cron imports the opening or sees it again after a dateless import
- THEN Blade can find the opening using the company posting date filter

#### Scenario: CAREER-002-S3 A source returns a partially readable list

- GIVEN a source returns readable openings alongside rows that may hide valid openings
- WHEN Cron imports the readable openings
- THEN Forge retains unseen observations and defers an unfinished silent baseline until a usable run without lossy skips

#### Scenario: CAREER-002-S4 Workday asks Cron to slow down

- GIVEN several Workday boards are due for polling
- WHEN Workday returns a rate limit response
- THEN Cron pauses further Workday polls and continues processing other providers
- AND the failed board cannot be claimed by another worker before its persisted retry time, which honors the provider's full Retry-After delay

#### Scenario: CAREER-002-S5 A board is retired from the Career catalog

- GIVEN a board has open observations and some of its jobs also appear on another board
- WHEN the catalog marks that board retired and Cron runs
- THEN Forge disables polling for the retired board and closes its observations
- AND jobs with another open observation stay active while closed jobs remain available on existing applications

#### Scenario: CAREER-002-S6 A source finishes after the scheduled tick begins

- GIVEN Cron claims a source with the default 15-minute interval
- WHEN the poll succeeds or fails
- THEN the next 15-minute tick can claim the source even if it starts a few seconds early, unless a provider retry delay is still in effect
- AND Cron measures any provider retry delay from the failure time

### Requirement: CAREER-003 Keep interview progress under Member control

Blade SHALL let Members update their stage, interview round and notes. A saved bookmark SHALL stay hidden from peers. Other stages default to visibility among signed-in Members. Blade SHALL exclude private applications and personal notes from community views. A company’s count of Members who interviewed SHALL include each Member once, starting from a recruiter screen, and SHALL keep Members later rejected or withdrawn. Moving an application back to applied SHALL undo an earlier interview stage.

#### Scenario: CAREER-003-S1 Two Members prepare for the same interview

- GIVEN a Member shares their interview stage and writes personal notes
- WHEN another Member searches by company, role and stage
- THEN the result shows the first Member’s stage and omits their notes

#### Scenario: CAREER-003-S2 A Member makes an application private

- GIVEN an application appears in community results
- WHEN its owner makes it private
- THEN other Members can no longer find it through the listing, company or People in process views
- AND the owner can still track it

#### Scenario: CAREER-003-S3 A Member is rejected after interviewing

- GIVEN a Member shares applications for two jobs at one company and interviewed for both
- WHEN the company rejects them and another Member browses companies
- THEN the company still counts that Member once
- AND a Member rejected before any interview is not counted

### Requirement: CAREER-004 Let Members choose Discord alerts

Members SHALL be able to subscribe to company or location alerts independently of daily digests for each job track. Cron SHALL mention a Member at most once per listing even when several preferences match.

#### Scenario: CAREER-004-S1 A local internship matches two preferences

- GIVEN a Member follows an employer and a city for internships and has disabled daily digests
- WHEN that employer posts an internship in that city
- THEN Cron mentions the Member once and leaves their digest preference unchanged

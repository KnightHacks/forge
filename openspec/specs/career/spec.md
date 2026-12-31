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

#### Scenario: CAREER-001-S3 Two feeds link the same requisition differently

- GIVEN Forge imported a job silently from one feed
- WHEN a second feed lists it under another link
- THEN Forge keeps one listing if both links carry the same employer requisition ID
- AND otherwise Cron posts nothing when the company, track, title and state match an open job that a source listed in the last 30 days
- AND a job with no known state matches any state
- AND two internships that name different seasons never match

#### Scenario: CAREER-001-S4 Cron starts reading more of a board

- GIVEN Cron already imported the newest page of a large board
- WHEN a release makes it search the whole board for student roles
- THEN Cron imports the older openings silently and announces only the ones that appear later
- AND a post already queued for one of the board's jobs still goes out

### Requirement: CAREER-002 Preserve application history when a listing closes

Blade SHALL let signed-in Members search internships and new graduate jobs by company, location, category and date. Closed jobs SHALL leave default search results and remain available on existing applications. A source's copy of a job SHALL stop counting once its posting date is more than 365 days old. Copies without a posting date still count.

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

#### Scenario: CAREER-002-S7 A source gives a date without a time

- GIVEN a source dates an opening December 30 with no time
- WHEN Discord and Blade show its posted date
- THEN both show December 30 in Eastern time

#### Scenario: CAREER-002-S8 A source lists jobs outside the U.S.

- GIVEN a source lists one opening in Tokyo and another in Tokyo and Austin
- WHEN Cron imports them
- THEN Forge skips the first and lists the second in Austin only

#### Scenario: CAREER-002-S9 An abandoned board still lists an old job

- GIVEN a board lists a job it posted more than 365 days ago
- WHEN Cron polls the board or checks the copies it already saved
- THEN Cron doesn't import the job as a new listing and closes any copy it saved, even if the board later stops giving a date
- AND the job closes only when no source has an open copy within the limit

#### Scenario: CAREER-002-S10 Two sources disagree on a job's posting date

- GIVEN two sources list the same job and only one gives a date past the limit
- WHEN Cron closes that source's copy
- THEN the job stays open with the posting date from a copy that still counts, or without a date if that copy has none
- AND the same applies when a source withdraws its copy or its board is retired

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

#### Scenario: CAREER-004-S2 Members follow or leave while Cron retries the pings

- GIVEN Cron posted a job and some of its pings before a send failed
- WHEN a Member follows or leaves the employer before the retry
- THEN Cron pings only the current followers that no earlier message mentioned

### Requirement: CAREER-005 Post each new opening once, even after a failure

Cron SHALL [post each new opening](../../../docs/decisions/career-delivery.md) in its track’s Discord channel with its company, location, track, category, posted date, Blade logo if any, and an internship’s cycle. A timeout, outage or crash SHALL NOT duplicate a message that reached Discord. Cron SHALL skip an opening that closed, is over 48 hours old, or repeats a company, track and title posted in the last 30 days or already listed, unless both internships name different seasons.

#### Scenario: CAREER-005-S1 Discord accepts a post but the reply is lost

- GIVEN Cron sent an internship post and lost Discord’s reply
- WHEN the next cycle retries the job
- THEN Cron finds the post in the channel and records it without posting again

#### Scenario: CAREER-005-S3 Discord accepts the last allowed attempt but the reply is lost

- GIVEN Cron has used every attempt and lost Discord’s reply to the last one
- WHEN the next cycle reaches the job
- THEN Cron finds the post in the channel and records it as sent instead of uncertain

#### Scenario: CAREER-005-S2 A company closes a job before it is posted

- GIVEN a new opening is waiting to be posted
- WHEN its source reports it closed
- THEN Cron posts nothing for it

### Requirement: CAREER-006 Send one daily brief per track

At 4 PM Eastern, Cron SHALL send one brief to each track that had new posts that day. The brief SHALL ping the track’s digest role and link each role to its post. The internship brief SHALL list roles under every season. The new graduate brief SHALL group roles by category.

#### Scenario: CAREER-006-S1 Internships from one season and one unknown season

- GIVEN Cron posted a Summer 2027 internship and an internship with no stated season that day
- WHEN 4 PM Eastern passes
- THEN one internship brief lists the first under Summer and the second under Season not listed
- AND Winter, Spring and Fall show that they have no roles

#### Scenario: CAREER-006-S2 A quiet day

- GIVEN Cron posted no new graduate jobs since the last brief
- WHEN 4 PM Eastern passes
- THEN Cron sends no new graduate brief

### Requirement: CAREER-007 Keep development runs out of the Career channels

Outside production, Cron SHALL post only to Career channels that have a development ID and SHALL mention no one.

#### Scenario: CAREER-007-S1 A contributor runs Cron locally

- GIVEN neither Career channel has a development ID
- WHEN Cron runs outside production
- THEN Cron posts nothing to Discord

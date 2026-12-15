# Career Discord Delivery Spec

Status: Draft, decisions from the #654 owner, awaiting lead review

## User-facing purpose

Members who follow jobs in Discord keep getting what CS Job Poster gave them:
a post for each new internship or new-grad job, a daily brief, and a ping
when a job matches their saved company or location alerts. Nothing is posted
twice, and a crash or Discord outage doesn't lose or repeat posts.

## Users / actors

- Members reading the Career channels in Discord.
- Members with alert preferences or digest opt-ins saved in Blade (#656).
- Officers who set the channels and digest roles in Blade (#648).
- The cron worker, using the existing bot token.

## User-visible interface

- **Job post:** an embed in the track's channel with the title (linking to
  the application), company, track, locations and posted date. Matched
  members are pinged in the message text. Past 80 members, the remaining
  pings go in short follow-up messages under it.
- **Daily brief:** at 4 PM Eastern, one embed per track in that track's
  channel: the number of new roles since the last brief, up to 12 of them
  linked to their posts, and "+ N more". It pings the track's digest role.
  No brief is posted when no jobs were posted that day.
- Outside production, posts and briefs still go out but ping nobody.

## Scope

### In scope

- Immediate job posts, follow-up pings, daily briefs and the digest role
  ping.
- Duplicate-safe sending and recovery after timeouts, crashes and retries.
- Skipping jobs that closed before posting, jobs over 48 hours old, and a
  repeat of a job with the same company, track and title posted in the
  last 30 days.

### Out of scope

- Category threads and slash commands (dropped by #633).
- Source health messages (#653).
- Any schema change.

## Acceptance criteria

- Each job is posted at most once, and each matching member is pinged once.
- A timeout, 5xx or crash mid-send never produces a second copy of a message
  that already reached the channel.
- A brief goes out once per track per day.
- Nothing pings anyone outside production.

## Open questions

- The lead has to approve the company + title repeat check.
- Officers have to confirm the digest roles are separate and carry no
  permissions before role pings go live (#650 status).

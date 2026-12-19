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

- **Job post:** an embed in the track's channel in CS Job Poster's layout:
  blurple, the title linking to the application, "Apply here", Company ·
  Location · Track on one row, a Highlights field with the category's emoji,
  the posted date (`2026-12-19`, Eastern) and the source in the footer. Logos
  and the hiring cycle are deferred to a follow-up issue. Matched
  members are pinged on the post itself (above the embed) when there are 9 or
  fewer. With 10 or more, the post is the embed alone and the pings follow in
  their own messages under it, 80 per message, so the post stays readable.
- **Daily brief:** at 4 PM Eastern, one embed per track in that track's
  channel, headed "# Daily Brief" (a Markdown heading, larger than an embed title). It shows the track ("💼 Internship" or "🎓 New
  Grad"), then 📅 and the date, then after a blank line the count ("**3** New
  Internship roles since the last brief!"), then up to 12 of them numbered in bold
  (**1.**–**12.**) and linked to their posts, and "+ N more", with an image in the top
  right. It pings the track's digest role.
  No brief is posted when no jobs were posted that day.
- Outside production, posts and briefs only go to Career channels that have a
  development ID set, and ping nobody. With no development ID, nothing is
  sent, because the setting would otherwise fall back to the real channel.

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
- Nothing pings anyone outside production, except the preview script, which
  pings the testers and test role it's given.

## Open questions

- The lead has to approve the company + title repeat check.
- Officers have to confirm the digest roles are separate and carry no
  permissions before role pings go live (#650 status).

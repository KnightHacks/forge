---
id: DEC-CAREER-DELIVERY
---

# Recover Career posts from the Discord channel

Discord can accept a post after Cron loses the reply. A blind retry would post the job twice, and giving up would lose it.

Before retrying, Cron looks through its own recent messages in the channel for the job’s post, by its link and title, or for the brief, by its track and day. A post whose pings follow in separate messages also shows a ref code that ties those messages to it. Forge stores no record of each message sent, so the bot must keep Read Message History in both Career channels. Without it, a lost reply can become a duplicate post.

Recovery pings only the current followers that the messages already in the channel don't mention. A send still waiting near the end of its lease is cancelled before the lease runs out. A request Discord already received can still land after another worker takes over; its nonce stops a second copy only within Discord's window of a few minutes.

Work out an internship’s hiring cycle when its post is built instead of saving it. Saving it on the job would let Members filter or set alerts by cycle.

Show the logo officers uploaded in Blade, and the Knight Hacks logo otherwise. A logo service would cover more companies, but it needs an API key and receives every company name.

[Job posts and daily briefs](../../openspec/specs/career/spec.md) · [Development server](discord-development.md)

Global · [DEC-GLOBAL-CONFIGURATION](global-configuration.md)

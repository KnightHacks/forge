---
id: DEC-HACKER-IDENTITY
---

# Keep the profile current and preserve each Hackathon’s history

Sam applied while attending Valencia. A year later, Sam transfers to UCF. The next application should start with UCF. Last year’s school breakdown should still count Sam at Valencia.

Forge keeps one `HackerProfile` per User who has applied. Each application points to a revision of that profile. Several applications can share a revision.

When a Hacker or officer changes a profile field, Blade saves a new revision and records who made the change. Applications follow the new revision until their Hackathon starts. Denied and withdrawn applications keep their existing revision. A Hacker may still replace or remove the résumé on an eligible application until the event ends. The other fields stay frozen. VIP, survey answers and first-time status belong to each application.

The old `Hacker` table held a second copy of the same contact details. An officer could fix an email there and lose the correction on the next portal save. Both editors now use the [same revision logic](../../packages/api/src/hacker-portal/profile.ts).

Use the [application’s revision](../DATABASE-USAGE.md#one-hacker-two-applications) for rosters, mail and analytics. Use the current profile to prefill a new application.

[Application rules](../../openspec/specs/hacker-applications/spec.md)

Global · [DEC-GLOBAL-HISTORY](global-history.md)

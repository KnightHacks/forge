---
id: DEC-HACKER-PORTAL
---

# Keep Hacker history across yearly sites

When each year's Hackathon site had its own database, a returning Hacker's applications lived in separate systems. Keeping that history meant maintaining data from retired sites.

Blade outlives the yearly sites. It owns participant accounts, applications and attendance. A returning Hacker can reuse an account and profile. Organizers can follow participation across years and distinguish returning Hackers from first-time applicants.

Each year’s site developers own the theme, pages and interactions. The [Hacker SDK](../../packages/hacker-sdk) supplies participant actions through a registered portal and a small server adapter. Organizers can retire a site without taking the application history offline.

For example, change the confirmation button in the yearly app. Change the capacity check in [Blade's participant service](../../packages/api/src/hacker-portal/mutations.ts).

[Returning Hackers](../../openspec/specs/hacker-applications/spec.md)

Global · [DEC-GLOBAL-HISTORY](global-history.md)

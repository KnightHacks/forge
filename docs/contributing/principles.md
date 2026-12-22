# Forge principles

## Global decisions

Read all five decisions before implementation. Follow the links in each decision for examples.

1. [DEC-GLOBAL-HISTORY](../decisions/global-history.md) · Why Blade exists
2. [DEC-GLOBAL-CONFIGURATION](../decisions/global-configuration.md) · Let each year’s leadership configure Blade
3. [DEC-GLOBAL-OVERRIDES](../decisions/global-overrides.md) · Make routine work easy and exceptions deliberate
4. [DEC-GLOBAL-JUDGMENT](../decisions/global-judgment.md) · Give people the evidence to make the call
5. [DEC-GLOBAL-COMMUNITY](../decisions/global-community.md) · Make it easy for Members to meet

## Where should a change go?

Start with the app where you saw the problem. Follow the data back to the code that decides the behavior.

### Example: a Club event appears on the homepage

The Club site asks Blade for a list of public events. An event can appear on the public site even if check-in requires dues.

| What needs to change?                     | Start here                                                                                         |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------- |
| The wording on the dues badge             | [Club badge component](../../apps/club/src/app/_components/club-event-access-badge.tsx)            |
| How the Club site reads a date from Blade | [Club event loader](../../apps/club/src/app/_lib/club-events.ts)                                   |
| Which fields Blade returns                | [Event router](../../packages/api/src/routers/event.ts), `getPublicClubEvents`                     |
| Which events the public can see           | [Event visibility rules](../../packages/api/src/utils/events/discovery.ts), `listPublicClubEvents` |

If a private event appears, inspect the response from Blade. Hiding the card in React still sends the event to the browser. Check the [event discovery tests](../../packages/api/src/tests/events/discovery.test.ts) for the cases that must stay private.

### Apply the same boundaries elsewhere

- Keep a component in its app while it depends on that app’s data. Move reusable controls into [the UI package](../../packages/ui) when another app needs them.
- Enforce permissions in [the API](../../packages/api). Check the action and the specific record. A Member’s ability to view an event does not establish permission to edit it.
- Change [the database schema](../../packages/db/src/schemas) when the stored data or its constraints must change. A new view of existing data may only need a query.

Use [repository conventions](../REPO-CONVENTIONS.md) for file placement and imports.

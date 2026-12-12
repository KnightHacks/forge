# Blade Career implementation

The Blade route uses the existing member dashboard session and profile gate.
Keep the active view and community filters in the URL. The Career page reads
the current member's tracker or community results through the server tRPC
client. Interactive job search and application mutations use the client tRPC
API, then refresh the server-rendered list after successful mutations.

Application edits send only fields changed since the member opened the editor.
The picker pages through active listings. Closing a dialog returns to its
tracker history entry, or removes the selection from a direct link. Community
company search accepts partial names and keeps the existing exact company-key
API filter for callers that select a specific company.

Use the existing job-board input contracts, stage and visibility constants,
and server-side ownership and community projection. Alert settings depend on
the six member-facing procedures in #677. The dialog loads its own alerts and
digest choices on open. Alert writes refresh the alert list. Each digest switch
refreshes the digest choices and tells the member when saving succeeded but
Discord role sync was unavailable. The alert list API resolves display labels
using the existing city catalog and company directory. The shared alert
matcher checks both the listing's original company key and the normalized
name of its linked approved company, so a source alias can trigger a saved
directory preference. The existing Discord
Config owns officer settings.

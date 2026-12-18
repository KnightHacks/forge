# Blade Career implementation

The Blade route uses the existing member dashboard session and profile gate.
Keep the active view and community filters in the URL. The Career page reads
the current member's tracker or community results through the server tRPC
client. Interactive job search and application mutations use the client tRPC
API, then refresh the server-rendered list after successful mutations.

Application edits send only fields changed since the member opened the editor.
The editor locks the submitted fields until the request finishes. When a
member uses Back during a write, its response refreshes the tracker without
closing a newer dialog. If another tab deleted the application, the editor
keeps the notes available to copy until dismissal and then refreshes the list.
The picker pages through active listings. Closing a dialog returns to its
tracker history entry, or removes the selection from a direct link. Community
company search accepts partial names and keeps the existing exact company-key
API filter for callers that select a specific company. The community view
validates URL fields independently and ignores the private Saved stage.

Use the existing job-board input contracts, stage and visibility constants,
and server-side ownership and community projection. Alert settings depend on
the six member-facing procedures in #677. The dialog loads its own alerts and
digest choices on open. Alert writes refresh the alert list. Each digest switch
refreshes the digest choices and tells the member when saving succeeded but
Discord role sync was unavailable, even if the dialog has closed. The alert
list identifies custom text rules and distinguishes same-name places within
a state by Census key. City search ranks exact city and state matches first.
The shared alert matcher checks the listing's original company key and the
normalized name of its linked approved company. It follows directory merges
and stops on cycles. The existing Discord Config owns officer settings.

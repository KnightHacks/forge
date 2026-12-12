# Blade Career status

Issue [#656](https://github.com/KnightHacks/forge/issues/656). Explore Jobs is
[#655](https://github.com/KnightHacks/forge/issues/655).

- [x] Build the Career route, dashboard links, tracker, and community view.
- [x] Verify saving, editing, removal, visibility, and URL state with two test
      members. Capture the desktop tracker, mobile editor, and mobile community view.
- [x] Add Ping Preferences on a local branch based on
      [#677](https://github.com/KnightHacks/forge/pull/677).
- [x] Verify preference persistence and capture the tracker, community view,
      and Ping Preferences on desktop and mobile.
- [ ] Bring the feature onto upstream main once #677 merges and attach the
      screenshots to the PR. Officer settings evidence is available in #665.

The application API [#670](https://github.com/KnightHacks/forge/pull/670),
officer settings [#665](https://github.com/KnightHacks/forge/pull/665), and
alert services [#673](https://github.com/KnightHacks/forge/pull/673) are merged.
The tracker uses the merged visibility defaults and the community view uses
the server's privacy filters. Company search accepts part of the listing name,
including companies without a separate directory entry.

## Validation

- Blade typecheck, changed-file formatting and React analysis passed. Targeted
  lint had no errors and reported the existing dashboard size warnings.
- 53 dashboard, navigation and officer console tests passed.
- Six job-board API tests passed against disposable PostgreSQL.
- The Career Playwright test passed on desktop and at mobile widths, using a
  seeded listing and separate owner and viewer accounts.

## Navigation pass

- Make the active Career view clear and keep Edit alongside the listing on
  narrow screens.
- Keep community filters collapsed on smaller screens and retain the active
  filter count after applying them.
- Show recent active listings when opening the save dialog.

## Ping Preferences

- The dialog searches for a company or U.S. city, accepts Other and U.S. remote
  targets, and lets members add, edit, or remove an alert per job track.
- Each digest switch saves independently. Blade shows when the choice saved
  and Discord role sync was unavailable.
- Saved city labels resolve through the API's city catalog. Company labels
  use directory entries already accessible to the caller.
- Both Career Playwright flows and 25 targeted job-board API tests passed.
  The browser test covers known labels and custom targets across reloads,
  removal, independent digest switches, and the Discord sync failure state.

## Review fixes

- The editor sends only changed fields. A two-tab browser test preserves a
  newer round and privacy choice when the older tab saves a note.
- Members can page through matching listings, reset to page one with a new
  search, and use Back after closing or saving. A direct dialog link closes
  onto the tracker. Desktop and 320px screenshots cover the second page.
- Community filters match partial company names. Existing callers can still
  filter by an exact key. Company pings match the listing key and the name of
  its linked approved company.
- Three Career browser tests, 30 job-board API tests, and 32 job-board
  validator tests passed.

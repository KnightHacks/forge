# Company watchlist provenance

`company-watchlist-seed.csv` is the 831-row catalog supplied by the Forge
maintainer from Knight Hacks' CS Job Poster repository for this authorized
in-club port. The project is coordinating with the original creator. The cron
adapter reads only the company name, career URL, tier, and active columns.

The catalog currently produces 621 unique boards supported by the ten direct
ATS adapters. Inactive rows, duplicate boards, and URLs for unsupported
providers are excluded. Curated adapter boards are retained as fallbacks.

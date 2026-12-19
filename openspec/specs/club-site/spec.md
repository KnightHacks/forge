# Club Website Specification

## Purpose

The [Club website](../../../docs/decisions/club-site.md) introduces Knight Hacks to prospective Members and sponsors throughout the year.

## Requirements

### Requirement: CLUB-SITE-001 Explore Knight Hacks before joining

The Club site SHALL let visitors explore Club programs, events and Hackathon history without signing in. It SHALL offer separate links to join Discord and sign up through Blade.

#### Scenario: CLUB-SITE-001-S1 A student visits between Hackathons

- GIVEN a visitor has no Forge account
- WHEN they explore the Club site
- THEN they can read about programs such as Kickstart and Project Launch, browse events and see past Hackathons
- AND they can choose whether to join Discord or open Blade to sign up

### Requirement: CLUB-SITE-002 Connect prospective sponsors with the Club

The Club site SHALL feature sponsors and partners and direct prospective sponsors to Blade’s sponsorship page.

#### Scenario: CLUB-SITE-002-S1 A visitor wants to sponsor Knight Hacks

- GIVEN a visitor is on the Sponsors page
- WHEN they choose Become a Sponsor
- THEN the site opens the sponsorship page in Blade

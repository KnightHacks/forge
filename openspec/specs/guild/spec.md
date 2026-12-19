# Guild Specification

## Purpose

Current Members use Guild to meet each other, alumni revisit the Club community and prospective sponsors look for talent. Guild displays the public parts of a [Member profile](../club-membership/spec.md) managed in Blade. Anyone can browse the directory.

## Requirements

### Requirement: GUILD-001 Let Members choose what appears in Guild

Blade SHALL start signup with [profile and résumé visibility](../../../docs/decisions/guild-visibility.md) enabled. Members SHALL be able to change either preference at signup or later in Blade. Guild SHALL require a visible profile for directory listings and profile pages. Issuing a résumé link also requires a visible, uploaded résumé.

#### Scenario: GUILD-001-S1 A Member welcomes introductions but keeps their résumé private

- GIVEN a new Member uploads a résumé and turns off only résumé visibility
- WHEN a visitor browses Guild without signing in
- THEN the visitor can find the profile and Guild offers no résumé preview or download

#### Scenario: GUILD-001-S2 A Member hides a previously public profile

- GIVEN a Member shared their profile link and later disabled profile visibility
- WHEN a visitor searches the directory or follows the saved profile link
- THEN neither path shows the profile and Guild issues no new résumé link
- AND the Member keeps their Club membership

### Requirement: GUILD-002 Rotate equally complete profiles

When visitors browse without a search term, Guild SHALL [rank fuller profiles first](../../../docs/decisions/guild-discovery.md). Give equal weight to a photo, tagline, bio, company and at least one social or website link. Shuffle ties on each fresh page load and keep that order while loading more results. Rank text searches by relevance.

#### Scenario: GUILD-002-S1 A visitor loads more profiles

- GIVEN the directory contains more equally complete profiles than fit on the first page
- WHEN a visitor selects Load more without changing filters or reloading
- THEN the next results continue the same order without repeating profiles

### Requirement: GUILD-003 Review new employers before listing them

Blade SHALL let a Member save a job at a [new employer](../../../docs/decisions/guild-companies.md) while its name awaits review. Guild SHALL include only approved companies with publicly visible employment in its company directory.

#### Scenario: GUILD-003-S1 A Member adds their first internship

- GIVEN the employer is missing from the company directory
- WHEN the Member adds the company and saves the internship
- THEN the Member can edit the internship while the company awaits review
- AND Guild omits the pending company from the directory

### Requirement: GUILD-004 Preserve employment history when merging employers

Blade SHALL let a Team Member with company edit access move a duplicate company’s employment entries to the retained company without changing their visibility. Keep distinct names as aliases up to the alias limit.

#### Scenario: GUILD-004-S1 Two Members use different names for BNY

- GIVEN one Member lists a public job at BNY and another hides a job at Bank of New York Mellon
- WHEN an editor merges Bank of New York Mellon into BNY
- THEN both jobs refer to BNY and the former name is an alias
- AND the hidden job stays out of Guild’s company page and public counts

### Requirement: GUILD-005 Separate public listings from company administration

Guild SHALL require both a public profile and a visible employment entry before listing a Member at a company. Blade SHALL restrict [internal company records](../../../docs/decisions/guild-company-access.md) to Officers and users with READ_COMPANIES or EDIT_COMPANIES. These records include jobs hidden from Guild. Editing requires Officer authority or EDIT_COMPANIES.

#### Scenario: GUILD-005-S1 A Member hides one job

- GIVEN a Member keeps their profile public and hides an internship
- WHEN a Team Member with company read access opens that employer in Blade
- THEN the internship appears in the administrative view and stays off the public company page

#### Scenario: GUILD-005-S2 A Team Member has no company permissions

- GIVEN a Team Member without Officer authority or company permissions
- WHEN they request an employer’s internal roster
- THEN Blade denies the request

### Requirement: GUILD-006 Group Members by the city they choose

The [Guild globe](../../../docs/decisions/guild-discovery.md) SHALL group Members by their selected current city only when both profile and location visibility are on. Without a selected city, Guild SHALL omit the Member from the globe.

#### Scenario: GUILD-006-S1 An alum moves after graduation

- GIVEN an alum studied in Orlando, works remotely for a company in Seattle and chose Atlanta as their current city
- WHEN a visitor opens the globe
- THEN the alum appears only in Atlanta

#### Scenario: GUILD-006-S2 A Member hides their city

- GIVEN a Member keeps their profile public and turns off location visibility
- WHEN a visitor browses Guild
- THEN the Member remains in the directory and disappears from the globe

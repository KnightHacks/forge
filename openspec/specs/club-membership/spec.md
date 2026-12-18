# Club Membership Specification

## Purpose

A User joins the [Club](../../../docs/decisions/club-membership.md) by creating a Member profile. Dues determine access to specific benefits. Members choose which parts of that profile to publish on [Guild](../guild/spec.md).

## Requirements

### Requirement: CLUB-MEMBER-001 Require a Member profile for the Club QR code

Blade SHALL generate the Club QR code on request from the signed-in User’s ID after a Member profile exists. Viewing the code SHALL be independent of dues. The [Club event](../club-events/spec.md) determines eligibility at check-in.

#### Scenario: CLUB-MEMBER-001-S1 A Discord user signs in for the first time

- GIVEN a signed-in User without a Member profile
- WHEN the User requests a Club QR code
- THEN Blade asks them to create a Member profile first

#### Scenario: CLUB-MEMBER-001-S2 A new Member attends a free workshop

- GIVEN a Member has paid no dues
- WHEN they open their QR code on the Member dashboard
- THEN Blade displays the code for the Team Member at the door to scan

### Requirement: CLUB-MEMBER-002 Distinguish graduation from a return to Blade

Guild and Discord SHALL use the saved graduation date independently of [confirmation in Blade](../../../docs/decisions/member-graduation.md). Cron SHALL match the Discord account by its stable user ID even if the Member changes their handle. After the date passes, Blade SHALL ask an unconfirmed Member to confirm graduation or enter a future date before opening the dashboard. Member administration SHALL let authorized users filter graduation and confirmation separately.

#### Scenario: CLUB-MEMBER-002-S1 An alum has yet to return

- GIVEN a Member’s graduation date has passed and they have never confirmed graduation
- WHEN a Team Member with access to the roster filters for graduates
- THEN the Member appears among graduates
- AND adding the confirmed alumni filter excludes them

#### Scenario: CLUB-MEMBER-002-S2 A Member needs another semester

- GIVEN Blade asks a Member whether they graduated
- WHEN the Member moves graduation to a future term
- THEN Blade opens the current Member dashboard and leaves graduation unconfirmed

### Requirement: CLUB-MEMBER-003 Show current opportunities to returning alumni

After confirmation, Blade SHALL show the alumni dashboard with a Club activity recap, career summary, current Officer contacts and the alumni bulletin. The bulletin SHALL show published posts within their publication window in the configured order.

#### Scenario: CLUB-MEMBER-003-S1 An alum wants to help at the Hackathon

- GIVEN a published mentor request and an expired fundraiser
- WHEN a returning Member confirms graduation
- THEN the alumni dashboard shows the mentor request and omits the fundraiser

### Requirement: CLUB-MEMBER-004 Show which academic year a payment covers

Blade SHALL identify the [academic year](../../../docs/decisions/member-dues.md) covered by a dues payment. The academic year starts August 1 UTC. From May 31 through July 31 UTC, Blade SHALL warn Members opening an available payment page that fall dues are approaching and let them continue or return home.

#### Scenario: CLUB-MEMBER-004-S1 A Member considers paying in July

- GIVEN a Member has no prior dues payments and payments are open
- WHEN they open the payment page on July 18
- THEN Blade warns that paying for the current year still leaves fall dues to pay
- AND the Member can return home without paying

#### Scenario: CLUB-MEMBER-004-S2 The academic year changes

- GIVEN a Member has no prior dues payments
- WHEN they open the payment page on August 1 UTC
- THEN Blade offers the new academic year without the late-year warning

### Requirement: CLUB-MEMBER-005 Preserve dues history during early rollover

After explicit confirmation, Blade SHALL mark effective dues payments inactive across the Club and keep their history. Before August 1, Blade SHALL offer the next academic year to a Member with an inactive current-year payment and no active coverage. A first-time payer still sees the current year.

#### Scenario: CLUB-MEMBER-005-S1 Two Members pay after a July rollover

- GIVEN an Officer invalidated active dues in July 2027 and payments are open
- WHEN a Member who paid for 2026–27 and a first-time payer each open checkout before August 1
- THEN Blade offers 2027–28 to the returning payer and 2026–27 to the first-time payer
- AND both see the late-year warning

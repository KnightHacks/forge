# Hackathon Store Specification

## Purpose

Help Hackers decide whether to walk over for merchandise. Show when pickup opens, where to go and whether the item they want is still available. Spending points preserves their [leaderboard standing](../../../docs/decisions/hackathon-leaderboard.md).

## Requirements

### Requirement: HACK-STORE-001 Show the catalog before pickup opens

Checked-in Hackers SHALL see their balance, pickup status and configured location. Organizers can reveal items independently of pickup hours. Closing pickup tells Hackers to wait while Organizers can still record purchases.

#### Scenario: HACK-STORE-001-S1 Plan a visit

- GIVEN Organizers revealed the catalog but pickup is closed
- WHEN a checked-in Hacker looks for a shirt
- THEN they can see the shirt and its price and know to wait before visiting

### Requirement: HACK-STORE-002 Show what a Hacker can redeem

The portal SHALL show sold-out status first, then any points shortfall. For affordable items it shows the remaining quantity when Organizers track stock or **Available** otherwise.

#### Scenario: HACK-STORE-002-S1 The last shirt goes

- GIVEN one shirt remains and two Hackers have enough points
- WHEN Organizers complete the first purchase
- THEN the next catalog refresh shows **Sold out** and Blade rejects another sale

### Requirement: HACK-STORE-003 Record and correct purchases

Blade SHALL require the Hackathon Merch Store grant even for officers. A purchase requires sufficient available points and inventory. Voiding a purchase restores spending power once. Organizers can return stock when the item tracked inventory at purchase and still tracks it.

#### Scenario: HACK-STORE-003-S1 Correct a mistaken sale

- GIVEN Organizers recorded a purchase against the wrong Hacker and kept the item
- WHEN they void the purchase and restock the item
- THEN the Hacker recovers the points and the item returns to inventory

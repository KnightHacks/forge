# Judging Hacker Access Specification

## Purpose

Checked-in Hackers [claim their project](../../../docs/decisions/judging-claims.md) to see [attendance](../../../docs/decisions/judging-attendance.md) and [written feedback](../../../docs/decisions/judging-feedback.md) through the Hacker SDK. Judges can [finish after the team leaves](../../../docs/decisions/judging-evaluation.md). [Ratings stay private](../../../docs/decisions/judging-ratings.md).

| Server result for a scheduled visit, in priority order | Portal label             | Normal team view                                              |
| ------------------------------------------------------ | ------------------------ | ------------------------------------------------------------- |
| At least one complete evaluation                       | Judged                   | Check mark and **View feedback**, even if no comments qualify |
| Only incomplete submissions                            | Judged: Feedback Pending | Check mark, no feedback button                                |
| No result at or after the end                          | Missed appointment       | Warning to respond to organizers                              |
| No result during the slot                              | In progress              | Time and room                                                 |
| No result before the slot                              | Upcoming                 | Time and room                                                 |

Walk-ups show locations and gain a check mark and feedback button after a complete evaluation. Remote challenges have no itinerary card.

## Requirements

### Requirement: JUDGE-CLAIM-001 Reach the team from Devpost

Blade SHALL let officers copy an individual claim link, send unsent links in batches and retry recipients. The portal unlocks the dashboard entry for checked-in Hackers after a link is sent for an active project or when emergency search is published. A valid direct link can open the claim page first. Email delivery and roster claims have separate counts.

#### Scenario: JUDGE-CLAIM-001-S1 An officer hands a team its link

- GIVEN a checked-in Hacker has a valid link before the first email
- WHEN they follow the link
- THEN they can select themselves on the team even while dashboard navigation is locked

### Requirement: JUDGE-CLAIM-002 Claim one place per Hackathon

A checked-in Hacker SHALL be able to claim any available imported place on the linked project. The chosen place displays their Hacker profile name. Every place grants the same team access. Claiming consumes the link and binds the User to one place for this Hackathon. Links expire at event end. A teammate invitation reserves a place for the invited account.

#### Scenario: JUDGE-CLAIM-002-S1 Devpost and Forge use different emails

- GIVEN a checked-in Hacker opens an unused Devpost link shared by a teammate
- WHEN they select their own unclaimed entry
- THEN they join the project and cannot claim a second project at that Hackathon

#### Scenario: JUDGE-CLAIM-002-S2 A teammate is missing from Devpost

- GIVEN three people are on the roster
- WHEN a claimant invites a fourth by Hacker profile email
- THEN only that account can accept the invitation and the pending invite fills the team

### Requirement: JUDGE-PORTAL-001 Publish visits separately from claims

Blade SHALL require a saved schedule to publish. In normal mode a claimant can see the team before publication. After publication they see only their project’s scheduled visits and walk-ups in the Hackathon time zone.

#### Scenario: JUDGE-PORTAL-001-S1 A team follows its email before launch

- GIVEN the Hacker claimed a place and the schedule is still hidden
- WHEN they return to Judging
- THEN they see their team and a message that times and rooms will appear later

### Requirement: JUDGE-PORTAL-002 Recover access when claims fail

With publication and emergency search enabled, the portal SHALL let checked-in Hackers search by project and see visits without a claim. It hides roster details, invitations and feedback even from claimants.

#### Scenario: JUDGE-PORTAL-002-S1 A team cannot receive the email

- GIVEN an officer enables emergency search on a published schedule
- WHEN a Hacker without a claim selects the project
- THEN they can find the room without joining the team

### Requirement: JUDGE-PORTAL-003 Verify attendance before warning a team

The portal SHALL refresh judging every 30 seconds and request a server check at the next appointment end. Blade reconciles due drafts and considers results tied to the booking plus unlinked results for the same project and challenge. Only a server-confirmed miss triggers the warning.

#### Scenario: JUDGE-PORTAL-003-S1 An organizer moved a visit

- GIVEN a judge already submitted an incomplete evaluation for the same project and challenge without a booking reference
- WHEN the team checks the replacement slot before its start
- THEN the portal shows **Judged: Feedback Pending** without a missed warning

#### Scenario: JUDGE-PORTAL-003-S2 The browser clock runs fast

- GIVEN the local clock passes the end of a visit
- WHEN the server still reports the visit in progress
- THEN the portal waits for confirmation before warning the team

#### Scenario: JUDGE-PORTAL-003-S3 A judge forgot to open the form

- GIVEN the appointment ended without a submission and the team sees **Missed appointment**
- WHEN the judge opens the past appointment and saves a draft
- THEN the visit still shows as missed because a late draft has no deadline
- AND once the judge submits the evaluation, the next refresh shows **Judged**

### Requirement: JUDGE-PORTAL-004 Share written feedback with the claimed team

During normal publication Blade SHALL return only public written responses from complete Member Judge evaluations for the claimed project. The portal offers feedback on completed appointments and judged walk-ups without waiting for judging to close. Numeric ratings, judge identities and private responses stay out of the Hacker response.

#### Scenario: JUDGE-PORTAL-004-S1 A sponsor finishes first

- GIVEN only a Guest Judge has completed an evaluation for this appointment
- WHEN the team chooses **View feedback**
- THEN the portal says written feedback is unavailable
- AND a later public Member Judge comment appears after refresh

#### Scenario: JUDGE-PORTAL-004-S2 A remote judge leaves a public comment

- GIVEN a Member Judge completes a remote evaluation with a public comment
- WHEN the team opens its published itinerary
- THEN the SDK response includes the comment
- AND the portal has no appointment or walk-up card on which to display it

### Requirement: JUDGE-CLAIM-003 Retry an invitation without using another place

A claimant SHALL be able to invite a checked-in Hacker with a unique profile email and no claim at this Hackathon. A delivery failure keeps the place reserved. A retry from the open invitation dialog reuses that reservation.

#### Scenario: JUDGE-CLAIM-003-S1 The fourth email bounces

- GIVEN the invitee’s place is reserved and the team is full
- WHEN the claimant retries the same invitation before closing the dialog
- THEN the recipient can still accept the original place

### Requirement: JUDGE-PORTAL-005 Explain a missed visit

The portal SHALL warn the team that organizers will contact them and they must respond to avoid disqualification across all challenges. Dismissing the dialog acknowledges the warning for the current set of misses on that page. It does not book another visit or disqualify the team.

#### Scenario: JUDGE-PORTAL-005-S1 A second appointment passes without a result

- GIVEN the team dismissed a warning for an earlier visit
- WHEN the server reports a second miss
- THEN the portal shows the warning again

# Who uses Forge?

Knight Hacks runs the **Club** year-round for UCF and the Orlando community. The annual **Hackathon** welcomes students nationwide. Many students take part in both.

## Accounts and profiles

A **User** is a Forge account linked to an OAuth sign-in. A User can have either profile, both or neither.

| Profile | What it represents                                                                |
| ------- | --------------------------------------------------------------------------------- |
| Member  | The person’s Club profile. Dues payments belong to the Member.                    |
| Hacker  | The person’s Hackathon profile. The same Hacker can apply to multiple Hackathons. |

## Who runs Knight Hacks?

A **Team Member** helps run the Club. This includes people who handle outreach, sponsorship, workshops and design, as well as directors and executives. Forge represents team membership through a role or grant on an internal team.

An **Organizer** is a Team Member who helps run the Hackathon. Use Team Member for Club work and Organizer for Hackathon work. The same person can do both.

An **Officer** has administrative authority across the Club and Hackathon. Use Officer when that authority matters. Check [permissions](API-AND-PERMISSIONS.md) for actions that require a specific grant.

## Applications and attendance

An **Applicant** record links one Hacker to one Hackathon. A Hacker who applies two years in a row has one Hacker profile and two Applicant records. Each application has its own [status](../packages/consts/src/forms/index.ts). The database calls this record `HackerAttendee` even while the application is `pending`.

An **Attendee** is someone who checks in to an event that has no application process of its own, such as a workshop or social. A Hacker can attend several events during one Hackathon.

| Term                     | Links                                      | Forge record          |
| ------------------------ | ------------------------------------------ | --------------------- |
| Applicant                | A Hacker to a Hackathon                    | `HackerAttendee`      |
| Club event attendee      | A Member to a Club event                   | `EventAttendee`       |
| Hackathon event attendee | An Applicant to an event at that Hackathon | `HackerEventAttendee` |

See the [account](../packages/db/src/schemas/auth.ts) and [profile and event schemas](../packages/db/src/schemas/knight-hacks.ts) for the relationships in code.

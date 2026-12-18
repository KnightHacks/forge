import { expect, it } from "vitest";

import {
  applyMigration,
  canRunDatabaseTests,
  provisionDisposableDatabase,
  readMigrations,
} from "../testing";

it.runIf(canRunDatabaseTests())(
  "keeps both years from 0036 and refuses to discard an officer correction",
  async () => {
    const migrations = await readMigrations();
    const retirement = migrations.find((m) => m.name.startsWith("0067_"));
    if (!retirement) throw new Error("Missing retirement migration");
    const database = await provisionDisposableDatabase(
      "forge_identity",
      migrations.slice(0, 36),
    );
    const { client } = database;
    try {
      await client.query(`
 INSERT INTO auth_user (discord_user_id) VALUES ('returning');
 INSERT INTO knight_hacks_hackathon (name,display_name,theme,start_date,end_date)
 VALUES ('first','First','A','2025-10-01','2025-10-03'),('second','Second','B','2026-10-01','2026-10-03');
 INSERT INTO knight_hacks_hacker (user_id,first_name,last_name,discord_user,age,email,phone_number,school,level_of_study,shirt_size,dob,grad_date,survey_1,survey_2,date_created)
 SELECT u.id,'Sam','Test','sam',y.age,'sam@example.test','4075550100',y.school,'Undergraduate University (3+ year)','M','2005-02-03','2028-05-01',y.name,'answer',y.applied
 FROM auth_user u CROSS JOIN (VALUES ('first',20,'Valencia',date '2025-08-01'),('second',21,'UCF',date '2026-08-01')) y(name,age,school,applied)
 WHERE u.discord_user_id='returning';
 UPDATE knight_hacks_hacker SET agrees_to_mlh_code_of_conduct=true;
 INSERT INTO knight_hacks_hacker_attendee (hacker_id,hackathon_id,is_first_time)
 SELECT h.id,e.id,e.name='first' FROM knight_hacks_hacker h JOIN knight_hacks_hackathon e ON h.survey_1=e.name;
 `);
      for (const migration of migrations.slice(36, 67))
        await applyMigration(client, migration);
      await client.query(
        "UPDATE knight_hacks_hacker SET email='correction@example.test' WHERE school='UCF'",
      );
      await expect(applyMigration(client, retirement)).rejects.toThrow(
        "Resolve 1",
      );
      await client.query(
        "UPDATE knight_hacks_hacker SET email='sam@example.test' WHERE school='UCF'",
      );
      await applyMigration(client, retirement);
      const consent = await client.query(
        "SELECT id FROM knight_hacks_hacker_agreement_acceptance WHERE accepted AND provenance='legacy_unversioned'",
      );
      expect(consent.rows).toHaveLength(2);
      const result =
        await client.query(`SELECT p.school AS current,r.school AS snapshot,a.age_at_application AS age,a.survey1,a.is_first_time AS first
 FROM knight_hacks_hacker_attendee a JOIN knight_hacks_hacker_profile p ON p.id=a.profile_id
 JOIN knight_hacks_hacker_profile_revision r ON r.id=a.profile_revision_id ORDER BY age`);
      expect(result.rows).toEqual([
        {
          current: "UCF",
          snapshot: "Valencia",
          age: 20,
          survey1: "first",
          first: true,
        },
        {
          current: "UCF",
          snapshot: "UCF",
          age: 21,
          survey1: "second",
          first: false,
        },
      ]);
    } finally {
      await database.drop();
    }
  },
  60000,
);

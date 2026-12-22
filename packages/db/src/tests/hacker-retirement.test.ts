import { expect, it } from "vitest";

import {
  excludedDataSanitizerSql,
  teamDataSanitizerSql,
} from "../../scripts/dev-db-backup-sanitizer";
import {
  applyMigration,
  canRunDatabaseTests,
  provisionDisposableDatabase,
  readMigrations,
} from "../testing";

const legacyFixture = `
 INSERT INTO auth_user (discord_user_id) VALUES ('returning'), ('non-team');
 INSERT INTO knight_hacks_hackathon (name,display_name,theme,start_date,end_date)
 VALUES ('first','First','A','2025-10-01','2025-10-03'),('second','Second','B','2026-10-01','2026-10-03');
 INSERT INTO knight_hacks_hacker (user_id,first_name,last_name,discord_user,age,email,phone_number,school,level_of_study,shirt_size,dob,grad_date,survey_1,survey_2,date_created)
 SELECT u.id,'Sam','Test','sam',y.age,'sam@example.test','4075550100',y.school,'Undergraduate University (3+ year)','M','2005-02-03','2028-05-01',y.name,'answer',y.applied
 FROM auth_user u CROSS JOIN (VALUES ('first',20,'Valencia',date '2025-08-01'),('second',21,'UCF',date '2026-08-01')) y(name,age,school,applied)
 WHERE u.discord_user_id IN ('returning','non-team');
 UPDATE knight_hacks_hacker SET agrees_to_mlh_code_of_conduct=true;
 INSERT INTO knight_hacks_hacker_attendee (hacker_id,hackathon_id,is_first_time)
 SELECT h.id,e.id,e.name='first' FROM knight_hacks_hacker h JOIN knight_hacks_hackathon e ON h.survey_1=e.name;
 `;

it.runIf(canRunDatabaseTests())(
  "keeps both years through backup filtering from 0036 and refuses to discard an officer correction",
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
      await client.query(legacyFixture);
      for (const migration of migrations.slice(36, 67))
        await applyMigration(client, migration);
      await client.query(
        "UPDATE knight_hacks_hacker SET email='correction@example.test' WHERE school='UCF' AND user_id=(SELECT id FROM auth_user WHERE discord_user_id='returning')",
      );
      await expect(applyMigration(client, retirement)).rejects.toThrow(
        "Resolve 1",
      );
      await client.query(
        "UPDATE knight_hacks_hacker SET email='sam@example.test' WHERE school='UCF' AND user_id=(SELECT id FROM auth_user WHERE discord_user_id='returning')",
      );
      // Rehearse the filtered upgrade with one linked send and one application
      // with no send. A cascading truncate loses both, including their consents.
      await client.query(`
        INSERT INTO auth_roles (discord_role_id, name, permissions)
        VALUES ('dev-team', 'Development', '0');
        INSERT INTO auth_permissions (user_id, role_id)
        SELECT u.id, r.id FROM auth_user u CROSS JOIN auth_roles r
        WHERE u.discord_user_id = 'returning' AND r.discord_role_id = 'dev-team';
        INSERT INTO knight_hacks_club_team_role (role_id, kind, rank)
        SELECT id, 'executive', 0 FROM auth_roles WHERE discord_role_id = 'dev-team';
        INSERT INTO email_send (subject, compiled_text, content_hash, audience_definition,
          audience_hash, preview_version, preview_expires_at, provider_tag, created_by)
        SELECT 'test', 'body', 'hash', '{}', 'hash', 'v1', now(), 'test', id
        FROM auth_user WHERE discord_user_id = 'returning';
        INSERT INTO email_send_event (send_id, type) SELECT id, 'sent' FROM email_send;
        INSERT INTO email_send_recipient (send_id, email, normalized_email)
        SELECT id, 'sam@example.test', 'sam@example.test' FROM email_send;
        UPDATE knight_hacks_hacker_attendee SET last_status_send_id = (SELECT id FROM email_send)
        WHERE is_first_time;
      `);
      const tables = await client.query<{ tablename: string }>(
        "SELECT tablename FROM pg_tables WHERE schemaname = 'public'",
      );
      const clearHistory = excludedDataSanitizerSql(
        tables.rows.map((row) => row.tablename),
      );
      await client.query(clearHistory);
      await client.query(clearHistory);
      expect(
        (await client.query("SELECT id FROM knight_hacks_hacker_attendee"))
          .rows,
      ).toHaveLength(4);
      // A pg_dump restore can put the profile restriction ahead of the
      // legacy cascade. Require explicit pruning before deleting each user.
      await client.query(`
        CREATE FUNCTION check_pruned() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF EXISTS (SELECT FROM knight_hacks_hacker_attendee a
            JOIN knight_hacks_hacker_profile p ON p.id=a.profile_id WHERE p.user_id=OLD.id)
          THEN RAISE EXCEPTION 'application survived until user deletion'; END IF;
          RETURN OLD;
        END $$;
        CREATE TRIGGER check_pruned BEFORE DELETE ON auth_user
          FOR EACH ROW EXECUTE FUNCTION check_pruned();
      `);
      await client.query(teamDataSanitizerSql());
      const retained = await client.query(`
        SELECT (SELECT count(*)::int FROM auth_user) AS users,
          (SELECT count(*)::int FROM email_send) AS sends,
          (SELECT count(*)::int FROM email_send_event) AS events,
          (SELECT count(*)::int FROM email_send_recipient) AS recipients,
          (SELECT count(*)::int FROM knight_hacks_hacker_attendee WHERE last_status_send_id IS NULL) AS applications
      `);
      expect(retained.rows).toEqual([
        { users: 1, sends: 0, events: 0, recipients: 0, applications: 2 },
      ]);
      await applyMigration(client, retirement);
      await client.query(
        excludedDataSanitizerSql([
          ...tables.rows.map((row) => row.tablename),
          "knight_hacks_unlinked_hacker_history",
        ]),
      );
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

it.runIf(canRunDatabaseTests())(
  "archives unlinked answers without inventing consent and preserves event-specific résumé changes",
  async () => {
    const migrations = await readMigrations();
    const retirement = migrations.find((m) => m.name.startsWith("0067_"));
    if (!retirement) throw new Error("Missing retirement migration");
    const database = await provisionDisposableDatabase(
      "forge_history",
      migrations.slice(0, 36),
    );
    const { client } = database;
    try {
      await client.query(legacyFixture);
      await client.query(`
        UPDATE knight_hacks_hacker SET resume_url=survey_1 || '.pdf';
        DELETE FROM knight_hacks_hacker_attendee a USING knight_hacks_hacker h, auth_user u
        WHERE a.hacker_id=h.id AND h.user_id=u.id AND u.discord_user_id='non-team' AND h.survey_1='first';
      `);
      for (const migration of migrations.slice(36, 67))
        await applyMigration(client, migration);

      // Neither a wiped restore nor a missing acceptance on a real application
      // should be treated as unlinked history.
      for (const statement of [
        "DELETE FROM knight_hacks_hacker_attendee",
        "DELETE FROM knight_hacks_hacker_agreement_acceptance",
        "UPDATE knight_hacks_hacker SET resume_url='unknown.pdf'",
        "UPDATE knight_hacks_hacker_attendee SET survey1='changed'",
      ]) {
        await client.query("BEGIN");
        await client.query(statement);
        await expect(applyMigration(client, retirement)).rejects.toThrow(
          "unmatched or divergent",
        );
        await client.query("ROLLBACK");
      }
      await client.query(`
        UPDATE knight_hacks_hacker SET resume_url=NULL WHERE survey_1='second';
        UPDATE knight_hacks_hacker h SET resume_url='second.pdf' FROM auth_user u
        WHERE h.user_id=u.id AND u.discord_user_id='returning' AND h.survey_1='first';
      `);
      await applyMigration(client, retirement);
      const archived = await client.query(`
        SELECT h.survey1, h.agrees_to_mlh_code_of_conduct AS flag, r.school
        FROM knight_hacks_unlinked_hacker_history h
        JOIN knight_hacks_hacker_profile_revision r ON r.id=h.profile_revision_id
      `);
      expect(archived.rows).toEqual([
        { survey1: "first", flag: true, school: "Valencia" },
      ]);
      expect(
        (
          await client.query(
            "SELECT id FROM knight_hacks_hacker_agreement_acceptance WHERE accepted",
          )
        ).rows,
      ).toHaveLength(3);
      const snapshots = await client.query(`
        SELECT r.school,r.resume_url FROM knight_hacks_hacker_attendee a
        JOIN knight_hacks_hacker_profile_revision r ON r.id=a.profile_revision_id ORDER BY a.survey1
      `);
      expect(snapshots.rows).toEqual([
        { school: "Valencia", resume_url: "second.pdf" },
        { school: "UCF", resume_url: null },
        { school: "UCF", resume_url: null },
      ]);
      const profiles = await client.query(`
        SELECT p.id FROM knight_hacks_hacker_profile p
        JOIN knight_hacks_hacker_profile_revision r ON p.id=r.profile_id AND p.revision=r.revision
        WHERE r.resume_url=p.resume_url AND p.resume_url='second.pdf' AND p.school='UCF'
        AND p.revision=(SELECT max(revision) FROM knight_hacks_hacker_profile_revision WHERE profile_id=p.id)
      `);
      expect(profiles.rows).toHaveLength(2);
      expect(
        (
          await client.query(
            "SELECT relrowsecurity FROM pg_class WHERE oid='knight_hacks_unlinked_hacker_history'::regclass",
          )
        ).rows,
      ).toEqual([{ relrowsecurity: true }]);
      await client.query("DELETE FROM auth_user");
      expect(
        (
          await client.query(
            "SELECT legacy_id FROM knight_hacks_unlinked_hacker_history",
          )
        ).rows,
      ).toHaveLength(0);
    } finally {
      await database.drop();
    }
  },
  60000,
);

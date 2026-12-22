-- Run with the old writers stopped. A divergent copy can contain an
-- officer correction. Resolve it before retrying, never choose by timestamp.
DO $$
DECLARE conflicts integer;
BEGIN
  LOCK TABLE knight_hacks_hacker, knight_hacks_hacker_attendee,
    knight_hacks_hacker_profile, knight_hacks_hacker_profile_revision,
    knight_hacks_hacker_agreement_acceptance, knight_hacks_hackathon_agreement_definition
    IN ACCESS EXCLUSIVE MODE;
  SELECT count(*) INTO conflicts
  FROM knight_hacks_hacker h
  LEFT JOIN knight_hacks_hacker_attendee a ON a.hacker_id = h.id
  LEFT JOIN knight_hacks_hacker_profile_revision r
    ON r.id = a.profile_revision_id OR (a.id IS NULL AND r.legacy_hacker_id = h.id)
  LEFT JOIN knight_hacks_hacker_profile p ON p.id = r.profile_id
  WHERE p.user_id IS DISTINCT FROM h.user_id
     OR (a.id IS NOT NULL AND (
          a.profile_id IS DISTINCT FROM r.profile_id
          OR (a.survey1 IS NOT NULL AND a.survey1 <> h.survey_1)
          OR (a.survey2 IS NOT NULL AND a.survey2 <> h.survey_2)))
     -- An unlinked row needs a matching historical revision AND independent
     -- evidence that this profile still has an application. A wiped restore fails.
     OR (a.id IS NULL AND NOT EXISTS (
       SELECT 1 FROM knight_hacks_hacker_attendee other WHERE other.profile_id = p.id
     ))
     OR (a.id IS NOT NULL AND EXISTS (
       SELECT 1
       FROM (VALUES
         ('mlh_marketing', h.agrees_to_receive_emails_from_mlh),
         ('mlh_code_of_conduct', h.agrees_to_mlh_code_of_conduct),
         ('mlh_data_sharing', h.agrees_to_mlh_data_sharing)
       ) consent(key, agreed)
       WHERE consent.agreed AND NOT EXISTS (
         SELECT 1 FROM knight_hacks_hacker_agreement_acceptance acceptance
         JOIN knight_hacks_hackathon_agreement_definition definition
           ON definition.id = acceptance.agreement_definition_id
         WHERE acceptance.attendee_id = a.id AND acceptance.accepted
           AND definition.key = consent.key
       )
     ))
     OR NOT (to_jsonb(h) @> (to_jsonb(r) - ARRAY[
          'id','profile_id','legacy_hacker_id','revision','created_at','created_by','resume_url']))
     -- Only accept an event-specific removal or a known résumé of this profile.
     OR (h.resume_url IS DISTINCT FROM r.resume_url AND (
          a.id IS NULL OR (h.resume_url IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM knight_hacks_hacker_profile_revision known
            WHERE known.profile_id = p.id AND known.resume_url = h.resume_url
          ))));
  IF conflicts > 0 THEN
    RAISE EXCEPTION 'Resolve % unmatched or divergent Hacker records before retiring the table', conflicts;
  END IF;
END $$;
--> statement-breakpoint
CREATE TABLE "knight_hacks_unlinked_hacker_history" (
	"legacy_id" uuid PRIMARY KEY NOT NULL,
	"profile_revision_id" uuid NOT NULL,
	"age" integer NOT NULL,
	"survey1" text NOT NULL,
	"survey2" text NOT NULL,
	"is_first_time" boolean,
	"agrees_to_receive_emails_from_mlh" boolean,
	"agrees_to_mlh_code_of_conduct" boolean,
	"agrees_to_mlh_data_sharing" boolean,
	"date_created" date NOT NULL,
	"time_created" time NOT NULL,
	CONSTRAINT "knight_hacks_unlinked_hacker_history_profileRevisionId_unique" UNIQUE("profile_revision_id")
);
--> statement-breakpoint
ALTER TABLE "knight_hacks_unlinked_hacker_history" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "knight_hacks_hacker_attendee" ADD COLUMN "age_at_application" integer;
--> statement-breakpoint
-- Keep the fields absent from the original profile revision. No event or
-- agreement can safely be inferred from a person's other applications.
INSERT INTO knight_hacks_unlinked_hacker_history
  (legacy_id, profile_revision_id, age, survey1, survey2, is_first_time,
   agrees_to_receive_emails_from_mlh, agrees_to_mlh_code_of_conduct,
   agrees_to_mlh_data_sharing, date_created, time_created)
SELECT h.id, r.id, h.age, h.survey_1, h.survey_2, h.is_first_time,
       h.agrees_to_receive_emails_from_mlh, h.agrees_to_mlh_code_of_conduct,
       h.agrees_to_mlh_data_sharing, h.date_created, h.time_created
FROM knight_hacks_hacker h
JOIN knight_hacks_hacker_profile_revision r ON r.legacy_hacker_id = h.id
WHERE NOT EXISTS (SELECT 1 FROM knight_hacks_hacker_attendee a WHERE a.hacker_id = h.id);
--> statement-breakpoint
-- The old sponsor download read Hacker.resume_url, including NULL. Never
-- edit a shared revision. Reuse an exact snapshot or append a résumé-only
-- copy followed by the unchanged current profile, as the live editor does.
DO $$
DECLARE
  item record;
  snapshot knight_hacks_hacker_profile_revision%ROWTYPE;
  head knight_hacks_hacker_profile_revision%ROWTYPE;
  target_id uuid;
BEGIN
  FOR item IN
    SELECT a.id, a.profile_revision_id, h.resume_url
    FROM knight_hacks_hacker_attendee a
    JOIN knight_hacks_hacker h ON h.id = a.hacker_id
    JOIN knight_hacks_hacker_profile_revision r ON r.id = a.profile_revision_id
    WHERE h.resume_url IS DISTINCT FROM r.resume_url
    ORDER BY a.id
  LOOP
    SELECT * INTO STRICT snapshot FROM knight_hacks_hacker_profile_revision
    WHERE id = item.profile_revision_id;
    snapshot.resume_url := item.resume_url;
    SELECT r.id INTO target_id FROM knight_hacks_hacker_profile_revision r
    WHERE r.profile_id = snapshot.profile_id
      AND to_jsonb(r) - ARRAY['id','revision','legacy_hacker_id','created_at','created_by']
        = to_jsonb(snapshot) - ARRAY['id','revision','legacy_hacker_id','created_at','created_by']
    ORDER BY r.revision DESC LIMIT 1;

    IF target_id IS NULL THEN
      SELECT r.* INTO STRICT head FROM knight_hacks_hacker_profile p
      JOIN knight_hacks_hacker_profile_revision r
        ON r.profile_id = p.id AND r.revision = p.revision
      WHERE p.id = snapshot.profile_id
        AND to_jsonb(p) @> (to_jsonb(r) - ARRAY['id','profile_id','legacy_hacker_id','created_at','created_by']);
      snapshot.id := gen_random_uuid();
      snapshot.legacy_hacker_id := NULL;
      snapshot.revision := head.revision + 1;
      snapshot.created_by := NULL;
      snapshot.created_at := now();
      head.id := gen_random_uuid();
      head.legacy_hacker_id := NULL;
      head.revision := head.revision + 2;
      head.created_by := NULL;
      head.created_at := now();
      INSERT INTO knight_hacks_hacker_profile_revision SELECT snapshot.*;
      INSERT INTO knight_hacks_hacker_profile_revision SELECT head.*;
      UPDATE knight_hacks_hacker_profile SET revision = head.revision WHERE id = head.profile_id;
      target_id := snapshot.id;
    END IF;
    UPDATE knight_hacks_hacker_attendee SET profile_revision_id = target_id WHERE id = item.id;
  END LOOP;
END $$;
--> statement-breakpoint
UPDATE knight_hacks_hacker_attendee a
SET age_at_application = h.age,
    survey1 = coalesce(a.survey1, h.survey_1),
    survey2 = coalesce(a.survey2, h.survey_2)
FROM knight_hacks_hacker h
WHERE h.id = a.hacker_id;
--> statement-breakpoint
ALTER TABLE "knight_hacks_hacker_attendee" DROP CONSTRAINT "knight_hacks_hacker_attendee_hacker_hackathon_unique";
--> statement-breakpoint
ALTER TABLE "knight_hacks_hacker_profile_revision" DROP CONSTRAINT "knight_hacks_hacker_profile_revision_legacyHackerId_unique";
--> statement-breakpoint
ALTER TABLE "knight_hacks_hacker_attendee" DROP CONSTRAINT "knight_hacks_hacker_attendee_hacker_id_knight_hacks_hacker_id_fk";
--> statement-breakpoint
ALTER TABLE "knight_hacks_hacker_attendee" DROP CONSTRAINT "knight_hacks_hacker_attendee_profile_id_knight_hacks_hacker_profile_id_fk";
--> statement-breakpoint
ALTER TABLE "knight_hacks_hacker_profile_revision" DROP CONSTRAINT "knight_hacks_hacker_profile_revision_legacy_hacker_id_knight_hacks_hacker_id_fk";
--> statement-breakpoint
DROP INDEX "knight_hacks_hacker_attendee_profile_hackathon_unique";
--> statement-breakpoint
ALTER TABLE "knight_hacks_hacker_attendee" ALTER COLUMN "profile_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "knight_hacks_hacker_attendee" ALTER COLUMN "profile_revision_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "knight_hacks_unlinked_hacker_history" ADD CONSTRAINT "knight_hacks_unlinked_hacker_history_profile_revision_id_knight_hacks_hacker_profile_revision_id_fk" FOREIGN KEY ("profile_revision_id") REFERENCES "public"."knight_hacks_hacker_profile_revision"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "knight_hacks_hacker_attendee" ADD CONSTRAINT "knight_hacks_hacker_attendee_profile_id_knight_hacks_hacker_profile_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."knight_hacks_hacker_profile"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "knight_hacks_hacker_attendee_profile_hackathon_unique" ON "knight_hacks_hacker_attendee" USING btree ("profile_id","hackathon_id");
--> statement-breakpoint
ALTER TABLE "knight_hacks_hacker_attendee" DROP COLUMN "hacker_id";
--> statement-breakpoint
ALTER TABLE "knight_hacks_hacker_profile_revision" DROP COLUMN "legacy_hacker_id";
--> statement-breakpoint
DROP TABLE "knight_hacks_hacker";

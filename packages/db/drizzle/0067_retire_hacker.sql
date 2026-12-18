-- Run with the old writers stopped. A divergent copy can contain an
-- officer correction. Resolve it before retrying, never choose by timestamp.
DO $$
DECLARE conflicts integer;
        example_id text;
BEGIN
  LOCK TABLE knight_hacks_hacker, knight_hacks_hacker_attendee,
    knight_hacks_hacker_profile, knight_hacks_hacker_profile_revision
    IN ACCESS EXCLUSIVE MODE;
  SELECT count(*), min(h.id::text) INTO conflicts, example_id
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
     OR EXISTS (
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
     )
     OR NOT (to_jsonb(h) @> (to_jsonb(r) - ARRAY[
          'id','profile_id','legacy_hacker_id','revision','created_at','created_by']));
  IF conflicts > 0 THEN
    RAISE EXCEPTION 'Resolve % unmatched or divergent Hacker records before retiring the table (example ID %)', conflicts, example_id;
  END IF;
END $$;
--> statement-breakpoint
ALTER TABLE "knight_hacks_hacker_attendee" ADD COLUMN "age_at_application" integer;
--> statement-breakpoint
UPDATE knight_hacks_hacker_attendee a
SET age_at_application = h.age,
    survey1 = coalesce(a.survey1, h.survey_1),
    survey2 = coalesce(a.survey2, h.survey_2)
FROM knight_hacks_hacker h
WHERE h.id = a.hacker_id;
--> statement-breakpoint
ALTER TABLE "knight_hacks_hacker_attendee" DROP CONSTRAINT "knight_hacks_hacker_attendee_hacker_hackathon_unique";--> statement-breakpoint
ALTER TABLE "knight_hacks_hacker_profile_revision" DROP CONSTRAINT "knight_hacks_hacker_profile_revision_legacyHackerId_unique";--> statement-breakpoint
ALTER TABLE "knight_hacks_hacker_attendee" DROP CONSTRAINT "knight_hacks_hacker_attendee_hacker_id_knight_hacks_hacker_id_fk";
--> statement-breakpoint
ALTER TABLE "knight_hacks_hacker_profile_revision" DROP CONSTRAINT "knight_hacks_hacker_profile_revision_legacy_hacker_id_knight_hacks_hacker_id_fk";
--> statement-breakpoint
DROP INDEX "knight_hacks_hacker_attendee_profile_hackathon_unique";--> statement-breakpoint
ALTER TABLE "knight_hacks_hacker_attendee" ALTER COLUMN "profile_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "knight_hacks_hacker_attendee" ALTER COLUMN "profile_revision_id" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "knight_hacks_hacker_attendee_profile_hackathon_unique" ON "knight_hacks_hacker_attendee" USING btree ("profile_id","hackathon_id");--> statement-breakpoint
ALTER TABLE "knight_hacks_hacker_attendee" DROP COLUMN "hacker_id";--> statement-breakpoint
ALTER TABLE "knight_hacks_hacker_profile_revision" DROP COLUMN "legacy_hacker_id";
--> statement-breakpoint
-- Account deletion previously reached applications through Hacker.
ALTER TABLE knight_hacks_hacker_attendee
  DROP CONSTRAINT "knight_hacks_hacker_attendee_profile_id_knight_hacks_hacker_profile_id_fk",
  ADD CONSTRAINT "knight_hacks_hacker_attendee_profile_id_knight_hacks_hacker_profile_id_fk"
    FOREIGN KEY (profile_id) REFERENCES knight_hacks_hacker_profile(id) ON DELETE CASCADE;
--> statement-breakpoint
DROP TABLE "knight_hacks_hacker";

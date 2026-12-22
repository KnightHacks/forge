-- Run against a 0066 restore. Only aggregate counts leave the database.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

SELECT
  (SELECT count(*) FROM knight_hacks_hacker) AS legacy_rows,
  (SELECT count(*) FROM knight_hacks_hacker_attendee) AS applications,
  (SELECT count(*) FROM knight_hacks_hacker_agreement_acceptance WHERE accepted) AS acceptances,
  (SELECT count(*) FROM knight_hacks_hacker_attendee
    WHERE profile_id IS NULL OR profile_revision_id IS NULL) AS missing_profiles,
  (SELECT count(*) FROM knight_hacks_hacker h WHERE NOT EXISTS (
    SELECT 1 FROM knight_hacks_hacker_attendee a WHERE a.hacker_id = h.id
  )) AS legacy_without_application;

-- Mirror the guard in 0067 without taking its exclusive locks or returning IDs.
SELECT count(*) AS conflicts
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

COMMIT;

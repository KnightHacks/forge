# Judging Evaluation Specification

## Purpose

Each judge evaluates a project once per challenge or group. The [timer](../../../docs/decisions/judging-evaluation.md) can end before the judge finishes. [Attendance](../../../docs/decisions/judging-attendance.md), [ratings](../../../docs/decisions/judging-ratings.md) and [feedback](../../../docs/decisions/judging-feedback.md) each have their own rules.

| What the judge saves    | Who can see it?                                                                                                                                       |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Numeric ratings         | Judges see averages under the rules below. Officers can inspect individual answers.                                                                   |
| Member Judge comment    | The rubric requires public sharing. The [Hacker portal](../judging-hackers/spec.md) delivers eligible comments to the team anonymously.               |
| Guest Judge comment     | All guest comments stay internal. “Shared with hackers” records a sharing flag. Blade has no organizer review or publication step for these comments. |
| Private rubric response | Officers and Member Judges with access to the result can read it. Hackers cannot.                                                                     |
| Deliberation section    | Only the judge who created it.                                                                                                                        |

## Requirements

### Requirement: JUDGE-EVAL-001 Open the rubric for judging

An officer SHALL be able to order rating and written questions in Draft before schedule save or any evaluation. Opening requires a rating question. Judges can submit and edit only while judging is open. Officers can close and reopen judging.

#### Scenario: JUDGE-EVAL-001-S1 A judge needs to correct a score

- GIVEN an officer closed judging after submissions arrived
- WHEN the officer reopens it
- THEN the judge can edit their submission under the same rubric

### Requirement: JUDGE-EVAL-002 Save the timed pass at teardown

Blade SHALL autosave a timed form even before the judge types. At teardown, Blade submits the last saved draft. A submission with missing ratings or required comments counts for attendance and stays out of averages. The judge can finish it later.

#### Scenario: JUDGE-EVAL-002-S1 The judge runs out of writing time

- GIVEN a noon appointment has two minutes of setup, six of judging and two of teardown
- WHEN the clock reaches 12:08 with a saved rating and a missing required comment
- THEN the judge has an incomplete submission
- AND the team has attended even though the slot ends at 12:10

#### Scenario: JUDGE-EVAL-002-S2 The judge watches the whole demo

- GIVEN a judge opens the form as the team arrives and the blank draft saves before teardown
- WHEN the deadline passes with no answers
- THEN the team sees **Judged: Feedback Pending** and the score remains empty

### Requirement: JUDGE-EVAL-003 Finish after the team leaves

While judging is open, judges SHALL be able to edit their own submissions from **Submissions** and start a missed form for a past appointment in their room. Existing evaluations reopen without a timer. A revision replaces the prior score in the average.

#### Scenario: JUDGE-EVAL-003-S1 There is no gap between teams

- GIVEN a judge missed opening the previous team’s form
- WHEN the next appointment starts in the same room
- THEN the judge can still start the previous evaluation

#### Scenario: JUDGE-EVAL-003-S2 The same form is open twice

- GIVEN one window saves a newer revision
- WHEN the other tries to save an older version
- THEN Blade protects the newer answers and asks the judge to reload

### Requirement: JUDGE-EVAL-004 Give each completed evaluation equal weight

Blade SHALL average the 1–5 ratings within each complete evaluation, then average those evaluation scores. **Challenge rating** uses one challenge or group. **Rating** uses all complete evaluations for that project across challenges. An empty set has no score.

#### Scenario: JUDGE-EVAL-004-S1 Two judges score General and one scores a prize

- GIVEN the General scores are 5 and 4 and the prize score is 3
- WHEN a Member Judge reviews the project
- THEN General shows 4.5 and the overall rating is 4

### Requirement: JUDGE-EVAL-005 Reveal challenge results after submission

Blade SHALL reveal a challenge average after the judge completes their own evaluation in that challenge. **Display all results** lifts this condition for Member Judges only. Member Judges can see the overall rating independently. Guest Judges receive neither overall ratings nor other judges’ written responses. Only Member Judges can sort by overall rating. Sorting by challenge rating also requires **Display all results**.

#### Scenario: JUDGE-EVAL-005-S1 A sponsor asks to see the average

- GIVEN an officer enabled **Display all results** and one judge has finished
- WHEN another Guest Judge opens that same project
- THEN the second judge still needs to finish before seeing the challenge average

### Requirement: JUDGE-EVAL-006 Compare finalists privately

While judging is open, a judge SHALL be able to create, rename, reorder and remove private sections in **Deliberation**, add projects they finished judging and arrange them for discussion. Closing judging freezes the shortlist. Reordering projects leaves scores and feedback intact.

#### Scenario: JUDGE-EVAL-006-S1 Two judges disagree about first place

- GIVEN both evaluated the same finalists
- WHEN one puts the lower-scoring project first in their section before judging closes
- THEN the other judge’s list and the project rating stay unchanged

### Requirement: JUDGE-EVAL-007 Recover saved work

Blade SHALL restore saved answers when the judge returns. If judging closes, Blade processes timed drafts already due and leaves later deadlines read-only while closed. A guest must still have valid access at the deadline for automatic submission.

#### Scenario: JUDGE-EVAL-007-S1 An officer closes early

- GIVEN a draft is due at 12:08 and judging closes at 12:06
- WHEN the judge returns at 12:09 while judging is closed
- THEN the draft has not become a submitted score

### Requirement: JUDGE-EVAL-008 Record guest consent per answer

Blade SHALL mark Member Judge answers public. For guests, new written questions default to an unchecked sharing box per answer. Officers can also set a fixed public or private flag. No guest flag releases an answer to Hackers.

#### Scenario: JUDGE-EVAL-008-S1 A sponsor offers one suggestion for review

- GIVEN the rubric lets guests choose on two written questions
- WHEN a guest checks sharing for the first answer
- THEN the first is marked public and the second remains private
- AND neither answer reaches the team

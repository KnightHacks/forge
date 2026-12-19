------------------------- MODULE Confirmation -------------------------
EXTENDS FiniteSets, Naturals
CONSTANT Serialize
VARIABLES pending, approved, confirmed, checkedIn
vars == <<pending, approved, confirmed, checkedIn>>

\* HACK-APP-003-S1. One place is already in use. Two eligible requests
\* arrive while the window is open. The Officer override is out of scope.
Capacity == 2
Init == /\ pending = {"Sam", "Lee"}
        /\ approved = {}
        /\ confirmed = {}
        /\ checkedIn = {"Pat"}

\* The transaction holds the Hackathon row through Commit.
ReadCapacity(h) ==
    /\ h \in pending
    /\ ~Serialize \/ approved = {}
    /\ pending' = pending \ {h}
    /\ approved' = IF Cardinality(confirmed \cup checkedIn) < Capacity
                    THEN approved \cup {h} ELSE approved
    /\ UNCHANGED <<confirmed, checkedIn>>

Commit(h) ==
    /\ h \in approved
    /\ approved' = approved \ {h}
    /\ confirmed' = confirmed \cup {h}
    /\ UNCHANGED <<pending, checkedIn>>

Done == pending = {} /\ approved = {}
Next == (\E h \in pending : ReadCapacity(h))
        \/ (\E h \in approved : Commit(h))
        \/ (Done /\ UNCHANGED vars)
CapacityHeld == Cardinality(confirmed \cup checkedIn) <= Capacity
FinalSlotFilled == Done => Cardinality(confirmed) = 1
=======================================================================

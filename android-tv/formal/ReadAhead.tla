----------------------------- MODULE ReadAhead -----------------------------
(* The rules of android-tv/java/ReadAhead.kt: several workers download parts of
   one movie into a few shared slots of memory while the player reads them.
   check.mjs runs this with the code's rules, and with bugs planted on purpose. *)
EXTENDS Integers, FiniteSets

CONSTANTS
  Workers, Last, Parts,      \* who downloads; last chunk; pieces in a chunk
  Ahead, Behind,             \* the window of chunks worth keeping
  MaxFailures, Seeks, Outages,
  \* The four rules added on 2026-12-15. FALSE is how the code was before.
  RetryTries,                \* asking again after an error tries the network again
  PatientWhileFlowing,       \* no error while the watched chunk is still arriving
  LetGoBeforePause,          \* a worker gives its chunk back before it pauses
  HangUpAlways,              \* close() also cuts connections still being opened
  \* Planted bugs. FALSE in the real code.
  StealBusySlot, FreeTooEarly, ReaderNotCounted

Chunks == 0..Last
Slots == 1..(Ahead + Behind + Cardinality(Workers))
End == (Last + 1) * Parts
Min(a, b) == IF a < b THEN a ELSE b
Abs(n) == IF n < 0 THEN -n ELSE n

VARIABLES at, slot, filled, loading, unused, mem,
          pc, job, jobSlot, doomed,
          failures, failure, closed, users, freed,
          reader, pos, readerSlot, net, seeks, outages,
          bad, falseAlarm

shared  == <<at, slot, filled, loading, unused, mem>>
worker  == <<pc, job, jobSlot, doomed>>
fail    == <<failures, failure>>
life    == <<closed, users, freed>>
viewer  == <<reader, pos, readerSlot>>
world   == <<net, seeks, outages>>
ghosts  == <<bad, falseAlarm>>
vars == <<shared, worker, fail, life, viewer, world, ghosts>>

Init ==
  /\ at = 0 /\ slot = [c \in Chunks |-> 0] /\ filled = [c \in Chunks |-> 0]
  /\ loading = [c \in Chunks |-> FALSE] /\ unused = Slots
  /\ mem = [s \in Slots |-> [p \in 0..(Parts - 1) |-> -1]]
  /\ pc = [w \in Workers |-> "idle"] /\ job = [w \in Workers |-> 0]
  /\ jobSlot = [w \in Workers |-> 1] /\ doomed = {}
  /\ failures = 0 /\ failure = FALSE
  /\ closed = FALSE /\ users = Cardinality(Workers) + 1 /\ freed = FALSE
  /\ reader = "ask" /\ pos = 0 /\ readerSlot = 1
  /\ net = "up" /\ seeks = Seeks /\ outages = Outages
  /\ bad = FALSE /\ falseAlarm = FALSE

Wanted(c) == c \in (at - Behind)..(at + Ahead)
Leave == /\ users' = users - 1
         /\ freed' = (freed \/ users = 1)

----------------------------------------------------------------------------
(* The player: read(), seeking, close() *)

Ask ==
  /\ reader = "ask"
  /\ LET c == pos \div Parts IN
       IF c # at THEN at' = c /\ failures' = 0 /\ failure' = FALSE
                 ELSE UNCHANGED <<at, failures, failure>>
  /\ reader' = "wait"
  /\ UNCHANGED <<slot, filled, loading, unused, mem, worker, life, pos, readerSlot, world, ghosts>>

Here == slot[at] # 0 /\ filled[at] > pos % Parts

Take ==
  /\ reader = "wait" /\ ~closed /\ Here
  /\ reader' = "copy" /\ readerSlot' = slot[at]
  /\ users' = IF ReaderNotCounted THEN users ELSE users + 1
  /\ UNCHANGED <<shared, worker, fail, closed, freed, pos, world, ghosts>>

Flowing == \E w \in Workers : job[w] = at /\ pc[w] = "reading" /\ net = "up"

\* The player gets an error, and asks again for the same place.
Throw ==
  /\ reader = "wait" /\ ~closed /\ ~Here /\ failure
  /\ PatientWhileFlowing => ~loading[at]
  /\ falseAlarm' = (falseAlarm \/ Flowing)
  /\ reader' = "ask"
  /\ IF RetryTries THEN failure' = FALSE /\ failures' = 0 ELSE UNCHANGED fail
  /\ UNCHANGED <<shared, worker, life, pos, readerSlot, world, bad>>

Copy ==
  /\ reader = "copy"
  /\ bad' = (bad \/ freed \/ mem[readerSlot][pos % Parts] # pos \div Parts)
  /\ pos' = pos + 1
  /\ reader' = IF pos + 1 = End THEN "done" ELSE "ask"
  /\ IF ReaderNotCounted THEN UNCHANGED <<users, freed>> ELSE Leave
  /\ UNCHANGED <<shared, worker, fail, closed, readerSlot, world, falseAlarm>>

Quit ==
  /\ reader = "wait" /\ closed /\ reader' = "quit"
  /\ UNCHANGED <<shared, worker, fail, life, pos, readerSlot, world, ghosts>>

Seek ==
  /\ seeks > 0 /\ reader \in {"ask", "wait", "done"} /\ ~closed
  /\ seeks' = seeks - 1 /\ reader' = "ask"
  /\ \E c \in Chunks : pos' = c * Parts
  /\ UNCHANGED <<shared, worker, fail, life, readerSlot, net, outages, ghosts>>

Registered(w) == pc[w] = "reading" \/ (HangUpAlways /\ pc[w] = "opening")

Close ==
  /\ ~closed /\ closed' = TRUE
  /\ doomed' = {w \in Workers : Registered(w)}
  /\ IF FreeTooEarly THEN freed' = TRUE /\ users' = users - 1 ELSE Leave
  /\ UNCHANGED <<shared, pc, job, jobSlot, fail, viewer, world, ghosts>>

\* close() cuts a connection, so its worker gets an error.
HangUp(w) ==
  /\ closed /\ pc[w] \in {"opening", "reading"}
  /\ w \in doomed \/ (HangUpAlways /\ Registered(w))
  /\ pc' = [pc EXCEPT ![w] = "failed"]
  /\ UNCHANGED <<shared, job, jobSlot, doomed, fail, life, viewer, world, ghosts>>

----------------------------------------------------------------------------
(* The workers: next(), fetch(), recover() *)

Missing(c) == slot[c] = 0 \/ (~loading[c] /\ filled[c] < Parts)
InReach == {c \in Chunks : c >= at /\ c <= at + Ahead /\ Missing(c)}
Spare == {c \in Chunks : slot[c] # 0 /\ ~Wanted(c) /\ (StealBusySlot \/ ~loading[c])}

Pick(w) ==
  /\ pc[w] = "idle" /\ ~closed /\ ~failure /\ InReach # {}
  /\ LET c == CHOOSE x \in InReach : \A y \in InReach : x <= y IN
     /\ job' = [job EXCEPT ![w] = c]
     /\ \/ /\ slot[c] # 0
           /\ jobSlot' = [jobSlot EXCEPT ![w] = slot[c]]
           /\ loading' = [loading EXCEPT ![c] = TRUE]
           /\ UNCHANGED <<slot, filled, unused>>
        \/ /\ slot[c] = 0 /\ unused # {}
           /\ LET s == CHOOSE x \in unused : TRUE IN
              /\ unused' = unused \ {s}
              /\ slot' = [slot EXCEPT ![c] = s]
              /\ jobSlot' = [jobSlot EXCEPT ![w] = s]
           /\ filled' = [filled EXCEPT ![c] = 0]
           /\ loading' = [loading EXCEPT ![c] = TRUE]
        \/ /\ slot[c] = 0 /\ unused = {}
           /\ \E old \in Spare :
              /\ \A x \in Spare : Abs(x - at) <= Abs(old - at)
              /\ slot' = [slot EXCEPT ![c] = slot[old], ![old] = 0]
              /\ jobSlot' = [jobSlot EXCEPT ![w] = slot[old]]
              /\ filled' = [filled EXCEPT ![c] = 0, ![old] = 0]
              /\ loading' = [loading EXCEPT ![c] = TRUE, ![old] = FALSE]
           /\ UNCHANGED unused
  /\ pc' = [pc EXCEPT ![w] = "opening"]
  /\ UNCHANGED <<at, mem, doomed, fail, life, viewer, world, ghosts>>

Gone(w) ==
  /\ pc[w] \in {"idle", "pausing"} /\ closed
  /\ pc' = [pc EXCEPT ![w] = "gone"] /\ Leave
  /\ UNCHANGED <<shared, job, jobSlot, doomed, fail, closed, viewer, world, ghosts>>

Connected(w) ==
  /\ pc[w] = "opening" /\ net = "up"
  /\ pc' = [pc EXCEPT ![w] = "reading"]
  /\ UNCHANGED <<shared, job, jobSlot, doomed, fail, life, viewer, world, ghosts>>

Receive(w) ==
  /\ pc[w] = "reading" /\ net = "up"
  /\ LET c == job[w]  mine == slot[c] = jobSlot[w]  n == filled[c] IN
     /\ n < Parts
     /\ mem' = [mem EXCEPT ![jobSlot[w]][n] = c]
     /\ filled' = IF mine THEN [filled EXCEPT ![c] = n + 1] ELSE filled
     /\ pc' = [pc EXCEPT ![w] =
          IF n + 1 = Parts \/ closed \/ ~Wanted(c) THEN "finished" ELSE "reading"]
  /\ bad' = (bad \/ freed)
  /\ UNCHANGED <<at, slot, loading, unused, job, jobSlot, doomed, fail, life, viewer, world, falseAlarm>>

Break(w) ==
  /\ pc[w] \in {"opening", "reading"} /\ net = "down"
  /\ pc' = [pc EXCEPT ![w] = "failed"]
  /\ UNCHANGED <<shared, job, jobSlot, doomed, fail, life, viewer, world, ghosts>>

LetGo(w) == loading' = [loading EXCEPT ![job[w]] = FALSE]

Finished(w) ==
  /\ pc[w] = "finished" /\ LetGo(w)
  /\ failures' = 0 /\ failure' = IF RetryTries THEN FALSE ELSE failure
  /\ pc' = [pc EXCEPT ![w] = "idle"]
  /\ UNCHANGED <<at, slot, filled, unused, mem, job, jobSlot, doomed, life, viewer, world, ghosts>>

Recover(w) ==
  /\ pc[w] = "failed"
  /\ IF closed THEN UNCHANGED fail
     ELSE /\ failures' = Min(failures + 1, MaxFailures + 1)
          /\ failure' = (failure \/ failures + 1 > MaxFailures)
  /\ IF closed \/ LetGoBeforePause THEN LetGo(w) ELSE UNCHANGED loading
  /\ pc' = [pc EXCEPT ![w] = "pausing"]
  /\ UNCHANGED <<at, slot, filled, unused, mem, job, jobSlot, doomed, life, viewer, world, ghosts>>

Wake(w) ==
  /\ pc[w] = "pausing" /\ ~closed
  /\ IF LetGoBeforePause THEN UNCHANGED loading ELSE LetGo(w)
  /\ pc' = [pc EXCEPT ![w] = "idle"]
  /\ UNCHANGED <<at, slot, filled, unused, mem, job, jobSlot, doomed, fail, life, viewer, world, ghosts>>

----------------------------------------------------------------------------
Drop == /\ net = "up" /\ outages > 0 /\ net' = "down" /\ outages' = outages - 1
        /\ UNCHANGED <<shared, worker, fail, life, viewer, seeks, ghosts>>
Return == /\ net = "down" /\ net' = "up"
          /\ UNCHANGED <<shared, worker, fail, life, viewer, seeks, outages, ghosts>>

Reading == Ask \/ Take \/ Throw \/ Copy \/ Quit
Own(w) == Pick(w) \/ Gone(w) \/ Finished(w) \/ Recover(w) \/ Wake(w) \/ HangUp(w)
Network(w) == Connected(w) \/ Receive(w) \/ Break(w)

Next == Reading \/ Seek \/ Close \/ Drop \/ Return
        \/ \E w \in Workers : Own(w) \/ Network(w)

\* Once closed, nothing promises that a silent server ever answers.
Spec == /\ Init /\ [][Next]_vars
        /\ WF_vars(Reading) /\ WF_vars(Return)
        /\ \A w \in Workers : WF_vars(Own(w)) /\ WF_vars(~closed /\ Network(w))

----------------------------------------------------------------------------
(* What must always hold *)
RightBytes    == ~bad                     \* never the wrong part, never freed memory
FreedOnce     == users >= 0 /\ (freed => users = 0)
NoFalseAlarm  == ~falseAlarm
\* The chunk being waited for is never held only by a worker that pauses.
Busy          == {"opening", "reading", "finished", "failed"}
NotHeld       == (reader = "wait" /\ ~closed /\ loading[at])
                   => \E w \in Workers : pc[w] \in Busy /\ job[w] = at

(* What must happen in the end *)
MovieGoesOn   == <>(closed \/ reader = "done")
MemoryReturns == closed ~> freed
=============================================================================

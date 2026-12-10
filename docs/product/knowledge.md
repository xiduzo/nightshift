# Knowledge: product decisions

This page holds the product decisions about learnings: how Night Shift proposes a note,
which notes an agent gets, how a person retires and measures a kept note, and how Night
Shift tries and judges a note without a person.
`docs/knowledge.md` says how the feature works. PD n was ADR n until 2026-11-30.

## PD 37. Night Shift learns from runs that ended

Decided 2026-11-13. Built, 2026-11-13. Replaced in part by PD 51.

Every agent step of a run gets one instruction: "If you learned something about this
project that would help the next agent, add it to `learnings`". In practice this almost
never fires. One real project had 0 proposed learnings in about 680 agent steps. The whole
computer had 1 step that ever proposed one. An agent that is busy with its task does not
reflect.

The facts that teach something are in the run when it ends. A step failed and a later try
worked. A person answered a Gate and wrote why. An agent could not continue without a
person. A failure of the run before came back. Another agent can read these facts after
the run, with no other task.

Decisions:

1. **A seventh built-in agent, the Learner.** It is not a job of the Improver. The
   Improver takes only an agent with Night Shift's tools (PD 35), and its limits fit a
   chat (40 turns, 2 USD). A look back needs one answer, and it should run cheaply on a
   model. So the Learner takes an agent or a model, as the Explainer does. Its limits are
   10 turns and 0.25 USD. It has no tools and reads no files: the evidence is in its
   prompt (`learnFromRun`). Settings lists it, and Spend shows its cost apart.
2. **Only a run with a signal.** A pure check (`learningSignals`) reads the run and the
   run of the same flow that ended before it. The signals are a fix after a failed try, a
   fix since the run before, and the same failure as the run before. A step that needed a
   person is a signal too. So is a Gate that a person answered with a reason. A run
   without a signal costs nothing: no evidence is built, and no model is asked. A test run
   has no signal.
3. **The Walker looks back.** The computer that walks the run does it when the run ends: a
   Host for its own runs, a Device for the runs it walks. The transcripts are there. It
   uses that computer's choice for the Learner. The cost goes to the run's Space, in the
   name of that computer's owner (ADR 36). One look at a time.
4. **Bounded evidence.** The evidence holds the run's facts and steps, and the answers
   with their reasons. It holds the steps that went wrong with the last 60 lines of their
   transcripts, and what worked. It also holds the notes the project has (waiting and
   kept), so the Learner does not repeat them. 24 000 characters at most
   (`learningEvidence`).
5. **At most five notes, in the run's own file.** `learnings/proposed/<run id>.md`. The
   name cannot clash with a step's `<run id>.<step id>.md`. The Review page, the Gate of
   `kit:knowledge/review-learnings`, Keep and Delete already take it: it was the name
   before steps had files of their own. Its header says "What Night Shift learned from run
   <id>." An answer with no note writes nothing.
6. **Never kept by itself.** The notes wait for Keep or Delete, as a step's do. Close
   notes compare them too.
7. **On by default, off per project.** The switch "Learn from runs" is on the Review page.
   It is a setting of the project's knowledge document, so it holds for every computer of
   the Space. The learnings belong to the project's knowledge. The person who reviews them
   decides whether they want more. A switch per computer would leave a Host's runs to a
   setting that the Members of the Space cannot see.
8. **The step's own instruction stays.** An agent may still add `learnings` to its report.

Consequences:

- A look back costs one answer of the Learner. On an agent with no choice in Settings,
  that is a short session on the first agent that works. A model costs less.
- A run that ends again after a resume gets a second look. Its notes go to the same file.
  The Learner reads the notes that wait, so it does not repeat them.
- An older Host does not know `learner` rows of `answer_cost`. It ignores them, as ADR 36
  says for any agent it does not know.
- A legacy `<run id>.md` file from an agent shows on the Review page as learned from a
  run.

Not decided:

- Whether to keep a note when the Learner proposes it again and again.
- A look back at the runs that ended before this change.
- A signal for a run that a person stopped, or a Decision by a model that was unsure.
  PD 50 adds the signals `repeated-failure` and `same-answer`.

## PD 46. A kept note reaches the agent before it starts

Decided 2026-11-29. Built, 2026-11-29. Replaced in part by PD 52.

A person keeps or tells a learning: a short note about the project, in
`learnings/accepted/`. An Agent step got one line that names the knowledge folder and its
`INDEX.md`. So a kept note reached the next agent only when that agent searched for it, or
read the right file. An agent that is busy with its task seldom does. The person who kept
the note could not tell whether an agent ever saw it.

Research on agent memory says three things. A rule works when it arrives before the work
starts. It works in a small set with a limit, because a long list dilutes each rule. And
each use must leave a trace, or nobody can measure what a note changed.

Decisions:

1. **The kept notes are in the session brief.** An Agent step that gets the knowledge also
   gets the text of the kept notes, after the line that names the folder: "People kept
   these notes about this project. Follow them:" and one `- ` line for each note. The
   brief has no line that says who kept a note, and no file header.

   Changed, 2026-12-09. The intro is now: "People kept these notes about this project.
   Follow them. Each note has its day, and an older note can be out of date:". Each line
   has the day of the note after its id (PD 51, decision 7).
2. **A small set with a limit.** At most 12 notes and at most 2 000 characters of note
   text for each step (`MAX_STEP_NOTES`, `MAX_STEP_NOTE_CHARS`). The other notes stay in
   the folder, where a search finds them.
3. **The newest notes win.** A note is as new as the day in the line under it ("Kept by
   Ada on 2026-11-16."). A note with no such line is as new as the last change of its
   file. Two notes of the same age: the later file first, then the later line of a file. A
   note that does not fit is left out, and an older, shorter note can still fit.
4. **One parser.** `parseDatedLearnings` of `@nightshift/flows` reads the notes and their
   days, beside `formatPersonNote`, which writes that line. `parseLearnings` is that
   parser without the days. The format of the files does not change.
5. **Read after the reconcile, from the folder.** The computer that runs the step picks
   the notes after the reconcile before the step, from the files that the step may read
   (`openSessionKnowledge` and `stepNotes` of `knowledge/steps`). It reads at most the 500
   newest files of `learnings/accepted/`, and at most 1 MB of each.
6. **The view decides.** A step with `knowledge: false` gets no note. A step with a list
   of folders gets the notes only of the files in its view, so a list without
   `learnings/accepted` gives none. A project with no kept note gets no extra text.
7. **Every harness gets them the same way.** The notes are part of the instructions of the
   brief, so they arrive where the one line arrives. That is in the system prompt of
   Claude Code, and before the prompt of every other harness.
8. **Each use leaves a trace.** The session logs one event on its step,
   `KnowledgeNotesGiven`, with the id of each note it got and how many notes the limits
   left out. It is one more event of the family of `KnowledgeSearched` and
   `KnowledgeRead`: the same log, on the same step and session. An id is the first 16 hex
   characters of the SHA-256 of the note's words, in lower case with single spaces. So the
   same note has one id in every run, and the same words in two files are one note. A
   session that got no note, and left none out, logs nothing.
9. **A failure leaves the notes out.** When the notes cannot be read, the step starts
   without them and the computer logs a warning.

Consequences:

- A note that a person keeps reaches the next Agent step of the project, on any computer
  of the Space, with no search.
- A project with more than 12 kept notes gives its older notes only through a search. The
  event says how many were left out.
- The events can answer "which runs came before and after a note" and "which notes did no
  step get in 30 days". PD 48 and PD 49 read them.
- A change of a note's words gives it a new id. The count of the old id stops there.
- A note without a day is as new as its file. A sync that writes the file again makes its
  notes look new.
- `PROTOCOL_VERSION` is 4 (ADR 45). The shape of the peer protocol did not change, but its
  meaning did. A session item of a Device for a Host's run can now say which notes the
  session got. The exchange carries `KnowledgeNotesGiven`. A Host of version 3 would log
  that item as a read with no path. So a peer of version 3 waits for an update. The
  description of the event payload names the change for the version test.

Not decided:

- Which notes to give when a project has many: by the step's task, by how often a note
  helped, or by a person's choice.
- A page that shows which notes a step got, and which notes no step got.
- Whether a note that nobody got for a long time should go.
- Notes for a Command step, and for the assistants outside a run.

## PD 47. A kept note belongs to a project, a flow or a node

Decided 2026-11-29. Built, 2026-11-29 (engine and API). The pages come later.

Since PD 46, an Agent step gets the notes that people kept before it starts: at most 12
notes and 2 000 characters. Every kept note belonged to the whole project. A note about
one flow ("The import needs the VPN") then went to the agents of every other flow. It took
a place under the limit that a note for those agents needed.

The Learner (PD 37) reads one run of one flow, and its evidence names the nodes that
failed. It knows how far a note holds better than a person who reads the note later.

The owner asked to use LangChain and LangGraph technology where it fits. LangGraph has an
interface for long-term memory by namespace: `BaseStore`.

Decisions:

1. **Three scopes.** A kept note is of the project, of one flow, or of one node of a flow.
   A node is named as `node_memory` names one: the flow that the run started from, and the
   node's path. The path is the Subflow nodes from that flow and then the node.
2. **The scope is the path of the file, never the text.**

   | Scope | Folder |
   | --- | --- |
   | project | `learnings/accepted/` |
   | flow | `learnings/accepted/flows/<flow>/` |
   | node | `learnings/accepted/flows/<flow>/nodes/<node>/.../` |

   A flow name and a node id pass the rule for a name in the knowledge folder as they are,
   so no part is encoded. A file directly in `learnings/accepted/` is of the project. That
   is the shape of every note kept before this decision: no data changes. A file in a
   folder that is no flow's or node's is of the project too. `learning-scope.ts` in the
   layout of `@nightshift/flows` holds the rules.
3. **A step gets the narrowest notes first.** The notes of its node come first, then of
   the run's top flow, then of the project. In each, the newest come first, under the
   limits of PD 46. The same words in two scopes are one note, in the narrowest. A step of
   another flow gets no note of this flow. A session outside a run of a flow gets the
   project's notes only.
4. **The step's place travels with its knowledge request.** `knowledgeAt` (`flow`, `node`)
   goes to the Device that runs the session, beside `knowledge` and `knowledgeOnly`. It is
   part of version 4 of the peer protocol.
5. **A LangGraph store reads the kept notes.** `KeptNoteStore` extends `BaseStore` of
   `@langchain/langgraph-checkpoint`, over the files. A namespace is a scope
   (`[projectId, "project"]`, `[projectId, "flow", <flow>]`,
   `[projectId, "flow", <flow>, "node", ...<node ids>]`), a key is the id of a note, and
   the value is `{ text, keptOn, by, file }`. The files stay the only place the notes are.
   The store keeps nothing, so it is never older than the folder. It is our own small
   class behind a LangChain interface, as the vector store of the search is.
6. **The store reads only.** Keep, Tell and Delete write the files in their own use cases.
   They also hold the folder and take the note out of the proposed file. They write the
   header of a new file and the line that says who decided. A `put` of one value says none
   of that. And a delete of a kept note is no feature yet.
7. **A note that waits has its proposed scope on a line under it.** "For the flow
   nightly." or "For the node review/fix of the flow nightly." The line does not start
   with `- `, as the line that says who kept a note does not. So no reader counts it as a
   note. A note with no such line is proposed for the project.
8. **Who proposes which scope.** A step's own `learnings` are for the flow of its run. The
   Learner gives each note a scope: the project, the flow of the run, or one node of it by
   its id. Its prompt asks for the narrowest scope that is true. A note with no scope is
   for the flow of the run. A node is found among the steps of the run, and a node the run
   has no step of gives the flow.
9. **A note must stand alone.** The agent that reads a note does not see the run. The
   Learner's prompt forbids words that need the evidence ("this step", "the run above").
10. **The Learner sees the scopes of the notes the project has.** A note of a flow or a
    node has its scope in front in the evidence. So the Learner does not propose it again
    at another scope.
11. **Keep and Tell take a scope.** `settleNote`, `settleLearning` and `tellLearning` take
    `scope`. Without it, Keep uses the proposed scope and Tell the project. A scope must
    name a flow of the project. For a node, it must also name a path that leads from that
    flow through its Subflow nodes to a node. Any other is refused, and the note still
    waits.
12. **The review kit keeps the proposed scope.** Its shell puts each note in the folder of
    its scope. A file with no scope line goes whole, as before. The shell checks no flow:
    it takes a name that has the form of one, and no name with a `.` or a `/`.
13. **The lists say the scope.** Each learning that waits has `scopes`: the proposed scope
    of each note.

Consequences:

- A note that an agent or the Learner proposes is for one flow unless a person says
  otherwise. A person who wants it for the whole project must say so at Keep. Until the
  pages show the scope, only the API can.
- A flow that gets another name leaves its notes in the folder of the old name. No step
  gets them until a person moves the folder. The same holds for a node that gets another
  id, or that moves into a Subflow. PD 48 adds the move and the doubt `stranded`.
- A Keep of a note whose proposed flow or node went is refused. The person keeps it for
  another scope, or deletes it.
- A whole file with scope lines does not go whole: only its notes go, under its header.
  Other lines that a Command wrote in such a file do not go.
- A copy of the review kit from before this decision keeps each file whole, for the
  project. Its notes then reach every flow, and the lines of their scopes stay as text.
- The store reads the files of a scope at each step: at most the 500 newest for each
  scope. A project has far fewer.
- The store does not answer `put`, `delete` and `listNamespaces`. A caller of those gets
  an error.

Not decided:

- The pages that show a scope and let a person change it, on the web and on the phone.
- A scope for the notes close to a note (`nearTo`). Their file names say the folder.
- Moving the kept notes when a flow or a node gets another name.
- A scope for one item of an Each, or for one scope of a Since last run node.
- Which notes to give when a scope has more than the limit holds.

## PD 48. A kept note is retired, never deleted by a model

Decided 2026-11-29. Built, 2026-11-29 (engine and API). The pages come later. Amended,
2026-11-30: Keep of the review kit no longer keeps a note that replaces a kept note as a
new note, and no longer drops a note that retires one. It leaves both to wait in
`learnings/proposed/`, for the Knowledge page. Replaced in part by PD 51, PD 52 and PD 53.

A person keeps a note, and each step of its scope gets it before it starts (PD 46, PD 47).
Nothing ever left. A note did not expire, and no newer note took its place. A step gets at
most 12 notes, so each note that is wrong or old takes the place of a note that helps. A
wrong note is worse than no note: the agent follows it.

The Learner (PD 37) reads a run that went wrong. It can see that an agent had a note and
the step still failed. But it could only propose a new note, so a correction became a
second note beside the wrong one.

A flow or a node that gets another name leaves its notes in the folder of the old name
(PD 47). No step gets them, and nobody could see that.

Research on agent memory warns against a memory that a model edits by itself: one wrong
edit removes what a person decided, and nobody notices.

Decisions:

1. **A person retires a note. Nothing deletes one.** A retired note leaves
   `learnings/accepted/` for `learnings/retired/`, at the same path below it. So the
   folder still says its scope, and a restore puts it back there.

   | Scope | Folder of a retired note |
   | --- | --- |
   | project | `learnings/retired/` |
   | flow | `learnings/retired/flows/<flow>/` |
   | node | `learnings/retired/flows/<flow>/nodes/<node>/.../` |

2. **The file says who retired it.** The note keeps the lines under it, and gets one more:
   "Retired by Ben on 2026-11-29." When a newer note took its place, one more line says
   so: "Replaced by a newer note." The lines do not start with `- `, as the line that says
   who kept a note does not.
3. **Nobody reads a retired note.** `learnings/retired/` is hidden from every reader, as
   `learnings/proposed/` is: the Knowledge page, the index, the search and
   `read_knowledge` leave it out. No step gets its notes: the store of the kept notes
   reads `learnings/accepted/` only. No source fills the folder, because `learnings/` is
   Night Shift's own.
4. **A person restores a note.** It goes back to the path it had, without the lines of its
   retire. The next step of its scope gets it again.
5. **A person moves a note to another scope.** The note goes to the file of the same name
   in the folder of the new scope, with who kept it. This serves a note whose flow or node
   got another name, and a scope that was wrong. The new scope must name a flow and a node
   that the project has.
6. **The Learner proposes a change, and a person decides.** An item of its answer is a new
   note, a note that replaces a kept note, or a retire of a kept note. A retire has one
   sentence that says why. It names the kept note by its id (PD 46). At most five items in
   total. Its prompt allows a retire only when the evidence of this run contradicts the
   note. It asks for a replace before a new note that says nearly the same.
7. **The change is a line under the note that waits.** "Replaces the kept note `<id>`." or
   "Retires the kept note `<id>`." The line does not start with `- `, so every reader that
   knows only notes still reads the file. The `- ` line of a retire holds the reason. A
   note that replaces a kept note is proposed for the scope of that note.
8. **Keep applies the change.** Keep of a note that replaces one keeps the new note and
   retires the old one, with "Replaced by a newer note.", in one use case. Keep of a note
   that retires one retires it and keeps nothing. Delete changes nothing that is kept.
9. **A change to a note that is gone is dropped or refused.** The look back drops an item
   that names a kept note the project does not have. When the kept note goes while the
   proposal waits, Keep is refused, nothing changes, and the note still waits for a
   Delete.
10. **The Learner sees what the run's agents got.** The evidence lists the kept notes with
    their ids and scopes, and marks each note that a session of this run got
    (`KnowledgeNotesGiven`). The evidence stays within 24 000 characters.
11. **The event says where the step is.** `KnowledgeNotesGiven` also has `flow` and `node`
    for a session of a flow's run. So the log says which scopes a session was in. It is
    part of version 4 of the peer protocol, which no install runs yet.
12. **The apps get a list of the kept notes.** Each note has its id, text, scope, who kept
    or told it, the day and its file. It also has how many steps got it in the last 30
    days and when last, and a doubt. A second list has the retired notes.
13. **Doubt is derived, never stored.** A kept note is doubted for one of three reasons,
    in this order:

    | Doubt | When |
    | --- | --- |
    | `stranded` | The project no longer has the flow or the node of its scope. |
    | `left-out` | Sessions in its scope got kept notes for 30 days or more, and none of them got this note in the last 30 days. The 30 days start at the first session in its scope after the day it was kept. |
    | `unused` | It was kept more than 30 days ago, and no session in its scope got kept notes in the last 30 days. |

    Each read computes it from the flows and the log. Nothing retires a note for a doubt:
    it only shows to the person.

    Corrected, 2026-12-09: the first wording of `left-out` was "in the last 30 days, after
    the day it was kept, and none of them got this note". One session a day after the keep
    was enough. PD 52 retires a note for this doubt with the words "No step got it for 30
    days.", so the rule now needs the 30 days.
14. **The same role as Keep.** Retire, restore and move need a role that may start runs.
    Every Member reads the lists.

Consequences:

- A wrong note stops reaching agents as soon as a person retires it. The file still says
  what it was, who kept it and who retired it.
- A retired note syncs to every computer of the Space, as each file of the knowledge does.
  It takes space until someone removes the file by hand.
- The doubt reads the log of the computer that answers. A Device that did not walk a run
  has its events only after the Host sent them.
- A step with `knowledge: false`, or with a list of folders without `learnings/accepted`,
  logs no event. So the doubt counts only the sessions that could get a note.
- An event from before this decision has no `flow` and `node`. It counts for the notes of
  the project only.
- A file names the day a note was kept, not the hour. A session counts for the doubt from
  the next day on.
- The review kit runs where no TypeScript does, and it changes no kept note. Since the
  amendment of 2026-11-30, its Keep leaves a note that replaces or retires a kept note to
  wait. A person decides it on the Knowledge page.
- A page from before this decision shows a retire as a note whose text is the reason. Its
  Keep retires the kept note.
- `keepLearning` and `deleteLearning` now name the person who decides, so a retire by a
  whole file's Keep says who did it.

Not decided:

- The pages that list the kept and the retired notes, on the web and on the phone.
- Removing a retired note for good, and how long a retired note stays.
- Merging two kept notes that say the same.
- A retire by a rule, such as a note that no step got for a long time.
- Moving the notes by itself when a flow or a node gets another name.

## PD 49. A kept note is measured from the first run that got it

Decided 2026-11-29. Built, 2026-11-29. Replaced in part by PD 52.

A kept note reaches each step of its scope before the step starts (PD 46, PD 47). A person
can retire it, and the Learner can propose that (PD 48). But nobody could see whether a
note helped. The only facts about a note were how many steps got it, and a doubt when none
did. A retire rested on one run that went wrong.

The dashboard already compares the runs of a flow before and after a change of the flow.
It compares the runs since the change against the 10 runs before it. It gives a verdict
only from 3 runs on each side (Q17 of `docs/research/dashboards-2026-11.md`). A kept note
is a change of the same kind: from one moment on, the agents of a flow know one more
thing.

Decisions:

1. **A note starts to count in a flow at the first run that got it.** The moment is the
   start of the first run of that flow in which a step got the note
   (`KnowledgeNotesGiven`). The log gives it, with one read for a project. Nothing stores
   it. A run counts for its own flow, also when a step of a flow it called got the note. A
   quick run counts for no flow.
2. **The comparison is that of a change of the flow.** The flow's own ended runs from the
   moment on, against the 10 runs before it, with the same numbers. One function gives the
   runs of both comparisons (`runsAround`), and one function compares them
   (`compareRuns`). A test run and a run as a Subflow do not count.
3. **Counts, and no verdict under 3 runs.** Each side has its counts. With fewer than 3
   runs on a side the verdict is `few`, as for a change.
4. **A change of the flow in the same time is said.** `flowChanged` is true when a person
   changed the flow between the first run compared and now. The comparison still shows.
   The person knows that the difference is not the note's alone.
5. **A note has at most 3 flows.** The flow with the most runs comes first.
6. **Nothing judges a note.** The Kept notes page shows the counts in one line for each
   flow, with no "better" or "worse". The timeline of a flow shows the first run that got
   a note as a mark of its own kind. A second table compares the runs. Nothing retires a
   note for its numbers.
7. **The Learner sees the comparison.** In its evidence, a kept note that the run's agents
   got has the counts for the flow of the run in one line. Its prompt takes them as more
   evidence for a replace or a retire, never as the only reason. It takes them as no
   evidence when the runs are too few or the flow changed too.
8. **The dashboard compares, and the knowledge gives the moments.** The knowledge reads
   the moments of the kept notes (`Knowledge.noteMoments`). The dashboard compares
   (`Dashboard.readNoteEffects`). The API and the daemon pass the moments on. So the
   dashboard imports no knowledge.

Consequences:

- The comparison does not prove a cause. Other things change in the same time: the
  project, the model, a service that is down. The page shows a change of the flow, and no
  other change.
- When the first run that got a note was a test run, the moment is the start of that run.
  The runs compared start at the next run that counts.
- A note that moved to another scope keeps its id, and so its moment.
- A note with new words has a new id, and starts to count again.
- The log of the computer that answers gives the moments. A Device that did not walk a run
  has its events only after the Host sent them.
- Each read of the Kept notes page and of an opened flow row reads the events of the notes
  of the project. Nothing caches it.

## PD 50. The Learner reads the last runs of a flow

Decided 2026-11-29. Built, 2026-11-29. Amended, 2026-11-30: a pattern asks the Learner
once. A note for the failing node now holds `repeated-failure` back too. Both
`repeated-failure` and `same-answer` are held back when the pattern already held before
the run. So decision 4 no longer holds as written. See "Learnings from runs that ended" in
`docs/knowledge.md`.

The look back at a run that ended (PD 37) read the run and the one run of the same flow
before it. So it saw a failure that came back once, and no more. A step that failed 3
nights of 5 looked the same as one that failed twice. And a Gate where a person gives the
same answer each night gave no signal at all, unless the person wrote a reason.

The dashboard already finds that pattern at a Gate for the next changes to try. The
pattern is at least 4 answers of a person in the last 30 runs of a flow. Of those answers,
4 of 5 are the same.

Decisions:

1. **The look back reads the last 5 runs of the flow.** They are the runs of the same flow
   that ended before the run, without test runs, among the last 50 runs of the project.
   The evidence lists them, one line each: when the run started, how it ended, where it
   failed, and what a person answered at a Gate. The lines take 2 400 characters at most,
   in the 24 000 characters of the evidence.
2. **`repeated-failure`.** The run failed at a node where at least 3 of the last 5 runs
   failed: this run and the 4 before it.
3. **`same-answer`.** A person answered a Gate in this run. In the last 30 runs, a person
   also gave the same answer at that Gate at least 4 times. That answer came 4 of 5 times
   or more. Those are this run and the 29 before it. The dashboard and the look back ask
   one function (`sameAnswer` of `run-status`), with one window (`PATTERN_RUNS`). Only for
   a run in which a person answered a Gate does the look back read more than 5 runs.
4. **A Gate with a note asks nothing more.** `same-answer` is held back while the project
   has a note for the node of that Gate, kept or waiting. A retired note holds nothing
   back. The look back decides it with the notes it reads for the evidence, before it asks
   a model.
5. **No signal, no model.** The signals are pure functions over the runs. A run without
   one builds no evidence and asks no model, as before.
6. **A rule that can be checked, and never an answer for a person.** For `same-answer`,
   the prompt asks for one note for the node of the Gate. The note states the rule the
   person seems to apply, with the counts. It forbids a note that tells an agent to skip a
   Gate, to answer a Gate or to decide for a person. For `repeated-failure`, it asks for a
   note only when the evidence shows a cause. The answer still has at most 5 items.
7. **No step reads the runs before it.** Only the Learner does. A tool that lets a step
   read earlier runs stays open.

Consequences:

- A flaky step and a Gate that a person always answers the same way now give a proposed
  note, which a person keeps or deletes.
- Each run that ends reads up to 5 more runs, and up to 29 more when a person answered a
  Gate in it. The reads are local.
- Since the amendment of 2026-11-30, a pattern asks the Learner once, not for each run
  while it holds.
- The pattern at a Gate now shows in two places: as a next change to try on the dashboard,
  and as a proposed note. They rest on one rule.
- The evidence lists 5 runs, also when the `same-answer` signal counted 30. The signal's
  line has the counts.

## PD 51. A learned note goes on trial without a person

Decided 2026-11-30. Built, 2026-11-30: the mode, the trial, where
a new note goes, and what a step gets and reports.
PD 52 has the
rules that end a trial. Replaced in part by PD 53: where the mode is set.

Night Shift learns notes from runs: the Learner after a run that ended
(PD 37), and an agent in its step report. Until now each note waited for a
person, who kept or deleted it (PD 37, decision 6). A change to a kept note
waited for a person too (PD 48, decision 6).

So the memory grew only as fast as a person reviewed it. A project that ran
each night had notes that waited for days, and the agents of the next night
did not have them. The person did the work that Night Shift is for: they
watched it.

The owner decided on 2026-11-30: a person no longer decides on each
learning. Night Shift tries a note, measures it, and keeps or retires it.
The person sees only the exceptions.

A note is text that an agent follows. Text from outside the project can
hold words that a stranger wrote for an agent. And a note that a person
wrote is a decision of that person. Both need a person.

Decisions:

1. **A project learns in a mode: `off`, `ask` or `auto`.** The mode
   replaces the switch "Learn from runs". It is a setting of the project's
   knowledge document (`learning`), so it holds for every computer of the
   Space. `auto` is the default.

   | Mode | What Night Shift does |
   | --- | --- |
   | `off` | It learns nothing: it does not look back at the runs that ended, and it files no note of a step report. |
   | `ask` | Each note waits for a person, as before this decision. |
   | `auto` | It tries a note without a person. Only the exceptions wait. |

   A document with the old switch is converted when it opens: off becomes
   `off`, on becomes `auto`, and the old setting goes. Night Shift logs
   what it removed. A mode that a person chose since stays. Each computer
   of the Space does the same to its copy, so the copies agree. The
   document stores `off` or `ask` only: no setting means `auto`.
2. **A note has a fourth state: on trial.** The folder is the state, as
   before. A note on trial is in `learnings/trial/`, at the path of its
   scope, as a kept note is in `learnings/accepted/` (PD 47).

   | State | Folder |
   | --- | --- |
   | waits for a person | `learnings/proposed/` |
   | on trial | `learnings/trial/` |
   | kept | `learnings/accepted/` |
   | retired | `learnings/retired/` |

   Under the note, one line says since when: "On trial since 2026-11-30."
   No person and no agent reads the folder. A source does not fill it.
3. **A note has an origin: `told` or `learned`.** A note that a person told,
   or changed with "Change it", is `told`. It is in the file of that person
   (`told-<person>.md`), with "Told by". Every other note is `learned`,
   also when a person kept it in a review. Nothing stores the origin: the
   file says it.
4. **In the mode `auto`, a new learned note goes on trial**, in the scope of
   its flow or its node. This holds for both writers: the Learner and the
   report of a step. A note waits for a person in `learnings/proposed/`
   when one of these holds, in this order:

   | Reason | When |
   | --- | --- |
   | `outside-text` | The run read text from outside. For a report: the session of that step did, before the report. |
   | `told-note` | It replaces or retires a note that a person told. |
   | `retires` | It retires a kept note that is gone. |
   | `project-scope` | It is for the full project. |

   The note has its reason on a line under it: "Waits for a person: the
   run read text from outside." A note that replaces a kept note which is
   gone waits too. A note that retires a kept note which Night Shift
   learned does not wait and is not filed: it is one report that the kept
   note is wrong (PD 52).
5. **"Read text from outside" is one rule over the transcripts.** The event
   log names no tool, so the rule reads the transcript of each step
   (`readOutsideText`). It reads as outside: a Web request step, a web
   tool of an agent by its name, a tool of an MCP server that is not Night
   Shift's own, and a shell command that names `curl`, `wget` or a web
   address. A transcript that cannot be read counts as outside, and so do
   the flows of a project that cannot be read. In a project with a web,
   link or agent source, a call of `read_knowledge` counts as outside too
   (PD 52).

   | Harness | Web tools, by name |
   | --- | --- |
   | Claude Code | `WebFetch`, `WebSearch` |
   | OpenCode | `webfetch`, `websearch`, `codesearch` |
   | Codex, Grok Build | `web_search` |
   | An ACP agent | the kind `fetch` |
6. **A note that replaces a kept note is tried in its place.** The note on
   trial names the kept note under it: "Replaces the kept note `<id>`."
   While the trial runs, a step gets the new note and not the old one. The
   old note stays in its file. When the trial ends well, the old note is
   retired with "Replaced by a newer note." When it fails, the old note
   continues.
7. **The brief has two blocks.** The kept notes keep their intro. The notes
   on trial get: "Night Shift learned these from earlier runs. Check each
   one before you use it: each note has its day, and an older note can be
   out of date. If one is wrong, name it in your report." Each note has a
   short id in brackets: the first 6 characters of its id (PD 46). When
   two notes of a step start the same, each has its whole id.

   Changed, 2026-12-09. The intro did not name the day. Each line now has
   the day of the note after its id: `- [a3f9c2] 2026-11-16: <text>`. An
   agent saw a note of a month ago and a note of today as equal, and a
   note that held the state of one day read as a rule. The day does not
   count in the 2 000 characters.
8. **A step report can name the notes.** It has two optional lists of
   short ids: `helped` and `wrong`. Night Shift keeps only the ids of notes
   that the step got. A note in both lists is wrong. The step logs one
   event, `KnowledgeNotesJudged`, with the full ids, on its step and its
   session.
9. **Night Shift ends a trial, with its name on the note.** `keepTrialNote`
   moves the note to `learnings/accepted/` with "Kept by Night Shift on
   2026-11-30." `retireNoteByRule` moves a note on trial, or a kept note
   that was learned, to `learnings/retired/` with "Retired by Night Shift
   on 2026-11-30." and one sentence that says why. A rule never retires a
   told note. A retired note is not deleted, and a person can restore it.
   PD 52 says when each one happens. When the note replaces a kept note,
   the new note is kept first and the old one is retired after. A failure
   between the two leaves both. No person asks for these two, so they take
   no actor and check no role.
10. **A project that leaves the mode `auto` has no note on trial.** When a
    person changes the mode from `auto` to `ask` or `off`, each note on
    trial waits for a person in `learnings/proposed/` (`setLearningMode`). It
    keeps its scope and the kept note it replaces. The line under it says
    why: "Waits for a person: the project no longer learns in the mode
    auto." (`mode-changed`). The note is written there first and leaves
    `learnings/trial/` after: a failure between the two leaves a note
    twice, never lost. A later change to `auto` does not put these notes
    on trial again: a person decides on each.
11. **A note is a lasting rule, not the status of one day.** Added
    2026-12-09, by the owner's default in the accuracy series. Most notes
    of a project come from the one sentence of the step report, and a part
    of them held the state of one ticket or one day. So the sentence now asks for a rule that a later run of the step
    needs and that still holds next month: when it applies, what to do and
    why. And Night Shift reads the words of a new note of a step report or
    of the Learner before it files it (`noteRefusal`, no model). A note
    that is too short, that is mostly ids, that needs another text to make
    sense, or that holds the status of one day or one item is not filed,
    in the modes `ask` and `auto`. The rule refuses only the clear cases:
    a refused learning is lost. Each refusal is a `KnowledgeNoteChanged`
    with the change `refused` and its reason. A note that a person tells
    is never refused.
12. **One step report carries at most 4 notes.** Added 2026-12-10, in the
    accuracy series. The limit was 10. A report with many notes fills the
    trial queue of its flow, and a note that waits in a long queue gets no
    step. Night Shift takes the first 4 notes of a report and drops the
    others. A lower limit dropped more notes that later helped a step than
    chance explains. The place of a note in its report says nothing about
    its worth, so the limit only stops a report that lists everything.

What this replaces:

- PD 37 quotes the first sentence of the step report about `learnings`.
  Decision 11 replaced that sentence.
- PD 37, decision 6: "Never kept by itself. The notes wait for Keep or
  Delete, as a step's do." It now holds in the mode `ask` only.
- PD 37, decision 7: "On by default, off per project. The switch 'Learn
  from runs'". The mode replaces the switch.
- PD 48, decision 6: "The Learner proposes a change, and a person
  decides." A replace of a learned note goes on trial in the mode `auto`.
  A retire of a learned note is one report that the note is wrong
  (PD 52). A change of a note that a person told still waits for a person.
- PD 48, decision 1: "A person retires a note." Night Shift can retire a
  learned note too. "Nothing deletes one" still holds.
- PD 46, decision 1: "one `- ` line for each note". Each line now has the
  short id of its note, and the notes on trial are a second block.

Consequences:

- A note from a run reaches the agents of the next run of that flow, with
  a warning that nobody checked it.
- A step in a project that reads the web learns nothing without a person.
- The rule for text from outside does not see everything. It does not see
  a knowledge file that an agent reads from the folder with its own tool:
  the path of a file does not say its source. It does not see a tool call
  of an ACP agent that names its kind `other`, or a program that fetches
  by itself.
- A step outside a run of a flow learns for the full project. So its notes
  wait for a person in every mode.
- A change of a note's words gives it a new id (PD 46). So a note on trial
  that replaces a kept note starts its own count.
- An older Night Shift does not know `learnings/trial/`. It does not give
  those notes to a step, and it does not hide the folder from a search or
  from the Knowledge page. It does not know `KnowledgeNotesJudged`, the
  setting `learning` or the lines under a note.

Not decided:

- When a trial ends, and what retires a kept note (PD 52).
- Which notes a step gets when a scope has more than the limit holds.
- The pages that show what Night Shift learned, tried and retired.
- A record of where each knowledge file came from, so the rule for text
  from outside can read it.

Where:

- `packages/flows/src/kits/knowledge/learning-file/learning-file.ts`
- `packages/flows/src/kits/knowledge/layout/learning-scope.ts`
- `packages/engine/src/knowledge/learnings/domain/route.ts`
- `packages/engine/src/knowledge/learnings/application/file-learned-notes.ts`
- `packages/engine/src/knowledge/learnings/application/set-learning-mode.ts`
- `packages/engine/src/knowledge/kept/application/keep-trial-note.ts`
- `packages/engine/src/knowledge/kept/application/retire-note-by-rule.ts`
- `packages/engine/src/knowledge/steps/domain/step-notes.ts`
- `packages/engine/src/knowledge/sync/adapters/out/yjs-knowledge-documents.ts`
- `packages/agents/src/knowledge/domain/brief.ts`

## PD 52. Night Shift judges a note by what the runs did

Decided 2026-11-30. Built, 2026-11-30. PD 53 has the pages that show
it.

A note that Night Shift learned goes on trial without a person
(PD 51). PD 51
did not say when a trial ends. Until it ends, a note stays on trial, and
the steps of its scope get it with a warning.

Night Shift has three facts about a note:

- Which steps got it (`KnowledgeNotesGiven`, PD 46).
- What the report of a step said of it: it helped, or it is wrong
  (`KnowledgeNotesJudged`, PD 51).
- How the runs of a flow went before and since the first run that got it
  (PD 49).

A project has few runs. A flow that runs each night has 5 runs in a week.
Numbers of 5 runs do not prove that a note helps. So the rules below ask
less: a note is retired when there is a sign that it harms, and it is kept
when there is none.

Decisions:

1. **The rules run when a run ends.** The computer that walks the run runs
   them, after the look back at that run (PD 37), one run at a time. They
   run in the mode `auto` only. A project in the mode `ask` or `off` has
   no note on trial (PD 51, decision 10). A test run starts no rule. Each
   rule runs on its own: Night Shift logs a rule that fails, and the next
   rule still runs. A note that cannot be changed stays as it is, and the
   next run tries again.
2. **A note on trial gets a verdict when a run of its flow ends**
   (`judgeTrial`). The first rule that holds decides:

   | Order | When | Verdict | Reason |
   | --- | --- | --- | --- |
   | 1 | 2 steps that got it say that it is wrong | Retired: "Steps reported it wrong." | `wrong-reports` |
   | 2 | A person changed the flow after the first run that got it | The count starts again from that change |  |
   | 3 | Fewer than 5 runs got it, or those runs are all on 1 day | The trial goes on |  |
   | 4 | More steps called it a help than called it wrong | Kept | `helped` |
   | 5 | 10 runs got it, and fewer runs finish or a person steps in more often without a plan | Retired: "Runs were worse with it." | `runs-worse` |
   | 6 | 5 steps that got it gave a report, and none called it a help | Retired: "No step said that it helped." | `not-helped` |
   | 7 | 10 runs got it, the first one 7 days ago or more, no step called it wrong, and the note can not expire | Kept | `not-worse`, or `few-runs` when the runs are too few to compare |
   | 8 | 20 runs got it, and no step called it a help | Retired: "No step said that it helped." | `not-helped` |
   | 9 | Else | The trial goes on |  |

   The runs that count are the flow's own ended runs in which a step got
   the note. A test run and a run as a Subflow do not count. A run in
   which no step got the note does not count. The count starts again once,
   from the last change of the flow. A note on trial whose file has no day
   of its trial is judged by all the runs that got it.

   Changed, 2026-12-09. The first table kept a note after 5 runs that got
   it, or after 14 days, when the runs were not worse. So one busy night
   could end a trial, and a note was kept with no step that called it a
   help. Now:

   - The 5 runs must be on 2 days or more. One busy night is not a trial.
   - A step that got the note and called it a help keeps it (`helped`).
   - A note that no step reports on needs 10 runs over 7 days with no
     wrong mark, and it must be a note that can not expire.
   - 2 steps that call it wrong retire it. Before, 2 runs.
   - 5 reports with no help, or 20 runs with no help, retire it
     (`not-helped`).
   - "Worse" needs 10 runs. Before, 5.
   - The 14 days are gone. A note that no step gets is not judged. The
     tidy of decision 8 retires it for its doubt.
3. **"Worse" is the rule of a change of the flow.** The comparison is that
   of PD 49: the runs from the first run that got the note, against the 10
   runs before it. A number moved when it changed by 10 percent or more.
   With fewer than 3 runs on a side, the runs are too few to compare. Two
   numbers retire a note: the share of the runs that finish, and the
   step-ins without a plan for each run. Cost, wait and work time retire
   none.
4. **A step that calls a note a help keeps it.** A step that got the note
   names it in `helped` of its report. That is the proof of a trial.

   Changed, 2026-12-09. The first decision was: "Not worse" keeps a note,
   the rules do not ask that a note helps. That kept a note that did
   nothing, and a note that held the state of one day. The numbers of a
   few runs are still weak. So "not worse" keeps a note only after 10 runs
   over 7 days, only with no wrong mark, and only when the note can not
   expire: it holds no day, no version and no key of one item.
5. **A report counts once for each run.** The last report of a session
   counts. Two sessions of one run that call a note wrong are one run. Two
   sessions of one step are one step that got the note. The record of a
   note counts the last 30 days of the log. For a note on trial, the
   wrong marks count by step since 2026-12-09 (decision 2): two steps of
   one run are two.
6. **A retire that the Learner asks for is one report.** In the mode
   `auto`, a note of the Learner that retires a kept note which Night Shift
   learned is not filed. The look back logs one `KnowledgeNotesJudged` on
   the run, with the kept note as wrong. So one run does not retire a note:
   a second run must say the same. A note that retires a note which a
   person told still waits for a person.
7. **A kept note is retired after 2 runs call it wrong in 30 days**, when
   Night Shift learned it. For a note that a person told, Night Shift
   writes a note that waits: "Steps of 2 runs reported this note wrong."
   It retires the told note when a person says so. It asks once in the 30
   days.
8. **Night Shift tidies once a day at most** (`tidyNotes`), at the end of
   a run, on the computer that keeps the Space: its Host, or the computer
   of a Space with no Host. Only that computer has the whole log.
   - A kept note that Night Shift learned and that has a doubt (PD 48) is
     retired with that reason: `stranded` ("Its flow or its step is
     gone."), `unused` ("No step ran where it applies for 30 days.") or
     `left-out` ("No step got it for 30 days."). The 30 days of
     `left-out` start at the first step in the scope of the note after the
     day it was kept. A step marks only a note that it got, so a note with
     a helped mark in the last 30 days is never `left-out`.
   - A note that waits for a person with no reason goes where the mode
     `auto` sends a new note (PD 51). It counts as a note of a run that
     read no text from outside: nothing recorded what such a run read.
   - While the computer has no flow of the project, no note is retired as
     `stranded`.
   - A note that waited is filed first and leaves its file after. A
     failure between the two leaves a note twice, never lost.
   - Until the devices runtime of a computer connects, that computer keeps
     no Space and does not tidy.
9. **The first tidy is the start of the mode `auto` for a project.** It
   does what each tidy does. It also logs one line with its counts. No
   other step exists for a project that learned in another way before.
10. **A rule never retires a note that a person decided on.** A note that a
    person told or changed stays. A note that a person restored after a
    retire of Night Shift stays too: the last thing Night Shift did with it
    is a retire, and it is kept.
11. **The same note is kept once.** A new note that says what a kept note
    or a note on trial says is not added. The other note gets a "seen
    again". The notes compared are those of the project, of the flow of the
    run and of the nodes of that flow.

    Changed, 2026-12-09. The first rule compared only a note of a step
    report, only in the mode `auto` and only by meaning (`closeNotesAt` of
    the embedding model): "Without search by meaning, the note is added."
    Three things were wrong with it. A project without search by meaning
    compared nothing. A note of the Learner was never compared. And the
    model calls a note and its opposite close: on written pairs, it called
    38 of 40 notes with a "not" or with another object the same as the
    first note. Now:

    - The compare is by words first, with no model, for a step report and
      for the Learner, in the modes `ask` and `auto` (`sameWords`). Two
      notes are the same when they share 60 % of their words, or 80 % of
      the words of the shorter one.
    - Two notes are never the same when one has a "not" more than the
      other, when each has a number, a path or a name that the other
      lacks, or when they differ in one word on each side.
    - The model is asked after the words, when search by meaning is on,
      and only about notes that pass those three rules. One call of at
      most 10 seconds, for the new note and at most 15 notes that have no
      vector yet.
    - A note that says what a retired note said does not come back, when a
      person retired it or when Night Shift retired it as wrong, worse or
      replaced. The change is `refused`, with the reason `retired-before`.
      A note that was retired because no step got it can come back.
    - A report that says one thing twice files it once.
    - A note that a person tells is not compared.
    - A retire takes every copy of the note out of its file. Before, a file
      that held one note twice kept the second copy, so the note was kept
      and retired at once, and steps still got it.
12. **A step gets the notes with the better record first.** The scope
    still comes first: the node, the flow, then the project (PD 47). In a
    scope: the share of the reports that say the note helped, then the
    newest. Of the 12 places, notes on trial get at most 4 first, so that
    a trial can be judged.

    Changed, 2026-12-09: the first rule was a count, "the reports that a
    note helped minus the reports that it is wrong, then the steps that
    got it". A note that steps got often had the most reports, so it kept
    its place and a new note could not pass it. The share is
    (helped − wrong + 0.5) / (steps + 3), where "steps" counts the steps
    that got the note and that reported on at least one of their notes.

    Changed, 2026-12-10: the 4 places of the notes on trial go to the
    notes that the fewest steps got in the last 30 days. Before, the 4
    notes with the best share, then the newest, held the places, and a
    scope with more notes on trial did not show the others.
13. **Each change is an event on a run.** `KnowledgeNoteChanged` has the
    id of the note, what happened (`trial-started`, `kept`, `retired`,
    `seen-again`, `waits`, and since 2026-12-09 `refused`), the scope, the
    file and the reason. A tidy logs `KnowledgeTidied` with its counts. The
    events are on the run whose end started the rule, or on the step whose
    report did. So the exchange carries them to the other computers of the
    Space. A change that cannot be logged is not in the report of what
    Night Shift learned. The note is changed all the same.
14. **Nothing is deleted.** A retired note is in `learnings/retired/`
    (PD 48). Undo is `restoreNote`, with the file and the id that the
    event has.
15. **A read of a knowledge file can be text from outside.** In a project
    with a web, link or agent source, a call of `read_knowledge` by a step
    counts as a read of text from outside (PD 51, decision 5). A note of
    that step waits for a person.
16. **The mode `off` learns nothing.** A note of a step report is not
    filed in that mode.
17. **`PROTOCOL_VERSION` is 5** (ADR 45). The shape of the peer protocol
    did not change, but its meaning did: the knowledge has
    `learnings/trial/` and a mode, a brief names its notes by short ids,
    and the exchange carries `KnowledgeNotesJudged`, `KnowledgeNoteChanged`
    and `KnowledgeTidied`. A peer of version 4 waits for an update.
18. **Night Shift restores the notes that the one-day rule retired.**
    Added 2026-12-10, in the accuracy series. Until 2026-12-09 the tidy
    retired a kept note as `left-out` one day after its keep (decision 8).
    Night Shift corrects that once for each project, at the first end of a
    run after the update (`correctNotes`).
    - It restores only a note that the rule of 30 days does not retire,
      whose flow and step exist, and that is a lasting rule (PD 51,
      decision 11). A note with a helped mark passes that last check: a
      step proved it.
    - Of notes that say the same, one stays: a note that a person told,
      then the note with the most helped marks, then a note that is kept
      or on trial now, then the newest. The others are retired with
      "Another note says the same." (`same-note`). This also retires the
      extra copies among the kept notes and the notes on trial.
    - A note that a person kept is kept again. A note that Night Shift
      kept goes on trial again from the day its first trial started, and
      the rules of this PD judge it with its real marks. No note is kept
      without proof.
    - A restored note has 30 days before a doubt retires it again. Its
      last change is `restored` with the reason `rule-corrected`, so the
      rules still judge it. The Notes page says: "Night Shift restored it.
      A rule retired it too early."
    - Before it changes a note, it copies the folder `learnings/` beside
      the knowledge folders. It logs each change and one line with the
      counts. No note is deleted (decision 14).

What this replaces:

- PD 48, decision "Nothing retires a note for a doubt": the tidy does,
  for a note that Night Shift learned.
- PD 49, decision 6: "Nothing judges a note." A note on trial is judged.
  A kept note is still never retired for its numbers.
- PD 46, decision "the newest first": the better record comes first.
- PD 51, decision 4: the reason `retires` for a retire of a learned note.
  That retire is now one report. The reason stays for a retire of a kept
  note that is gone.

Consequences:

- A trial takes 2 days or more. A flow that runs once a week ends a trial
  after 5 weeks at the earliest.
- A note that does nothing is retired after 5 reports, or after 20 runs.
- A note that no step reports on, in a flow whose agents write no report,
  is kept after 10 runs when it can not expire.
- A flow that a person changes each week never ends a trial by its
  numbers. The reports still can.
- A note that no step gets stays on trial until the tidy retires it.
- Close by meaning does not mean the same. Two notes about one thing that
  disagree are close too (`docs/knowledge.md`, "Close notes"). The words
  decide first, so a step report that contradicts a kept note goes on
  trial (decision 11, changed 2026-12-09).
  A "seen again" changes no verdict: it is a count for a person.
- The record at the pick costs one read of the log for each session that
  starts.
- A step does not get the notes closest in meaning to its work. The
  knowledge does not have the text of the work when it picks, and a model
  call for each step is too much.
- A computer that walks a run judges with its own log. A Device that has
  few events of a flow counts fewer runs, so its trial goes on longer.
- The rule for text from outside still does not see a knowledge file that
  an agent reads from the folder with its own tool, or the part of a file
  that `search_knowledge` gives. The sources of the kinds folder, files,
  git, GitHub wiki, Jira and Confluence count as text of the project.

Not decided:

- The pages that show what Night Shift learned, with Undo.
- A record of where each knowledge file came from.
- A way to merge two kept notes that say the same.

Where:

- `packages/engine/src/knowledge/judge/domain/verdict.ts`
- `packages/engine/src/knowledge/judge/domain/record.ts`
- `packages/engine/src/knowledge/judge/application/judge-run-notes.ts`
- `packages/engine/src/knowledge/judge/application/tidy-notes.ts`
- `packages/engine/src/knowledge/learnings/adapters/in/follow-ended-runs.ts`
- `packages/engine/src/knowledge/learnings/application/file-learned-notes.ts`
- `packages/engine/src/knowledge/search/application/find-note-close-to.ts`
- `packages/engine/src/knowledge/steps/domain/step-notes.ts`
- `packages/engine/src/contract/step-knowledge/step-knowledge.ts`
- `packages/refusal/src/version.ts`

## PD 53. The Knowledge pages show what Night Shift learned

Decided 2026-11-30. Built, 2026-11-30.

Night Shift tries, keeps and retires a note without a person (PD 51,
PD 52). The pages of Knowledge still asked a person to check each note:
a count of notes "to check", a mark on each doubted note, and the choice
of the mode on the Review page. The owner decided that the knowledge of a
project must not ask for this attention. The pages show insights and
settings first, and the internals after.

Decisions:

1. **The overview shows what Night Shift learned.** Under the Ask and
   Tell box, **What Night Shift learned** covers the last 7 days: the
   notes that went on trial, the notes that were kept, the notes that
   Night Shift restored (PD 52, decision 18, since 2026-12-10), and the
   notes that a rule retired. Notes retired as `same-note` are one count
   with a link to the Notes page, not a row each (since 2026-12-10). Each retired note has its reason and **Undo**
   (`knowledge.learned`, `knowledge.restoreNote`).
2. **Needs you holds only the exceptions.** It shows the notes that wait
   for a person, one at a time, each with why it waits. When no note
   waits, the block is absent. In the mode `ask` it holds every new note.
3. **On trial now is a short list.** A note shows where it applies and
   how far its trial is. A person can end a trial by hand.
4. **A person keeps a note on trial by hand.** `knowledge.keepNote` moves
   the note to `learnings/accepted/` with "Kept by" and the name of the
   person. A kept note that it replaces is retired, as when Night Shift
   keeps it. It needs a role that may start runs. It logs no
   `KnowledgeNoteChanged`: a rule did not do it, so it does not count as
   "proved". A restore of a note that was retired on trial keeps it: it
   does not go on trial again.
5. **The mode is a setting.** **How Night Shift learns** is on the
   Settings page of Knowledge, with the sources. The Review page no
   longer has it.
6. **The internals are behind Look inside.** Notes, Files, Questions, Map
   and Review are there. Notes lists every note by its state: kept, on
   trial and retired.
7. **No count asks a person to check notes.** The count "to check" and
   the mark on a doubted note are gone. A doubt is one quiet sentence,
   and only where a person can still act: on a note that a person told,
   and on every note outside the mode `auto`.

What this replaces:

- PD 48: the Badge on a doubted note, the sheet of retired notes and the
  count on the overview.
- PD 51: the choice **Learn from runs** on the Review page.

Consequences:

- A person who never opens Look inside still sees each change that
  Night Shift made in the last 7 days, and can undo a retire.
- A retire from more than 7 days ago shows only on Notes, under Retired.
- The other Review tasks (a source that fails, a question that found
  nothing, files that no run used) show only on Review. No page counts
  them.

Not decided:

- Phone screens for what Night Shift learned.
- Whether a source that fails belongs in Needs you.

Where:

- `apps/web/src/features/knowledge/overview/learned.tsx`
- `apps/web/src/features/knowledge/overview/needs-you.tsx`
- `apps/web/src/features/knowledge/settings/learning-mode.tsx`
- `apps/web/src/features/knowledge/notes/notes-page.tsx`
- `apps/web/src/features/knowledge/layout/knowledge-nav.ts`
- `packages/engine/src/knowledge/kept/application/keep-note.ts`

## PD 66. A Knowledge page shows the list it has at once

Decided 2026-12-09 by the owner (perf round 7, D13, from the round 6 audit Z3-9). Built
2026-12-09. It replaces point 14 of ADR 4, where the page waited for a reconcile of the
folder for at most 2 seconds.

Each Knowledge page drew only after `knowledge.get`. That read first brought the folder
in step with the knowledge document. At 2,000 files this cost about 30 ms on each open.
At 20,000 files it cost 140 to 550 ms, and the first open after a start waited the full
2 seconds and then showed an empty list.

1. **The page shows the list that the knowledge document has.** It does not wait for the
   folder.
2. **Night Shift checks the folder behind it.** When the check finds a change, the
   document changes, and the open page reads the list again. A new file shows a moment
   later.
3. **One check at a time.** Opens during a check ask one more check after it, not one
   each.
4. **The list for agents is the same list.** `knowledge.files` answers from the document
   too, and starts the same check.

Consequences:

- At 20,000 files, the page opens in about 50 ms instead of 140 to 550 ms. The first open
  after a start shows the list at once instead of after 2 seconds.
- A file that you just put in the folder can show a moment after the page opens.

Where:

- `packages/engine/src/knowledge/files/application/list-knowledge-files.ts`
- `packages/engine/src/knowledge/files/domain/folder-checks.ts`

## PD 67. A step that reads the knowledge folder by file used the knowledge

Decided 2026-12-10 by the owner's go for the accuracy series (round 7, T2, from the
round 6 question "should a step count as used the knowledge when it reads the folder by
file"). Built 2026-12-10.

Night Shift counted only the calls of `search_knowledge` and `read_knowledge`. An agent
often reads the folder with its own file tools: it opens `INDEX.md`, runs grep, or reads
a file. Of the 33 step sessions of Sonnet that this computer still had, 1 called the
search tool and 17 used the folder by file. The counts said that those agents did not use
the knowledge.

1. **A use has one of three ways.** A search with the tool, a read with the tool, and a
   use by file. Each is counted apart.
2. **A use by file is a tool call that names a path in the knowledge folder.** It is a
   read or a search with the agent's own tools, in each harness. A call of the two
   knowledge tools, a call that changes a file and a hand-over to another agent do not
   count.
3. **The fact holds the path and nothing more.** No command, no search pattern, no file
   content. The path is in the knowledge folder: a file, a folder, or the folder itself.
4. **No new event.** The fact is a `KnowledgeRead` with `way: "file"`. `found` is true
   only when the path is a file of the knowledge.
5. **A file that an agent read by file counts as read.** The file list counts it, and
   the mark "Not used" goes. The run page shows the file as a source of its step.
6. **The Files page says the three counts in one line**, for the last 90 days. The line
   is not there when no agent used the knowledge.

Consequences:

- The peer protocol does not change. A Host or a Device with older code logs the fact as
  a `KnowledgeRead` without the way. It then counts a file read by file as a read with
  the tool, and it ignores a look at a folder or at `INDEX.md`, because `found` is false.
- The counts of before this change stay as they are. The log holds no tool calls, so
  Night Shift cannot count the past uses by file.
- A command that changes to the folder first, and then names a file without the folder,
  is not counted.

Where:

- `packages/engine/src/knowledge/steps/domain/file-use.ts`
- `packages/engine/src/knowledge/steps/application/open-session-knowledge.ts`
- `packages/engine/src/knowledge/review/domain/use.ts`
- `packages/engine/src/read/run-metrics.ts`
- `apps/web/src/features/knowledge/files/use-words.ts`

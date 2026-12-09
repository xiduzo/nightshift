# Gates: product decisions

This page holds the decisions about what a person sees and answers: the Ask, the brief
and the urgency of a Gate, and the order of the Gate queue. PD n was ADR n until
2026-11-30.

## PD 10. A Value can ask a person

Decided 2026-10-31.

A Gate lets a person pick one of fixed options, each with its own edge, and write a
note. Much work needs more from a person than a pick:

- Choose one of four design variants, each with a screenshot and a preview link, and
  say what to change.
- Say which of these Jira tasks to build tonight.
- Confirm that a test scenario works, and add what went wrong.

The options of these questions come from the run. A Gate cannot have them, because its
options are outcomes and the flow fixes its outcomes. The
[node review](../research/node-review-2026-10.md) kept "Value by person" for later.
Until this decision, a person answered such questions in a chat session.

1. **A person can make a Value.** `by: "person"` opens an Ask in the Needs-you inbox.
   The person fills in a form, and the answer is the `data` of the step.
2. **The form comes from the output schema.** A string is a text field, an `enum` a
   choice, and an array of `enum` a choice of several. A boolean is a switch, and a
   number a number field. The descriptions of the schema are the hints. The answer must
   match the schema.
3. **Choices can come from the run.** `choices` is a template that renders a list. Each
   item has a `name`, a `label`, and optional `description` and `attachments`. The
   engine adds the names as the `enum` of the field that the node names.
4. **Attachments.** An item or the Ask itself can show attachments: an image or a file
   from the copy of the project of the run, or a URL. Night Shift keeps the files with
   the run, so the phone can show them.
5. **Deadline.** An Ask can have a deadline, as a Gate can. `default` is the data it
   takes then.
6. **The phone answers simple forms.** A form of text, choices, switches and numbers is
   native on the phone. Other forms open the web page.
7. **A Gate stays the router.** An Ask gives data, not an outcome. A Branch after it
   routes on the data, and a Call with `each` works on each chosen item.

Consequences:

- "Make variants, I pick one and comment" is a flow. An Agent makes the variants, an
  Ask shows them, and an Agent builds the choice with the note.
- The person tier of a Value cascade ([PD 6](flows-and-nodes.md)) is an Ask, filled in
  with the best answer of the models.
- The phone gets a form screen. Its first version covers the simple types of
  decision 6.

## PD 21. A Gate has a brief and an urgency

Decided 2026-11-11.

The inbox showed a Gate as its title, its question and its options. A person had to
read the run to know why the Gate asks, what the run did, and which option is safe.
Every Gate also looked equally urgent, oldest first.

The inbox revamp asks four questions of each Gate. Why must a person decide? What is
already decided, checked or done? Is there a preferred option? What does each answer
do? It also groups the inbox by how soon a Gate needs an answer.

1. **Three urgencies.** A Gate is `now`, `today` or `later`. The inbox labels are
   "Now", "Today" and "When you have time". A Gate without one is `today`.
2. **The flow writes the brief first.** A Decision by a person, the person tier of a
   cascade and an Ask (a Value by a person) take optional fields: `urgency`,
   `situation`, `background`, `recommend` (a Decision only) and `fillBrief`. Each
   option of a Decision takes `impact`. All take templates. The fields are optional, so
   the flow version stays the same.
   - A literal urgency that is not one of the three is a check error. A template that
     renders to anything else is left out.
   - A `background` line that starts with `- ` is one item. An item can end with
     ` (source: X)`, the source of the fact.
   - A literal `recommend.option` must be an option. A rendered one that is no option
     is left out.
   - The fields on a node that no person answers are a check error.
3. **The engine fills what it knows.** The person tier of a cascade without the words
   of the flow gets a background of what each tier picked and how sure it was. It
   recommends the pick of the surest tier.
4. **A model fills the rest.** When `fillBrief` is not `false` and a part is still
   empty, one structured call writes the missing parts as the Gate opens. It reads the
   title and question, the options, and what the flow already says. It also reads the
   earlier steps of the run (at most 12 000 characters, newest first). It goes through
   the decider path of a Value by a model. The text of the author always wins.
   `byModel` names the parts that the model wrote, so the inbox can say so.
5. **The model never blocks the Gate.** The call has one minute. The Gate opens with
   what it has when no decider makes values, on an error, or on no answer in time. Its
   cost goes on the step of the Gate (`GateOpened.briefCostUsd`).
6. **An Agent writes its own brief.** An Agent that asks a person gives the same parts
   with its `needs-input` report (`ask` on `report_step`). No extra model call.
7. **The brief travels with the Gate.** `GateOpened` carries `urgency`, `brief` and the
   impacts on its choices. It writes them only when there is something to say. An older
   log, or a Gate with nothing to say, reads as `today`, set by default, with an empty
   brief. An answered Gate keeps its urgency. The read model, the `gates.list` API, the
   client and the `needs_me` tool serve the same shape. The landed fact of an opened
   Gate carries the urgency, so a push can depend on it.

Rejected:

- **Only a model writes the brief.** Every Gate gets a brief without work from the
  author. But a model guesses at urgency and at what is safe, and the author often
  knows better. An earlier step (a triage, a review) often has the exact answer. Each
  Gate would also cost a model call, and a person could not turn it off.
- **Only the author writes the brief.** No cost and no guesses. But most flows have
  Gates with no brief, and an author rarely writes all five parts.

Author first, then a model for the gaps, keeps the knowledge of the author and fills
the rest. An author can turn the model off per Gate.

Consequences:

- The decider for the brief is the default of the Device for a Value by a model
  (OpenRouter and its default chat model). The default for a Decision by a model is
  TypeSafe, which cannot answer with data, so it cannot write a brief. A Device without
  a value decider opens its Gates without the parts of the model.
- A Gate opens up to one minute later when the model is slow. A deadline in minutes
  counts from before the model call.
- The prompt holds the outputs of earlier steps. It goes to the same decider that a
  Value by a model of that run uses.

## PD 29. The Gate queue has one order

Decided 2026-11-12. Built, 2026-11-12, in architecture series 3, lane L4 (e6f57bde,
007a1fa8). PD 21 stays: it gives a Gate its urgency, and PD 29 orders the Gates of one
urgency.

PD 21 groups the inbox by urgency. It does not say which Gate comes first in one
urgency. The inbox revamp of 2026-11-11 built that order twice, two minutes apart:

- The lane of the phone (dd259fd9) put the first to close first: the urgency, then the
  earliest deadline, then the oldest. Its tests pinned the order.
- The lane of the web (58a17e58) put the oldest first in each urgency. DESIGN.md §2 and
  the wiki said so.

Neither commit gave a reason. Thus a person saw one order in the web inbox and another
in Needs you on the phone. After an answer, the phone offered the oldest Gate of the
list of the Host, not the next Gate of its own list. A Gate for now could wait while
the phone offered a later one.

The Host sends the open Gates oldest first (`inboxOrder` in
`packages/engine/src/read/inbox-order.ts`). Two Gates that opened at the same moment
keep one order, by run and by step. The engine row of STRUCTURE.md said that no screen
sorts again. But both apps sorted by urgency.

1. **One order for both apps.** The queue holds the Gates for now first, then for
   today, then for when you have time. In one urgency, a Gate with a deadline comes
   before a Gate without one, the earliest deadline first. The Gates without a deadline
   follow, the oldest first. Gates that tie keep the order of the Host.
2. **The client owns the order.** `gateOrder` in `@nightshift/client`
   (`packages/client/src/gates/inbox/queue.ts`) sorts the open Gates. The web inbox,
   Needs you and Watch on the phone read it. The order of the urgencies is
   `GATE_URGENCIES` of `@nightshift/flows`. A Gate without an urgency reads as `today`
   (`urgencyOf`), as PD 21 says.
3. **The next Gate is the next one in the queue.** After an answer, the phone offers
   the next Gate in the queue order, not the oldest Gate.
4. **The Host keeps its order.** `gates.list` still sends the Gates oldest first. The
   apps sort them. The route and its reply do not change.
5. **Which Gates the queue holds stays per app.** The web inbox shows every open Gate.
   This includes a Gate that a viewer cannot answer and a Gate whose answer is on its
   way. Needs you shows only the Gates you may answer now (`mayAnswer`). The order is
   the same.

Rejected:

- **The oldest first in each urgency, in both apps.** This was the rule of the web. It
  is simple, and it is the order of the Host. But a Gate whose deadline is ten minutes
  away waits behind an older Gate with no deadline. At the deadline, Night Shift picks
  for the person.
- **The Host sends the queue order.** One sort, and no screen sorts. But it changes the
  reply of `gates.list`. An app of a newer version on an older Host would show the old
  order again. A change of the order would also need a Host update first.

Consequences:

- In the web inbox, the count, the bars, Previous, Next and Skip for now follow the
  queue order. DESIGN.md §2 and the wiki page "Gates and the inbox" say so.
- The `needs_me` tool lists the Gates in the order of the Host, oldest first, with the
  urgency of each. An agent reads the urgency itself.
- The web tab badge and the glance count the Gates with `waitingForYou`. It also counts
  a Gate whose answer is on its way, and `mayAnswer` does not. PD 29 does not decide
  that count.

## PD 65. The next Gate shows as your answer goes

Decided 2026-12-09 by the owner (perf round 7, D12, from the round 6 audit Z3-8). Built
2026-12-09.

After **Send**, the inbox waited for the reply of the Host before the next Gate showed.
On this computer that is a short wait. Through a Host, it is one round trip or more for
each Gate, and a person who answers a queue of Gates waits for each one.

1. **The Gate leaves the queue when you send.** The next Gate in the queue order (PD 29)
   shows at once. The answer goes to the Host behind it.
2. **A list read during the answer does not bring the Gate back.** The Gate stays out of
   the queue until the Host replies.
3. **A refused answer brings the Gate back with the reason.** A refusal for the role or
   for the lock screen, or an answer that did not reach the Host, puts the Gate back in
   the queue at once. The web shows the reason in a toast and keeps your choice and your
   note. The phone shows the Gate again first, with the reason above the answer, and
   keeps your choice and your note.
4. **A Gate that does not wait anymore stays gone.** A reply of "closed" or "not found"
   says so, as before.
5. **The phone does the same in Needs you.** It had the same wait. The screen of one
   Gate shows that your answer went at once, and shows the Gate again on a refusal.

Consequences:

- Through a Host with a round trip of 150 ms, the next Gate shows in about 9 ms instead
  of about 165 ms. On this computer, about 14 ms instead of about 21 ms.
- A refusal is rare. When it comes, the Gate comes back after you already see the next
  one.
- Files that you attached on the web, and the fields of an Ask form on the phone, do not
  come back with a refused Gate. Attach or fill them again.

Where:

- `packages/client/src/live/cache.ts` (`gateAnswering`, `gateAnswered`, `gateNotAnswered`)
- `packages/client/src/live/use-answer-gate.ts`
- `apps/mobile/src/features/gates/answer/use-gate-answer.ts`
- `apps/mobile/src/features/gates/needs/focus.ts` (`reopen`)

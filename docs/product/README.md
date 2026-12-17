# Product decisions

A product decision says how a feature behaves for the person who uses Night Shift.
It is not an architecture decision: those are in `docs/adr/`.

Each decision has a number: PD n. PD n was ADR n until 2026-11-30, so the numbers have gaps.
Older records in `docs/research/` still write "ADR n" for these decisions.

| PD | Decision | Page |
| --- | --- | --- |
| 6 | A cascade climbs tiers | [flows-and-nodes.md](flows-and-nodes.md) |
| 8 | A Wait can end on an outcome | [flows-and-nodes.md](flows-and-nodes.md) |
| 9 | A service lives for its scope | [flows-and-nodes.md](flows-and-nodes.md) |
| 10 | A Value can ask a person | [gates.md](gates.md) |
| 21 | A Gate has a brief and an urgency | [gates.md](gates.md) |
| 22 | A project folder is optional | [flows-and-nodes.md](flows-and-nodes.md) |
| 25 | Night Shift installs an agent CLI with the vendor's installer, on this computer, after you confirm | [agents.md](agents.md) |
| 26 | The report of a run | [runs.md](runs.md) |
| 27 | A test run carries its pins and skips, the flow does not | [runs.md](runs.md) |
| 28 | A run's copy goes a day after the run, and its unsaved work stays out of sight | [runs.md](runs.md) |
| 29 | The Gate queue has one order | [gates.md](gates.md) |
| 30 | A run counts in one group | [runs.md](runs.md) |
| 35 | Night Shift has six agents of its own | [agents.md](agents.md) |
| 37 | Night Shift learns from runs that ended | [knowledge.md](knowledge.md) |
| 38 | The message box can pick who answers | [agents.md](agents.md) |
| 46 | A kept note reaches the agent before it starts | [knowledge.md](knowledge.md) |
| 47 | A kept note belongs to a project, a flow or a node | [knowledge.md](knowledge.md) |
| 48 | A kept note is retired, never deleted by a model | [knowledge.md](knowledge.md) |
| 49 | A kept note is measured from the first run that got it | [knowledge.md](knowledge.md) |
| 50 | The Learner reads the last runs of a flow | [knowledge.md](knowledge.md) |
| 51 | A learned note goes on trial without a person | [knowledge.md](knowledge.md) |
| 52 | Night Shift judges a note by what the runs did | [knowledge.md](knowledge.md) |
| 53 | The Knowledge pages show what Night Shift learned | [knowledge.md](knowledge.md) |
| 54 | Old runs go, and the newest runs of each flow stay | [runs.md](runs.md) |
| 55 | A cleaner hour is relative to its day and its country | [energy.md](energy.md) |
| 56 | Energy is measured, reported or an estimate | [energy.md](energy.md) |
| 57 | Energy leads with a comparison, and the figure is always one step away | [energy.md](energy.md) |
| 58 | A start can wait for a cleaner hour, and it says why it waits | [energy.md](energy.md) |
| 59 | A running run shows a time only when earlier runs back it | [runs.md](runs.md) |
| 60 | A step's changed files open only when they are few | [runs.md](runs.md) |
| 61 | Night Shift keeps the newest 3 copies of the database | [runs.md](runs.md) |
| 62 | The phone opens on what it kept, and checks the sign-in after | [phone.md](phone.md) |
| 63 | Run now opens the run page at once, and getting ready is the run's first part | [runs.md](runs.md) |
| 64 | The window opens at once, and the screens wait until Night Shift is ready | [desktop.md](desktop.md) |
| 65 | The next Gate shows as your answer goes | [gates.md](gates.md) |
| 66 | A Knowledge page shows the list it has at once | [knowledge.md](knowledge.md) |
| 67 | A step that reads the knowledge folder by file used the knowledge | [knowledge.md](knowledge.md) |
| 68 | The flow row names a step that gets the same question again, and a Gate that nobody answers | [runs.md](runs.md) |
| 69 | A step gets Night Shift's tools, the connections of its node and the servers of its project, and no MCP server of the person | [agents.md](agents.md) |
| 70 | A step that stops without a result gets one more turn in the same session | [runs.md](runs.md) |
| 71 | A run starts again with the newest flow, and keeps the finished steps that did not change | [runs.md](runs.md) |
| 72 | How predictable a flow is comes from the runs that did work | [runs.md](runs.md) |

To add one, take the number after the highest PD number. Add the decision to the page of its area and to this table.

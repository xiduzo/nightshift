# 208. The client reads the text of a run as its writer printed it

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The client shows text that it did not write: the question of a Gate, the
output of a command, the result of a tool call. Each writer has habits
that the client must know to show the text well.

- A flow writes one fact per line in a question ("Approver: ...", then
  "Builder: ..."). Markdown joins such lines into one paragraph.
- The output of a command can be megabytes. A test run names its files at
  the start and sums up at the end. A crash prints its trace last.
- bun lists only the failed tests when it does not print to a terminal.
- Claude Code has async agents. The result of the call that starts one
  says only that the subagent started in the background.

## Decision

1. **A plain line of a question gets a hard break.** The client adds two
   spaces at the end of a line when the next line is plain text. So each
   fact stays on its own line. Lists, headings and tables keep their
   Markdown: a line before a block line, a line of a table and a line next
   to an empty line stay as they are.
2. **A parser reads the head and the tail of a long output.** `headAndTail`
   gives all of a short output. Of a long one it gives the first `head` and
   the last `tail` characters, each cut at a line break. The parser sets
   both sizes: the stack trace parser reads 64 000 and 192 000 characters.
3. **With one file in the output of bun, the summary of the run is the
   counts of that file.** bun does not list the tests that passed, so the
   lines give no counts for the file.
4. **A launch notice is not the answer of a subagent.** When the result of
   the call starts with "Async agent launched", the last message of the
   subagent itself is its answer.

## Consequences

- A paragraph of a question that spans several lines shows a break at
  each line end.
- A parser does not see the middle of a long output. A fact that a tool
  prints only there is lost. A new parser must find its facts at the start
  or at the end.
- Point 3 holds only for one file. With more files, the summary is not
  the counts of any one file.
- Points 3 and 4 follow the words of bun and of Claude Code. When a tool
  changes its output, the parser changes with it.

## Where

- `packages/client/src/gates/question/question.ts`
- `packages/client/src/runs/command-output/plain-lines.ts`
- `packages/client/src/runs/command-output/test-run-js.ts`
- `packages/client/src/runs/transcript/subagent.ts`

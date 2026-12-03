# 79. A step marks its processes and gets the measured work of its own processes

Status: accepted. Decided 2026-12-03 by the owner. Changes ADR 78, item 4.

## Context

Night Shift measures the work of its own process and of every process under it (PD 56,
item 7). ADR 78 gave that work only to a step that ran alone on the computer. Steps often
run at the same time, so most steps got no measured figure.

A process that ended between two readings (every 15 seconds) was lost. A step starts many
short processes: shells, git, test runners.

macOS does not show the environment of its own system programs, such as `/bin/sh`, to
another process. It does show the environment of other programs, such as an agent CLI.

## Decision

1. **A step marks its processes.** Each agent session and each command of a step gets
   `NS_STEP_ID` in its environment. Its child processes inherit it.
2. **The device knows the first process of a command.** A command starts with `/bin/sh`,
   whose environment macOS hides. The device keeps the pid of that process with its step
   while the command runs. The meter reads that list in the same process.
3. **A process without a mark has the step of its nearest marked ancestor.** A process
   without a marked ancestor is the work of Night Shift itself.
4. **A process that ended counts in its parent.** The computer gives the CPU time of an
   ended child back to the parent that waited for it. The meter counts that growth, less
   what it read of the child before. On a Mac, that time counts at the energy per CPU time
   of the whole reading.
5. **A step gets the work of its own processes.** The work of Night Shift itself, and of a
   marked process whose step is not open, goes to a step only when that step runs alone.

## Consequences

- Steps that run at the same time each get a measured figure. It is a little low, because
  the work of Night Shift for them is not in it.
- An agent that clears the environment of its tools loses the mark. Its tools then count as
  the work of Night Shift.
- The last part of the work of a process before it ends counts in its parent's step. For
  the first process of a step, that is the work of Night Shift.
- The meter reads the environment of each process every 15 seconds. That is one system
  call per process on a Mac and one file read on Linux.
- `NS_STEP_ID` is visible to the agent and to the commands of a step.

## When to look at this again

- An agent harness starts its processes without the environment that Night Shift gives it.
- Many steps run at once and the share of Night Shift itself grows large.

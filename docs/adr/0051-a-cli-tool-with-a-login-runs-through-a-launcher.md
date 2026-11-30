# 51. A CLI tool with a login runs through a launcher

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A step can use CLI tools that need an account. One program can serve two accounts: `gh` and
`gh-work`. Two Projects can run at once, each with its own account. An agent can read its own
environment, so a token there is a token the agent has. Git has credential helpers in its own
config files.

## Decision

1. **A tool that runs another program, or that has a login, gets a launcher.** A launcher is a
   small script with the name of the tool, in a folder for this step only. It runs the program
   with the variables of the tool. The shell of the agent finds that folder first. So `gh-work`
   and `gh` run one program as two accounts, and the environment of the agent holds no token.
2. **A login with a folder of its own keeps it in `<data dir>/tools/<name>`.** Its sign-in
   command runs there before the first step, and again when a value that it reads changes.
3. **A login that reads a secret of a Project has a folder for each Project:
   `<data dir>/tools/<name>@<project id>`.** Two Projects can run at once, each with its own
   account.
4. **A tool with a git host makes git ask the tool, through `GIT_CONFIG_COUNT`.** No file
   changes. The `GIT_CONFIG_*` variables come after the ones that the environment of Night
   Shift has.
5. **Each host gets an empty credential helper first, then the helper of the tool.** With the
   empty helper, git forgets the helpers of its own files for that host.
6. **A command gets the launchers of every tool with a login.** So `gh` in a command signs in
   as the gh tool. The variables that logins read are guarded: no agent or command gets them
   from the environment of Night Shift. A Command node that names one in `secrets` still gets
   it.

## Consequences

- An agent that prints its environment shows no token of a tool.
- The order of the two helpers matters. Without the empty one, a helper of the person can
  answer for the host with another account.
- The launcher folder must stay first on the PATH of the step.
- The git config files of the person stay as they are.

## Where

- `packages/engine/src/device/tool-launchers.ts`

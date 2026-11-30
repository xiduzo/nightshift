# Structure: a layered vertical codebase

Read `docs/steering/STRUCTURE.md` before you add a file, a folder or a package.

- **Layers point down.** A package imports only from lower layers (`db`, `flows`, `ui`,
  `ui-native` → `auth`, `agents` → `engine` → `devices`, `notifications`, `telemetry` → `api`
  → `daemon`, `client` → apps). No package imports an app. The web and phone apps
  import only `client`, the `flows` root and `ui` or `ui-native`. A workspace
  declares only the workspaces it imports.
- **Group by domain, not by kind.** Put new code in the vertical it serves:
  `src/features/<vertical>/` in an app, `src/<vertical>/` in a package. Never
  create `lib/`, `utils/`, `hooks/` or `components/` at the top of `src/`, or a
  catch-all `types.ts`. No file or folder named `utils`, `helpers`, `common` or
  `misc` at any depth. Cross-cutting app code goes in a named `shared/<name>/`.
- **A vertical's barrel is its only door.** Import another vertical through its
  `index.ts`, never a file inside it. Every barrel export needs an outside importer.
  A barrel holds only imports and exports. No cycles between verticals, `import type`
  included.
- **Import only public entries.** Use a package's name and an entry listed in its
  `exports`. Never a deep path into its `src/`. Fakes and fixtures come from `./testing`.
  Every package entry, and every name on it, needs an importer in the production
  code of another workspace. Tests count only for `./testing`: a name that only
  tests use goes there. A type may also stay when a used name's declaration
  writes it (TS2883). No `export *`.
- **Apps wire, packages decide.** Domain logic goes in a package, not in `apps/*`.
  Routes in `apps/web` stay thin. Each web vertical owns its `queries.ts`.
- **One capability, one name.** `scripts/capabilities.ts` names every vertical: a
  capability (a product area), a mechanism (shared machinery) or the wiring. A
  capability has the same folder name in every workspace. A mechanism imports no
  capability. When you add, move or rename a vertical, change the map in the same change.
- **Sub-verticals, not kind folders.** No `components/`, `hooks/`, `lib/`, `types/`,
  `queries/` or `mutations/` folder inside a vertical. Split a big vertical by
  sub-domain: each sub-vertical has its own `index.ts`. Hard limits: 600 lines for a
  source file, 25 source files in a folder, 30 names of its own on a barrel.
- **One request, one use case.** In a server package (`engine`, `devices`,
  `notifications`, `agents`, `auth`, `telemetry`), a capability has three rings:
  `domain/`, `application/` and `adapters/`. A use case takes its ports, decides who may
  act and throws a `Refusal`. A call that only passes its request to a port is the wire's.
  A test asserts an outcome. Only a `wire.ts` builds a real adapter. Read section 9 of
  `STRUCTURE.md` before you add code there. Start a new slice, use case or adapter with
  `bun run gen` (`turbo gen`).
- **A debt list only gets shorter.** A new check may start with a list that is filled on its
  first day, with the yes of the owner. After that, never add a line to a
  `scripts/*-debt.txt` file, and never raise a number in one. Fix the new offender. A listed file may not grow: split it
  first.
- **No comments.** A source file has no comment. Say it with a name, a type or a test.
  Record a decision in an ADR (`docs/adr/`). File an issue for what is not finished. Only
  what a tool reads stays: `@ts-expect-error`, `biome-ignore`, `/// <reference`,
  `@__PURE__` and the bare `@filledBy` tag of a port. `bun scripts/check-comments.ts`
  fails a comment. `scripts/comment-debt.txt` lists the files that still have some: lower
  it with `--update`. To clean a part of the code, use the `delete-comment` skill
  (`.claude/skills/delete-comment/SKILL.md`).
- **Run the checks.** `bun scripts/check-layers.ts`, `bun scripts/check-verticals.ts`,
  `bun scripts/check-capabilities.ts`, `bun scripts/check-budgets.ts`,
  `bun scripts/check-comments.ts` and
  `bun run check:rings` check these rules in every workspace. The pre-commit hook and CI
  run them too. The pre-push hook runs the types and Biome. `main` takes only a commit
  that passed CI: push it to `arch/**` or a pull request first.
- **Do not copy a known deviation** (section 8 of `STRUCTURE.md`). Old code that breaks
  a rule is debt, not a pattern.

# Only forward: no legacy

We only move forward. We do not keep an old thing because it exists.

- **Replace means remove.** The change that adds the new way removes the old way: the
  code, its callers, its tests, its fixtures, its docs and its names. Two ways to do one
  thing is not a finished change.
- **No code for a caller that is gone.** No alias, re-export, optional argument, flag,
  fallback or "deprecated" mark that only keeps an old caller alive. Change the callers.
- **A new test replaces the old test.** When a use-case test covers what an older test
  proves, remove the older test in the same change. First make sure that the new test
  fails for the same fault.
- **Old data goes too.** A change that is not backwards compatible removes the data that
  the new code cannot read, in the same change. Code reads only the current shape. Nothing
  downstream meets an old shape. The removal names what it removes and logs it.
- **No old readers.** We do not support an older Host, Device, desktop build, phone build
  or flow file. An update is the answer. A peer that is too old gets one clear message.
- **Git is the archive.** No commented-out code, no unused export, no "just in case".
- **Do not build on legacy.** When your change meets old code of this kind, remove it
  first. If it is too large for the change, tell the owner. Do not copy it.

Database migrations, `docs/adr/` and `docs/research/` are records, not legacy. A removal
never touches data in the current shape. Before it deletes data of a real install, the
change counts that data and makes a backup.

# UI: shadcn/ui only

The web app (`apps/web`) is built from [shadcn/ui components](https://ui.shadcn.com/docs/components)
and [blocks](https://ui.shadcn.com/blocks). Lean on them only and heavily.
`docs/shadcn.md` lists every component and block, what it is for, and where
Night Shift uses it. Read it before you build UI.

- **Reach for shadcn first.** Before you write any markup, find the component or
  block that does the job (`docs/shadcn.md`, then `bunx --bun shadcn@latest search`).
  Install missing ones with the CLI from `apps/web`. Do not copy code by hand.
- **Compose, do not invent.** Pages are shadcn components put together.
  Use Sidebar for the shell, Card for groups and stats, Item or Table for lists
  and Badge for status. Use Empty for nothing-yet, Alert for in-page messages,
  Field for forms and Tabs or Toggle Group for views. Use Dialog, Sheet and
  Alert Dialog for overlays, and Sonner for toasts.
- **No custom components or styles where shadcn has one.** No hand-rolled
  buttons, badges, cards, tabs, menus or form controls, and no parallel CSS
  classes. Style through theme tokens (`packages/ui/src/styles/globals.css`,
  `apps/web/src/index.css`) and Tailwind utilities on the call site.
- **Do not edit generated files** in `packages/ui/src/components`. If one must
  change, re-add it with `--overwrite` and reapply a small, commented diff.
- **Custom is for what shadcn does not cover**: the React Flow canvas (nodes,
  edges) and thin domain wrappers that compose shadcn pieces (a run-status
  Badge). Build those from shadcn components and tokens too.
- Style is `base-vega` on Base UI: use the `render` prop where Radix docs say
  `asChild`.

**The phone app** (`apps/mobile`) follows the same rules with
[React Native Reusables](https://github.com/founded-labs/react-native-reusables) (shadcn for React
Native) on Uniwind. The components live in `packages/ui-native`. Install
them with its CLI. Do not copy code by hand. Compose, do not invent: no
hand-rolled buttons, cards or form controls. Do not use the HeroUI Native
components of the Better-T-Stack template. Do not edit the generated files
in `packages/ui-native`. `docs/research/mobile.md` holds the design.

# UI copy: guide the person, hide the internals

Every visible string tells the person what a control does for them and what
happens next. It does not explain how Night Shift works inside. This covers
titles, descriptions, hints, placeholders, empty states, tooltips, toasts,
aria-labels, push notifications, and the messages the server sends to the
UI (run end reasons, schedule reasons, flow issues). The same rules hold on
the phone. A push says what waits and nothing more: "A Gate waits for you".
Use the `ux-copy` and `ste-writing` skills.

- **No implementation details.** Do not show: the daemon, worktrees, file
  paths (`logs/<run>/...`), PATH, environment variables, `sh -c`, stdout,
  stdio, exit codes, adapters, leases, event names, "parse".
  Bad: "The daemon starts the flow at these times, each run in a new
  worktree. Saved in the flow document."
  Good: "Choose a flow and when it runs. Night Shift starts it for you at
  those times."
- **Say instead:** "Night Shift" or "this computer" for the daemon. Do not
  name worktrees. Say "its own copy of the project" only when the person
  must know it. "Schedules are paused" for the scheduler being off. "Not
  valid" for "does not parse". "Check the format of X" for "Fix the JSON of X".
- **Keep the product words** from `docs/glossary.md`: flow, run, step, node,
  gate, schedule, profile, connection, secret, input, output, outcome. One
  name for one thing.
- **Any domain.** Night Shift is domain-neutral. Examples span research,
  monitoring, outreach, ops, content and code. They never default to code
  or pull requests.
- **Technical fields stay technical, with an example.** A cron field, a JSON
  value, a shell command, an MCP server, `{{template}}` and `${NAME}` syntax
  keep their words. Give one short example, not a definition.
- **Write plainly.** Address the person as "you". Lead with the action or
  the result. One idea per sentence, max 20 words, active voice, simple
  present. No semicolons, no contractions, no marketing adjectives.
  A description that only repeats its label goes.
- **Patterns.** Empty state: what this is, and how to start. Error: what
  happened, and how to fix it. Button: verb and object ("Add schedule").
- **Say less.** Cut before you rewrite. A description gets 1–2 sentences,
  a hint gets 1. Drop what the label, placeholder, unit or example already
  says, and drop decoration ("For the night."). Keep only the facts the
  person needs to decide or to fix something: limits, risks, what is lost.
  A field needs no description: make the prop optional, do not fill it.
- **Balance.** UX copy decides what to say (the action, the result, what
  happens next). STE decides how to say it (short words, active voice).
  The result is plain and friendly, not robot text.
  `docs/steering/DESIGN.md` ("Copy") has the checklist and examples.

# Docs: the same voice, for the reader who builds or runs it

The README, CONTRIBUTING, SECURITY, `docs/` and the GitHub templates follow
the same rules as the UI copy, in STE-flavored mode (`ste-writing` skill).

- **Write plainly.** One idea per sentence, max 25 words. Active voice,
  simple present. No semicolons, no contractions, no phrasal verbs, no
  filler ("Note that", "In order to", "basically").
- **Procedures are numbered steps.** One action per step, imperative. A
  condition comes before its command.
- **Internals may stay.** Docs for developers and operators name the daemon,
  worktrees, paths and env vars. Commands and code blocks stay exact.
- **Shorter, never weaker.** A steering doc rule keeps its meaning and its
  section number. Use the glossary words and the copy conventions
  ("continues", "the Secrets page").
- **Research stays as written, an ADR keeps its decision.** `docs/research/`
  records past work. Do not rewrite it. An ADR in `docs/adr/` keeps its decision,
  its date and its number. Its wording may become plainer, and an ADR may take in
  another ADR of the same subject.
- **`docs/adr/` holds only architecture decisions.** An architecture decision sets how the
  system is built: who owns data, a contract, a security boundary, a library choice. A
  product decision says how a feature behaves: it goes in `docs/product/`, as PD n on the
  page of its area. A decision of one module with a short reason goes in the tables of
  `docs/steering/TECH.md`. A workaround for a tool goes in its "Known Pain Points". A UI
  rule goes in `docs/steering/DESIGN.md`, a test technique in `docs/steering/QA.md`.
- **A path in a doc exists.** When you move or rename a file, fix the docs
  that name it in the same change. `bun scripts/check-doc-paths.ts` fails a
  path that the repository does not have. The pre-commit hook and CI run it.
- **The user guide is `docs/wiki/`.** `.github/workflows/wiki.yml` publishes
  it to the GitHub wiki. Never edit the wiki itself. The pages are for the
  person who uses Night Shift: they follow the UI copy rules, with no
  internals. Write a page link as `Page.md`. Write a link to any other file
  of the repository as a full `https://github.com/xiduzo/nightshift/...` URL.
  No `> [!NOTE]` alerts: the wiki shows them as text.
- **Generated and checked blocks.** `<!-- generated:NAME -->` blocks come
  from the code. Run `bun run docs:reference`. Never edit them by hand. A
  `<!-- checked:NAME -->` table must name every item of the code. When you
  add a node type, a kit, a starter, an agent, a CLI command or an MCP
  tool, update the docs in the same change. CI runs
  `bun run docs:reference --check`.

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->

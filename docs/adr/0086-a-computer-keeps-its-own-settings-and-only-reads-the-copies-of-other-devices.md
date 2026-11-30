# 86. A computer keeps its own settings and only reads the copies of other Devices

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Some settings belong to a Person, and some to a computer. A computer also keeps copies of the
documents of the other Devices of its owner, and it reaches its Hosts at their addresses. It
can run a session for a run that another Device walks, and it can lose its Host while it does.

## Decision

1. **"Keep this computer awake" is a setting of the computer, not of a Person.** The daemon
   holds the sleep lock of the OS while a run on this computer runs or sleeps until its timer.
   The computer sleeps, and a laptop and a desktop of one person want different answers.
2. **A session for a run that another Device walks stops after `offlineWorkMinutes`.** The
   limit counts while its replies cannot reach the Host. The default is 10 minutes. Nothing
   runs here for a Walker that is gone.
3. **The runs this computer walks go on offline.** The exchange sends them later.
4. **A Host address is an `https://` origin.** A loopback `http://` address is allowed too, for
   tests and local development. It never leaves the computer.
5. **Nothing on this computer writes a copy of the document of another Device.** The Host
   drops what a read-only client sends. Only the sync changes a copy.

## Consequences

- A person sets "Keep this computer awake" on each computer. The setting does not sync.
- A step on another Device can stop after 10 minutes without its Host, while a run that the
  computer walks itself goes on.
- A plain `http://` address of a Host on a network is refused.
- A local write to a copy would be lost. A change of another Device goes through that Device.

## Where

- `packages/engine/src/settings/settings/domain/setting-defs.ts`
- `packages/engine/src/settings/settings/domain/host-address.ts`
- `packages/engine/src/settings/copies/wire.ts`

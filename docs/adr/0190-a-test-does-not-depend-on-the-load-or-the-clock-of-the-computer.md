# 190. A test does not depend on the load or the clock of the computer

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The tests of `apps/server` start whole daemons as processes. They run on busy
computers and busy runners. These facts were measured or seen:

- A start of a daemon took 3.4 to 4.2 s with two daemons at once, at load 170 to
  180 on 16 cores.
- A start takes about 4 s on a loaded computer, and a clean stop at most 2 s
  more.
- A start of the command line takes more than a second on a busy runner.
- A full pipe stops the daemon.
- A process that the daemon started may hold a stream open after the daemon
  ended.
- A run that just ended can hold its place for a moment under load.
- `localhost` asks for `::1` only when a test looks for a free port.
- At the default test timeout of 5 seconds, Bun also stops the daemon of the
  file.

The dashboard router reads the clock. Its tests make runs that start one hour
before the clock. With the real clock, such a run belongs to the day before in
the first hour after midnight. The last night is then empty and the tests fail.

## Decision

1. **A wait ends on an event. The time is only a ceiling.** A test waits for the
   line of the daemon, for the pairing code or for the end of the process. The
   command line for pairing is a new process: it loads the app, then asks the
   Host for the code. On a busy computer that takes much longer than the pairing.
2. **The ceiling for an answer after a start is 30 s** (`ANSWER_MS`). This is
   seven times the measured start. It stays below the 60 s `beforeAll` limit of
   the files that only start a daemon. A slow start then fails with the error of
   `startDaemon`, not with the limit of the hook.
3. **The ceiling for a daemon to give up is 30 s** (`EXIT_MS`). It is well above
   the 4 s start and the 2 s stop.
4. **The flows CLI tests have a default timeout of 60 s.** One test starts the
   command up to five times.
5. **A test reads both streams of a daemon from the start, all the time.** An
   unread pipe fills and stops the daemon.
6. **A test stops waiting for the streams a short time after the daemon exits**
   (`STREAMS_CLOSE_MS`, 2 s). The lines of a process that holds a stream open do
   not count then.
7. **A free port is looked for on `127.0.0.1`**, the address that a daemon
   listens on, and not on `localhost`.
8. **The address that can never listen is `192.0.2.1`.** It is in TEST-NET-1
   (RFC 5737), so it is never an address of this computer.
9. **The Host of the offers tests starts with `NIGHTSHIFT_MAX_CONCURRENT_RUNS`
   set to 8.** The Host walks the runs. Its run cap (2 by default) is not what
   these tests prove. With the default, two starts at once can get "The run cap
   is reached".
10. **The dashboard router tests use a fixed clock at 15:00 UTC.** That hour is
    the same calendar day in UTC and in Amsterdam.

## Consequences

- A test that waits a fixed time for a daemon is a fault. It waits for an event.
- A ceiling may go up when a new measurement shows a slower start. It must stay
  below the limit of the hook around it.
- A new test that starts a process must read both of its streams.
- A new test of code that reads the clock sets the clock first.

## Where

- `apps/server/test/test-daemons.ts`
- `apps/server/test/listen.test.ts`
- `apps/server/test/port-taken.test.ts`
- `apps/server/test/flows-cli.test.ts`
- `apps/server/test/devices/offers.test.ts`
- `packages/api/src/dashboard/router.test.ts`

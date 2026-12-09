# The phone: product decisions

This page holds the decisions about how the phone app opens, signs in and shows what it
kept. The audit behind PD 62 is in `docs/research/perf-2026-12.md`.

## PD 62. The phone opens on what it kept, and checks the sign-in after

Decided 2026-12-09 by the owner (perf round 7, from the round 6 audit). Built 2026-12-09.

The phone showed nothing until the Host confirmed the sign-in. On a phone network that took
0.4 to 0.8 s before the first screen. Offline, the phone asked again three times, then sent
the person to Connect after about 7 s, although it kept a day of screens.

1. **A stored sign-in opens the kept screens at once.** The phone keeps the sign-in of the
   last Host answer. When that sign-in has not expired, Needs you and Runs show what the
   phone kept, without a wait for the Host.
2. **Kept screens show that they are not current.** Until the Host answers, Needs you and
   Runs show a "Not up to date" mark beside the avatar. A tap on the mark says why and can
   try again. The mark goes when the Host confirms the sign-in.
3. **Offline, the kept screens stay.** The phone does not go to Connect when the Host does
   not answer. It checks again when the phone is online or comes to the front.
4. **A revoked sign-in ends at the first Host answer.** When the Host answers that the
   sign-in is not valid, the phone goes to Connect. It removes the kept screens and the
   stored sign-in of that person.
5. **Without a stored sign-in, nothing changes.** The phone waits for the Host, as before.

Consequences:

- On a phone network of 100 ms per round trip, the kept screens show about 0.4 s sooner.
- Offline, a person reads the Gates and runs of the last day instead of Connect.
- A sign-in revoked on the Host still shows the kept screens for the time of one Host answer.

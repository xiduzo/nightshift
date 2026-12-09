# The desktop app

## PD 64. The window opens at once, and the screens wait until Night Shift is ready

Decided 2026-12-09 by the owner (perf round 7, from the round 6 audit). Built 2026-12-09.

The desktop app opened its window only after Night Shift had started completely: the
database, the documents, the Devices and the rest. Until then the person saw no window.

1. **The window opens at once.** It opens when Night Shift starts, before the database
   and the rest are ready.
2. **A short loading state.** Until Night Shift answers, the window shows "Night Shift is
   getting ready". It shows only when the wait is longer than a moment.
3. **Requests wait, they do not fail.** Night Shift listens on its address from the start.
   A request that comes before it is ready waits and gets its answer when it is ready.
   The screens do not show errors or try again.
4. **A start that fails is the same as before.** The app shows why, and quits. A request
   that waited gets "Night Shift could not start."

Consequences:

- The window opens seconds earlier. Its first data comes when Night Shift is ready, as
  before.
- Only the desktop app works this way. A Host or `nightshift serve` listens when it is
  ready, as before.

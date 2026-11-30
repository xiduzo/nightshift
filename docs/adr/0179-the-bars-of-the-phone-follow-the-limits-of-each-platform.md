# 179. The bars of the phone follow the limits of each platform

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The phone app uses the native header, toolbar and tabs where it can. Each
platform sets limits.

- The native toolbar items of Android need drawables for their icons. The
  native tabs of Android need expo-symbols or drawables. This app ships
  neither.
- The Android floating toolbar, measured from its content, grows into a tall
  oval.
- The iOS toolbar reads its items as direct children.
- On iOS, a tab badge that is `hidden` or has empty children still leaves a
  mark.

## Decision

1. **Android draws the actions of a header itself.** They are React Native
   Reusables buttons in a row (`asChild`), and a menu as a Material dropdown
   menu. The reason: the app ships no drawables for native toolbar items.
2. **The Android run header has no bottom toolbar.** The main action of the
   run is a text button in the top app bar. Stop has the destructive color.
   The overflow menu comes after it. The other views of the run (Transcript,
   Changed files, Share) open from the overflow menu, under its actions, and
   from their rows in the page. Compose draws these. iOS has the default file
   `run-header.tsx`.
3. **Android has a JavaScript tab bar with lucide icons.** The reason: the
   native tabs need expo-symbols or drawables.
4. **The Android floating toolbar has a fixed height.** The reason: measured
   from its content, it grows into a tall oval.
5. **The iOS toolbar gets its items as direct children, with no Fragments.**
   The run header builds one flat list of buttons and spacers.
6. **The tab renders a Badge only when a Gate waits.** With nothing that
   waits, it renders no Badge at all. The reason: `hidden` and empty children
   leave a mark on iOS.

## Consequences

- Each of these parts has an `.android.tsx` file next to the default file. A
  new header action goes in both.
- Decisions 1 to 3 can go when the app ships drawables or expo-symbols for
  Android.
- The iOS toolbar does not read an item inside a Fragment.
- A change of the content of the Android toolbar may need a new fixed height.

## Where

- `apps/mobile/src/shared/header/header-toolbar.android.tsx`
- `apps/mobile/src/features/runs/run-header.android.tsx`
- `apps/mobile/src/features/runs/run-header.tsx`
- `apps/mobile/src/shared/shell/tab-bar.android.tsx`
- `apps/mobile/src/shared/shell/tab-bar.tsx`
- `apps/mobile/src/shared/shell/accessory-bar.android.tsx`

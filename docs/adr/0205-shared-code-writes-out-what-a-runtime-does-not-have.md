# 205. Shared code writes out what a runtime does not have

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The client package runs in the browser and on the phone. The phone runs
Hermes and React Native. The desktop app runs on Electrobun. Each of these
runtimes lacks something that the web has:

- Hermes has no `Intl.RelativeTimeFormat` on every platform.
- Hermes does not format compact numbers on every platform.
- React Native has no `oklch()`. Only the CSS goes through Uniwind, which
  converts it.
- Electrobun's `Tray.setImage` loads an image file without a size.

## Decision

1. **The label for how long ago is written out by hand.** `agoLabel` gives
   "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago" or the
   date. It does not use `Intl.RelativeTimeFormat`.
2. **A short count is written out by hand.** `compactCount` gives "950",
   "12.3K", "123K" or "1.2M". It does not use the compact notation of
   `Intl`.
3. **The theme colors of the phone exist twice.** `styles/global.css` holds
   the tokens in `oklch()`. `lib/theme.ts` holds the same tokens in hex, for
   the navigation theme and for each prop that takes a color and not a
   class. A change of a value changes both files together.
4. **The menu bar icon is marked as 144 dpi in the file.** `scripts/icons.ts`
   writes a `pHYs` chunk into the PNG by hand. macOS then shows the image at
   half its pixel size: a 36-pixel menu bar icon is 18 points. The size
   must come from the file, because `Tray.setImage` gives none.

## Consequences

- The web and the phone show the same words for a time and a count.
- A color that changes in only one of the two files makes the phone show
  two different colors.
- A tray icon without the `pHYs` chunk shows at twice its size in the menu
  bar.
- Points 1 and 2 can go when Hermes has both `Intl` functions on every
  platform. Point 3 can go when React Native reads `oklch()`. Point 4 can go
  when `Tray.setImage` takes a size.

## Where

- `packages/client/src/runs/words/format.ts`
- `packages/ui-native/src/lib/theme.ts`
- `scripts/icons.ts`

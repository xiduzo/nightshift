# 174. A widget gets all it shows in its props

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The phone has a home widget, and it shows a followed run on the lock screen.
The app builds them with expo-widgets. A function marked `'widget'` runs in
the own runtime of the widget, outside the app. It cannot read the theme of
the app or the rest of its file.

expo-widgets 58 cannot open a link from an Android widget.

## Decision

1. **A `'widget'` function uses only its props, its environment and
   `@expo/ui` components.** It uses nothing else from its file. The reason:
   it runs in the runtime of the widget.
2. **The name of the function matches `widgets[].name` in `app.json`.**
3. **The props carry the run status colors for the light and the dark
   scheme.** The widget or the Live Activity picks one by the color scheme of
   its environment. The reason: it renders outside the app.
4. **A tap on the Android widget does not open the inbox yet.** The reason:
   expo-widgets 58 cannot open a link from an Android widget.

## Consequences

- A helper, a constant or a theme token of the app does not work in a
  `'widget'` function. Its value goes in the props.
- A change of a run status color in the app must reach `glance-props.ts`.
- A new name of a widget function needs the same name in `app.json`.
- Decision 4 can go when expo-widgets opens a link from an Android widget.

## Where

- `apps/mobile/src/features/widgets/glance-props.ts`
- `apps/mobile/src/features/widgets/home-widget.android.tsx`
- `apps/mobile/src/features/widgets/home-widget.ios.tsx`

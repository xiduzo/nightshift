# 172. A lock-screen Gate has the buttons Approve and Reject

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The author of a flow can mark a Gate as a lock-screen Gate. The person then
answers from the notification, without an unlock and without opening the app.

An iOS notification category has fixed button titles. The app cannot write the
option names of one Gate on the buttons.

iOS sets the whole list of categories on each call that sets one category.

## Decision

1. **The buttons say Approve and Reject.** Approve answers the first option of
   the Gate. Reject answers the second option. The reason: an iOS category has
   fixed button titles.
2. **A lock-screen Gate has two options.** Flow validation holds a lock-screen
   Gate to two options. The editor names the option that each button answers.
   The phone gives no answer for a push whose Gate does not have two options.
3. **The buttons need no unlock and do not open the app.** The reason: the
   author marked the Gate for that.
4. **The app sets its three categories one at a time.** The reason: iOS sets
   the whole list each time, so two calls at once keep only one category.

## Consequences

- The order of the options of a lock-screen Gate has meaning. A change of the
  order changes what Approve and Reject answer.
- A lock-screen Gate with three options needs a new category and a new rule in
  flow validation.
- `defineCategories` must keep the `await` between the category calls. A
  `Promise.all` over them loses categories on iOS. The two Android channels
  may go at once.

## Where

- `apps/mobile/src/features/notifications/categories.ts`
- `apps/mobile/src/features/notifications/push-data.ts`

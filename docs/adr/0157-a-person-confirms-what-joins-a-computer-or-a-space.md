# 157. A person confirms what joins a computer or a Space

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Three pages of the web app let something join: a Personal Space joins the Host's Personal
(ADR 1), a computer pairs as a Device, and a person joins a Space by an invitation. Each one
gives access or moves data.

A computer that joined its home Host before Night Shift merged the personal Spaces keeps its
own Personal beside the Host's.

## Decision

1. **The merge of the personal Spaces is offered, never done by itself.** A banner offers it.
   The person reads what moves, and confirms it.
2. **A pairing code belongs to the Person who enters it.** The Person enters the code that
   the other computer shows, sees which computer asks, and allows or declines it. Entering
   the code holds it for this Person. Nobody else can answer it after that.
3. **The id of an invitation is its secret.** The link that opens an invitation is
   `<origin>/invite/<invitation id>`. It holds nothing else.

## Consequences

- No code path may merge the personal Spaces of such a computer without the confirmation.
- A pairing code that one Person entered cannot be answered by another Person.
- Anyone who has an invitation link can open the invitation. Code that handles the id must
  treat it as a secret.

## Where

- `apps/web/src/features/devices/merge-personal.tsx`
- `apps/web/src/features/devices/pair-device-dialog.tsx`
- `apps/web/src/features/spaces/invite-dialog.tsx`

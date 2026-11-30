# 139. An Offer is in force only when the Device and the Space both hold it

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

An Offer makes an Agent Profile of a Device available to one Space. It is
the only way a Member runs anything on a Device that another Person owns. It
has two caps: the most permissive permission mode of its sessions, and how
many sessions run at once.

The owner of the Device and the Members of the Space both need the Offer.
But the Space must not get the profile's settings, tools or secrets. And the
Device must not trust the caps that a Host sends.

A call under an Offer can continue an earlier session, which it names by its
id. A built-in harness takes that id as an argument of its command.

## Decision

1. **An Offer lives in two places, each with its own Owner.**
   - The Device document's `offers` is the Device's own configuration,
     private to its owner. The caps that the Device enforces come from here,
     never from what a Host sends.
   - The Space document's `offers` is the publication for the Members. It
     holds the Device id and name, the profile id and name, the caps, when
     and by whom. It never holds the profile's settings, tools or secrets.
     The Replica that keeps the Space writes it.
2. **Both name the profile by its id.** So an Offer outlives a rename.
3. **An Offer is in force when both hold it** (`inForce`). A withdrawal on
   either side ends it.
4. **Two checks, two code paths.** The Walker refuses at run start a flow
   whose nodes would do on that Device anything but run an offered profile.
   The Device checks every call again from its own Replica. It resolves the
   profile itself, clamps the permission mode to the cap and queues a
   session over the session cap.
5. **A session id is never an option.** The id of the session to continue
   must be text. For a built-in harness it must not start with `-`, because
   the harness takes it as an argument. A custom agent makes its own ids and
   gets them as data, so its ids have no such rule. The refusal is "That is
   not the id of a session."

## Consequences

- The check on the Device must stay, also when the Walker already checked. A
  Host is not trusted for the caps.
- A field that is added to the Space's Offer must not come from the
  profile's settings, tools or secrets.
- A new built-in harness that takes the session id in another way still
  gets ids that do not start with `-`.

## Where

- `packages/devices/src/devices/offers/domain/offers.ts`
- `packages/devices/src/devices/offers/domain/call-input.ts`

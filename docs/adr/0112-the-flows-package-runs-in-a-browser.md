# 112. The flows package runs in a browser

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The web app and the phone app import the root of `@nightshift/flows`. The engine and
`agents` import it too. So the same code runs in a browser, on a phone and in the daemon.
The phone runs no code that compiles a JSON Schema.

The owner prefers a library to a module of our own.

## Decision

1. **The root of `flows` has no file access and no network access.** It is browser-safe.
2. **One JSON Schema validator serves every workspace.** `json-schema.ts` checks data
   against a JSON Schema (draft 2020-12): the output schema of a node, the form of an Ask.
   The report tool that an agent calls and the engine that ends the step judge the same
   data the same way.
3. **The form of an Ask holds no schema validator.** The form comes from the output schema
   of the node (ADR 10). The web, the phone, the engine and the checks read the schema the
   same way in `ask.ts`. That file compiles no schema, because the phone cannot.
   `formDataProblem` checks the subset that a form can fill in. The engine holds the answer
   to the full schema.
4. **The inference of a shape is our own small module.** `infer.ts` gives the shape of one
   real value as a JSON Schema. No library fits. The module must run in the browser and on
   the engine. It must give only the plain subset of JSON Schema that the shape model
   shows (`fromJsonSchema`). It has caps on depth and size.

## Consequences

- An import of a file module or a network module in the root of `flows` breaks the web app
  and the phone app.
- A second validator in another workspace can accept data that the engine refuses.
- An import of the validator in `ask.ts` breaks the form on the phone.
- The inference module can go when a library gives the same subset, with the caps, in a
  browser.

## Where

- `packages/flows/src/index.ts`
- `packages/flows/src/json-schema.ts`
- `packages/flows/src/nodes/ask/ask.ts`
- `packages/flows/src/shapes/infer.ts`

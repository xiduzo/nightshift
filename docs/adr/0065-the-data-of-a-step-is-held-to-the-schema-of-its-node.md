# 65. The data of a step is held to the schema of its node

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

A node can have an output schema. A person writes or confirms it, or Night Shift infers it from
an earlier run. Models and libraries give data in shapes that are not quite the promised one. A
model sometimes sends an object as JSON text. JSONata throws plain objects with a `message`,
not Errors, and its sequence is an array with markers of its own.

## Decision

1. **A shape is inferred only from a step that passed.** The step has data, and its node type
   has an output schema that is still empty. A step that ended `fail` gives none. So the 404
   page of a Web request never becomes the shape of its body.
2. **The report data of an Agent is parsed when it is JSON text and the schema does not accept
   a string.** Anything else stays as it came.
3. **Data that does not match a schema that a person wrote or confirmed ends the step.** A node
   of the Do family ends `error`: the work did not give what it promised. A node of the Shape
   family ends `fail`: a value that does not fit is an outcome that the flow routes. A schema
   that is not valid ends `error` on any node. A mismatch with an inferred schema only warns.
4. **XML is read with fast-xml-parser, and every value stays text.** "007" is not 7. An element
   becomes a record, an attribute a key `@name`, the text of an element with attributes
   `#text`, and an element that repeats a list. Writing takes the same shape back. The limits
   of the parser on entities stay on, so an entity cannot grow the value without end.
5. **A rule reads the `message` of what JSONata throws as a plain object.**
6. **The result of JSONata becomes plain JSON.** No result is null. A sequence becomes an
   ordinary array.

## Consequences

- A flow can route on `fail` of a Shape node. It cannot route a Do node that broke its schema.
- An Agent that must return a JSON string needs a schema that accepts a string.
- A change that turns the entity limits of the XML parser off opens Night Shift to a small file
  that grows without end.
- Decisions 5 and 6 can go when JSONata throws Errors and returns plain arrays.

## Where

- `packages/engine/src/graph/data/kept-shapes.ts`
- `packages/engine/src/graph/data/output-schema.ts`
- `packages/engine/src/graph/nodes/shape/convert/xml.ts`
- `packages/engine/src/graph/nodes/shape/producers/rule.ts`

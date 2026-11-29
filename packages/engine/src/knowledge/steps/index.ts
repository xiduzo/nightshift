/**
 * What a step gets of the knowledge, and how it gives it back: a Command
 * step gets the folder and the project's page reader, an Agent session the
 * folder, and when it reads it, the brief with the tools and the
 * learnings. `wireSteps` binds the use cases to their ports.
 */

export { MAX_STEP_NOTES } from "./domain/step-notes";
export { wireSteps } from "./wire";

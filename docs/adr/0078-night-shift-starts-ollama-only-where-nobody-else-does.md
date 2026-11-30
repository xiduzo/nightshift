# 78. Night Shift starts Ollama only where nobody else does

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

Search by meaning and Decision nodes on Ollama need a running Ollama. A Host in a container
has nobody to start it. A person's computer already has its own way to run it. An
`ollama serve` starts runners (`llama-server`) that hold a model in memory. A daemon's stop
may take 2 s (`STOP_WITHIN_MS` of the daemon).

## Decision

1. **One place decides where Ollama is** (`resolveOllamaEndpoint`) and which embedding model
   search uses (`knowledgeModel`).
2. **Night Shift starts `ollama serve` itself only when all of these hold:**
   - search by meaning is not off (`NIGHTSHIFT_OLLAMA=off`),
   - no Ollama address is set (the owner's setting, or `OLLAMA_HOST`),
   - this computer is a Host, or its owner turned the start on (`NIGHTSHIFT_OLLAMA=on`),
   - an `ollama` program is on PATH and nothing answers at 127.0.0.1:11434.
3. **Its models go in the data folder** (`<dataDir>/ollama`). An Ollama that Night Shift
   started gets the embedding model on its first start, in the background. Search finds by
   words meanwhile.
4. **`ollama serve` leads a process group of its own, and a kill goes to the whole group.** A
   SIGKILL of the server alone leaves its runners behind, with a model in memory.
5. **A stop waits for the child for less than 2 s before it kills it.** The stop, with the
   kill, must end inside the daemon's own stop time.

## Consequences

- Night Shift never starts a second Ollama beside one that a person runs.
- An Ollama that Night Shift did not start is never stopped or killed by it.
- A kill that names only the server's pid leaves `llama-server` processes that hold memory.
- A longer stop wait than the daemon's 2 s leaves an Ollama behind when the daemon stops.

## Where

- `packages/engine/src/ollama/ollama.ts`
- `packages/engine/src/ollama/starter.ts`

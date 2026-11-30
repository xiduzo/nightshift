# 100. The search index is a cache on bun:sqlite with its own vector store

Status: accepted. Recorded 2026-11-30 from the comments of the code.

## Context

The knowledge search keeps an index on disk: `<dataDir>/knowledge/.search.sqlite`. `index()`
from `@langchain/core/indexing` keeps the vectors current. It needs a record manager and a
vector store. LangChain has both, but not for Bun (`docs/research/knowledge-vectors.md`,
section 2.3):

- Its `SQLiteRecordManager` loads `better-sqlite3`. That native addon crashes Bun on load and
  does not go into `bun build --compile`.
- Its `SQLiteRecordManager` counts time in whole seconds.
- Its `LibSQLVectorStore` ignores the ids that `index()` gives it, so old sections are never
  deleted.

## Decision

1. **The file is a cache that can be built again.** A version that differs, or a file that does
   not open, builds a new one.
2. **One module reads and writes the tables.** All the DDL is in `tables.ts`, the vector tables
   included, next to `SCHEMA_VERSION`. So a change of a table cannot forget the bump.
3. **The engine has its own record manager and vector store on bun:sqlite.**
   `BunSqliteRecordManager` and `BunSqliteVectorStore` implement the LangChain interfaces on
   the file of the search index.
4. **The vectors are float32 BLOBs, searched by an exact scan in JS.** No extension and no
   native addon. The scan takes about 50 ms over 20 000 sections of 1 024 dimensions.
5. **The clock of the record manager strictly increases.** `index()` deletes the records of a
   source that are older than the time it started. Two runs in one tick of the clock must not
   share a time, or the old sections stay. After a restart the clock never goes before a time
   already written.
6. **A read that can stop halfway prepares its own statement.** A kept bun:sqlite statement
   that stopped halfway cannot run again.

## Consequences

- A change of a table needs a bump of `SCHEMA_VERSION`. Every index is then built again.
- Nothing of value lives only in the index.
- The exact scan is right for the knowledge of a project. A much larger index needs a new
  measurement.
- The own classes can go when LangChain has a record manager and a vector store that work on
  Bun, with a clock finer than a second and with the ids of `index()`.

## Where

- `packages/engine/src/search-index/search-index.ts`
- `packages/engine/src/search-index/tables.ts`
- `packages/engine/src/search-index/vectors.ts`
- `packages/engine/src/search-index/map-reads.ts`

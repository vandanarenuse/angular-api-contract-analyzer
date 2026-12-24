# Architecture Overview

## 1. High-Level Data Flow

```text
  [Angular Workspace]                    [OpenAPI Spec (JSON/YAML)]
   (tsconfig.json, .ts,                   (OpenAPI 3.0 / 3.1 / 3.2)
    environments/*.ts)                              |
          |                                         v
          v                              +---------------------+
+--------------------+                   |  OpenAPI Analyzer   |
|  TypeScript        |                   | (@scalar/openapi-   |
|  Compiler Resolver |                   |  parser adapter)    |
+--------------------+                   +---------------------+
          |                                         |
          v                                         v
+--------------------+                   +---------------------+
|  Angular Source    |                   | Normalized OpenAPI  |
|  Analyzer (AST)    |                   | Operations[]        |
+--------------------+                   +---------------------+
          |                                         |
          +-------------------+---------------------+
                              |
                              v
                  +-----------------------+
                  | Contract Matching     |
                  | Engine                |
                  +-----------------------+
                              |
                              v
                  +-----------------------+
                  | Analysis Result       |
                  | (Metrics + Findings)  |
                  +-----------------------+
                     /                 \
                    v                   v
        +---------------+       +---------------+
        | JSON & HTML   |       | CI Quality    |
        | Reporters     |       | Gates         |
        +---------------+       +---------------+
```

## 2. Module Responsibilities

### 2.1 `core/` — Configuration, Workspace & TypeScript Resolution
- Loads and validates configuration (`contract-analyzer.config.json` + CLI overrides).
- **TypeScript Compiler Resolution:**
  1. Resolve `typescript` from the target Angular workspace via `createRequire` from the target project directory.
  2. Use that resolved compiler for all AST analysis.
  3. If resolution fails, report a clear, actionable error and exit non-zero.
  4. Allow an explicit opt-in fallback compiler only if implemented and tested.
  5. Never silently use an incompatible bundled TypeScript version.
- Enforces path traversal, local reference confinement, and workspace boundary checks.

### 2.2 `source-analyzer/` — Angular AST Extractor
- Creates a `ts.Program` from the target `tsconfig.json` (or file list).
- Identifies `HttpClient` imports from `@angular/common/http` and tracks:
  - Constructor-injected fields (`private http: HttpClient`)
  - `inject(HttpClient)` properties/variables
  - Custom wrapper services that wrap `HttpClient` (e.g., `ApiService.get(url)`).
- Walks call expressions (`get`, `post`, `put`, `patch`, `delete`, `request`) and evaluates URL/method arguments using a bounded static expression evaluator:
  - String literals, template literals, `const` bindings, `enum` members, `environment.*` lookups, binary `+` concatenation.
  - Emits `ApiCall` records with `resolved`, `parameterized`, or `unresolved` status.

### 2.3 `openapi-analyzer/` — Spec Loader & Normalizer
- Wraps `@scalar/openapi-parser@0.29.38` behind an internal `OpenApiAdapter` interface.
- Reads JSON or YAML from disk, validates against OpenAPI 3.0 / 3.1 / 3.2, and dereferences local `$ref`s safely:
  - External network `$ref` loading is **disabled by default** (opt-in only).
  - Local `$ref` paths are canonicalized (`realpath`) and restricted to the configured spec/workspace root to prevent `..` traversal or symlink escapes.
- Normalizes paths, `servers` base paths, parameters, and operations into `OpenApiOperation[]`.

### 2.4 `matcher/` — Explainable Contract Matching Engine
- Normalizes base URLs, environment prefixes, query strings, and trailing slashes.
- Matches each `ApiCall` against `OpenApiOperation[]` and assigns a deterministic classification:
  - `matched-exact`
  - `matched-parameterized`
  - `method-mismatch`
  - `undocumented`
  - `unresolved`
- Computes summary statistics and mapping coverage (`matched / resolvable`).

### 2.5 `reporting/` — JSON & HTML Report Generators
- **JSON Reporter:** Deterministic schema containing metadata (tool version, TS version used, OpenAPI version, timestamp), summary metrics, findings, and gate results.
- **HTML Reporter:** Single-file, zero-external-CDN self-contained HTML report with summary cards, coverage bar, filterable findings table, and explicit static-analysis scope disclaimer.

### 2.6 `cli/` — Command Line Interface
- Primary CLI command: `angular-api-contract-analyzer` (short alias: `aaca`).
- Built with `commander@^14.0.3` (provisional PoC candidate).
- Implements `analyze`, `validate`, and `report` commands, formatted console output, and CI exit codes (`0` pass, `1` quality gate failure, `2` operational/config/spec error).

## 3. Proposed Repository Structure

```text
angular-api-contract-analyzer/
  packages/
    analyzer/
      src/
        cli/
        core/
        source-analyzer/
        openapi-analyzer/
        matcher/
        reporting/
      package.json
      tsconfig.json
  apps/
    demo/                     # Separate Angular demo app (not published to npm)
  fixtures/
    angular-projects/         # Minimal TS/Angular AST test fixtures
    openapi/                  # Sample OpenAPI 3.0, 3.1, 3.2 JSON/YAML specs
  tests/                      # Unit & integration tests (Vitest)
  docs/
    architecture/
    decisions/
    requirements/
    research/
    testing/
    progress.md
  PROJECT_MEMORY.md
  README.md
  package.json                # Workspace root (npm workspaces)
```

**Evaluation of Proposed Structure:**
## 4. Phase 2–3 Validation Snapshot (`Verified`)

The following core modules were implemented and validated (`npm.cmd run typecheck`, `npm.cmd run build`, `npm.cmd test` — 7 test files, 38/38 tests passed):
- `packages/analyzer/src/core/types.ts` & `ts-resolver.ts`
- `packages/analyzer/src/source-analyzer/http-client-analyzer.ts`
- `packages/analyzer/src/openapi-analyzer/scalar-adapter.ts`
- `packages/analyzer/src/matcher/contract-matcher.ts`
- `packages/analyzer/src/index.ts`
- `fixtures/angular-projects/{basic-http-client,ng17,ng18,ng19,ng20,ng21,realistic-app}` & `fixtures/openapi/`

**Validated Capabilities & Known Limitations:**
- **Supported:** `HttpClient.get/post/put/patch/delete/request`, constructor & `inject(HttpClient)`, static strings, template literals, `environment.*` lookup, dynamic `unresolved` classification, server base path stripping, URL-encoded segments, trailing slash strict/ignore modes, and duplicate/ambiguous operation detection.
- **OpenAPI 3.2 Finding:** Upgraded to `@scalar/openapi-parser@0.29.38` (Node `>=22.0.0`), which validates OpenAPI 3.2.0 (`QUERY` method and `in: querystring` with `content`) cleanly (`valid: true`).
- **CLI Proposal:** See [CLI Architecture Proposal](cli-proposal.md) for the planned `analyze`, `validate`, and `report` commands.
- **Unsupported / Deferred:** Custom HTTP wrapper services, multi-hop abstractions, binary `+` concatenation, CLI commands (`analyze`, `validate`, `report`), HTML/JSON file reporters, Angular 22 testing, and `apps/demo`.

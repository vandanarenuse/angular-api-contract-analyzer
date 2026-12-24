# Angular API Contract Analyzer

> **Status:**
> - **Architecture:** Approved for proof-of-concept planning.
> - **Dependency Selection:** Provisional, pending installation and runtime tests.
> - **Implementation:** `Not Started` — no code or dependencies have been installed.

A reusable, CLI-first Node.js + TypeScript tool that statically analyzes Angular application source code and compares frontend `HttpClient` API usage against backend OpenAPI specifications (3.0, 3.1, and 3.2).

## Why This Tool Exists

Frontend teams using Angular often discover API contract drift too late—missing endpoints, HTTP method mismatches, or undocumented calls lurking in services. Existing tools solve adjacent problems:
- **Orval / `ng-openapi-gen` / `ng-openapi`** generate clients from OpenAPI specs, but do not audit existing hand-written Angular `HttpClient` codebases.
- **Pact** requires consumer-driven contract tests and broker coordination.
- **Schemathesis** fuzzes running servers against OpenAPI specs.
- **oasdiff** compares two OpenAPI specs against each other.

**Angular API Contract Analyzer** bridges the gap between **existing Angular source code** and **backend OpenAPI contracts** without requiring a runtime Angular library, cloud service, or test broker.

## Planned Capabilities

- **Zero-Intrusion AST Analysis:** Uses the target workspace's TypeScript Compiler API to detect `HttpClient` calls (`get`, `post`, `put`, `patch`, `delete`, `request`) and wrapper services.
- **Environment & Template Resolution:** Resolves `environment.*` base URLs, static strings, and template literal paths while explicitly flagging dynamic expressions that cannot be resolved statically.
- **OpenAPI 3.0 / 3.1 / 3.2 Support:** Loads JSON/YAML specs, validates structure, safely resolves `$ref` pointers, and extracts normalized operations.
- **Explainable Matching Engine:** Matches frontend calls to OpenAPI operations by HTTP method, exact path, parameterized path, base URL prefix, trailing slash normalization, and query parameters.
- **JSON & HTML Reports:** Outputs machine-readable JSON for automation and a self-contained HTML report for developers.
- **CI Quality Gates:** Configurable thresholds for undocumented endpoints, missing operations, invalid specs, and unresolved dynamic calls.

## Compatibility Targets

- **Angular:** 17–22 compatibility testing targets (subject to actual verification; Angular 21 is the primary demo target)
- **Node.js:** 20+ technical compatibility target (**Note:** Node.js 20 is end-of-life; an actively supported Node.js LTS release such as 22.x or 24.x is recommended for production)
- **OpenAPI:** 3.0, 3.1, and 3.2
- **CLI:** `angular-api-contract-analyzer` (short alias: `aaca`)

## Documentation

- [Project Memory](PROJECT_MEMORY.md)
- [Progress Tracker](docs/progress.md)
- [Requirements & Acceptance Criteria](docs/requirements/requirements-and-acceptance-criteria.md)
- [Library & Competitor Comparison](docs/research/library-comparison.md)
- [Architecture Overview](docs/architecture/overview.md)
- [ADR-001: CLI-First Architecture](docs/decisions/001-cli-first-architecture.md)
- [Compatibility Matrix & Test Strategy](docs/testing/compatibility-matrix.md)

## License

MIT (Planned)

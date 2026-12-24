# PROJECT_MEMORY — Angular API Contract Analyzer

## 1. Product Mission

Build a reusable, open-source Node.js + TypeScript CLI package (**Angular API Contract Analyzer**) that statically analyzes Angular application source code (`HttpClient` calls and HTTP wrapper services) and compares frontend API usage against backend OpenAPI specifications (3.0, 3.1, 3.2).

The tool helps Angular teams answer:
- Which backend API endpoints are called by the Angular application?
- Which frontend API calls are documented in the backend OpenAPI contract?
- Where do HTTP methods or endpoint paths mismatch?
- Which API calls cannot be resolved statically (e.g., dynamic expressions)?
- What percentage of statically resolvable frontend API usage is mapped to the backend contract?

## 2. Confirmed Product Decisions (Approved)

| ID | Decision | Status | Notes |
| :--- | :--- | :--- | :--- |
| D-01 | CLI-first Node.js + TypeScript npm package (`angular-api-contract-analyzer`, alias `aaca`) | Approved | See [ADR-001](docs/decisions/001-cli-first-architecture.md) |
| D-02 | Separate Angular 21 demo application (`apps/demo`) | Approved | Published npm package must remain independent of demo app |
| D-03 | Compatibility testing targets: Angular 17–22 | Approved (Unverified) | Subject to actual verification; Angular 21 is primary demo target |
| D-04 | Technical compatibility target: Node.js `>=22.12.0` | Approved (Migrated) | Set to `>=22.12.0` for `vitest@5.1.2` + `@scalar/openapi-parser@0.29.38`; **Node.js 24 Active LTS** recommended for new installations |
| D-05 | OpenAPI targets: 3.0, 3.1, and 3.2 | Approved | `@scalar/openapi-parser@0.29.38` (`Verified` on OpenAPI 3.0, 3.1, 3.2) |
| D-06 | Initial release focuses on static source analysis & reports | Approved | Runtime HTTP observation is deferred |
| D-07 | Generate JSON and HTML reports | Approved | Self-contained HTML report + machine-readable JSON |
| D-08 | No paid dependencies, services, or mandatory cloud | Approved | Purely local/CI execution |
| D-09 | Minimal, maintained, open-source dependencies | Approved | `vitest@5.1.2`, `commander@14.0.3`, `@scalar/openapi-parser@0.29.38` (0 vulnerabilities) |
| D-10 | No mandatory runtime Angular library integration | Approved | Zero-intrusion static AST analysis |
| D-11 | Resolve target workspace TypeScript compiler | Approved | Fail clearly if unresolved; explicit opt-in fallback only if implemented and tested; never silently use incompatible bundled TS |

## 3. Scope Boundaries

### In Scope (v1.0)
- CLI commands: `analyze`, `validate`, `report`
- Static AST analysis via TypeScript Compiler API (`HttpClient` methods, `request()`, injected wrappers)
- Static, template literal, environment-based, and parameterized URL extraction
- Explicit classification of unresolved dynamic expressions
- OpenAPI 3.0 / 3.1 / 3.2 loading (JSON/YAML), validation, safe `$ref` dereferencing, and operation extraction
- Explainable contract matching engine (method, exact path, parameterized path, base URL/prefix, trailing slash, query params)
- JSON and HTML report generation
- Configurable CI quality gates and exit codes
- Separate Angular demo application + fixture suite

### Out of Scope (v1.0)
- Runtime HTTP observation / browser interceptor telemetry (future enhancement)
- SDK/client code generation (already solved by Orval, `ng-openapi-gen`, `ng-openapi`)
- Spec-to-spec diffing (already solved by `oasdiff`)
- Consumer-driven contract broker / provider verification (already solved by Pact)
- Backend API fuzzing (already solved by Schemathesis)
- Request/response body schema deep type-checking in v1 (candidate for v1.x/v2)

## 4. Verified Environment Snapshot

- **Workspace:** `D:\KRA\Angular API Contract Analyzer` (empty at planning start)
- **Node.js:** `v22.22.3` (Verified)
- **npm:** `10.9.8` (Verified via `npm.cmd`; PowerShell `npm.ps1` blocked by execution policy)
- **Git:** `2.53.0.windows.2` (Verified)
- **npm Registry:** `https://registry.npmjs.org/` (Verified)
- **Global Angular CLI (`ng`):** Not installed (Verified)

## 5. Key Risks & Open Questions

1. **Node.js 20+ EOL vs. Latest Dependency Engines:** Node.js 20 is end-of-life, yet keeping Node.js 20+ as the technical compatibility target requires pinning PoC candidates (`@scalar/openapi-parser@0.24.1`, `vitest@3.2.7`, `commander@^14.0.3`), because latest upstream releases (`@scalar/openapi-parser@0.29.38`, `vitest@5.1.2`, `commander@15.1.0`) require Node.js >= 22.
2. **TypeScript Version Drift:** Angular 17–22 spans TypeScript `5.2.0` through `<6.1.0`, while npm `latest` is TypeScript `7.1.2`. Dynamic resolution of the target workspace's `typescript` package must be tested across TS 5.2–6.0 AST APIs.
3. **Custom HTTP Wrapper Depth:** Deeply abstracted multi-layer wrappers or RxJS `switchMap`/factory patterns may exceed static data-flow limits and must be gracefully classified as `unresolved`.
4. **OpenAPI 3.2 Edge Cases:** Features like `QUERY` HTTP method and `in: querystring` in OpenAPI 3.2 need explicit fixture testing against `@scalar/openapi-parser@0.24.1`.

## 6. Current Approval & Project Status

- **Architecture:** Approved for proof-of-concept planning.
- **Dependency Selection:** Migrated to `@scalar/openapi-parser@0.29.38`, `vitest@5.1.2`, `commander@14.0.3`, `typescript@5.8.3`, `@types/node@^22.0.0` (`engines.node: >=22.12.0`, `npm audit` & `npm audit --omit=dev`: **0 vulnerabilities**).
- **Phase 5 CLI & Reporters:** `Verified` (`analyze`, `validate`, `report` commands, deterministic JSON + self-contained HTML reporters, CI quality gates, exit codes `0`/`1`/`2`, `55/55` tests passed on Node.js `v22.22.3`).
- **Phase 6 & 6A Angular 21 Demo (`apps/demo`):** `Verified` (`ng build` passed, `aaca analyze` extracted 11 calls with `80%` mapping coverage, `npm audit --omit=dev`: **0 vulnerabilities**; 18 dev-only advisories in Angular 21.2.34 CLI/build tooling require Angular 22 major upgrade and are isolated from `packages/analyzer`).
- **Release `0.1.0` Preparation:** `packages/analyzer` bumped to `0.1.0`, npm metadata & `packages/analyzer/README.md` finalized, `.github/workflows/ci.yml` configured for Node.js `22`/`24`/`26` (Node.js 24/26 CI runs pending).

### PoC Findings & Technical Limitations Observed
- **OpenAPI 3.2 (`@scalar/openapi-parser@0.24.1`):** Validating `fixtures/openapi/openapi-32.yaml` (`openapi: 3.2.0`, `query` method, `in: querystring` with `schema`) returned `valid: false` (`"if must match \"else\" schema"`, `"must have required property 'content'"`). The adapter reports these validation errors honestly rather than treating unsupported/invalid 3.2 constructs as valid.
- **AST Scope:** PoC supports direct `HttpClient` (`get`, `post`, `put`, `patch`, `delete`, `request`), constructor injection, `inject(HttpClient)`, static strings, template literals, and `environment.*` lookups. Custom HTTP wrapper services, multi-hop abstractions, and binary `+` concatenation are not yet implemented in the PoC.

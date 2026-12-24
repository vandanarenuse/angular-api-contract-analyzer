# Compatibility Matrix & Test Strategy

## 1. Angular, Node.js & TypeScript Compatibility Matrix

Data below aligns with the official Angular compatibility table (`https://angular.dev/reference/versions`). **All Angular 17–22 targets are unverified until actual tests are executed; do not claim compatibility without running tests.**

| Angular Version | Supported TypeScript Range (`angular.dev`) | Target Role | Verification Status |
| :--- | :--- | :--- | :--- |
| **Angular 17.3** (`^17.3.0`) | `>=5.2.0 <5.5.0` | Isolated fixture `ng17` (`TS 5.4.5`) | `Verified` (Phase 3) |
| **Angular 18.2** (`^18.2.0`) | `>=5.4.0 <5.6.0` | Isolated fixture `ng18` (`TS 5.5.4`) | `Verified` (Phase 3) |
| **Angular 19.2** (`^19.2.0`) | `>=5.5.0 <5.9.0` | Isolated fixture `ng19` (`TS 5.8.3`) | `Verified` (Phase 3) |
| **Angular 20.3** (`^20.3.0`) | `>=5.8.0 <6.0.0` | Isolated fixture `ng20` (`TS 5.9.3`) | `Verified` (Phase 3) |
| **Angular 21** (`^21.2.0`) | `>=5.9.0 <6.0.0` | Isolated fixture `ng21` (`TS 5.9.3`) & Primary Demo Target | `Verified` (Phase 3) |
| **Angular 22** | `>=6.0.0 <6.1.0` | Future compatibility target (not yet tested) | `Not Started` |

### Key Compatibility Takeaway
Because Angular 17.3–22 spans TypeScript `5.2.0` through `<6.1.0` (while npm `latest` is TypeScript `7.1.2`), the analyzer **must not** force a single TypeScript compiler version across projects. It will resolve the target Angular workspace's `typescript` compiler, fail clearly if unresolved, allow an explicit opt-in fallback only if implemented and tested, and never silently use an incompatible bundled TypeScript version.

### Node.js Strategy
- **Minimum required version:** Node.js `>=22.12.0` (aligned with `vitest@5.1.2` and `@scalar/openapi-parser@0.29.38`, `npm audit`: 0 vulnerabilities).
- **Recommended production target:** **Node.js 24 Active LTS** for new installations.
- **Tested locally:** Node.js `v22.22.3` / npm `10.9.8` (`Verified`, 47/47 tests passed).
- **Node.js 24.x & 26.x:** Not installed locally (`Not Started` — do not claim compatibility until tested).

---

## 2. Testing Strategy (Not Started)

### 2.1 Unit & Phase 3 Validation Tests (`vitest@3.2.7` — `Verified`: 7 files, 38/38 passed)
- **TypeScript Resolver (`tests/ts-resolver.test.ts` — 2/2 passed):** Verified resolving `typescript` from target workspaces and throwing `TypeScriptResolutionError` when missing.
- **Source Analyzer (`tests/http-client-analyzer.test.ts` — 12/12 passed):** Verified `get`/`post`/`put`/`patch`/`delete`/`request`, constructor & `inject(HttpClient)`, `environment.*` resolution & suffix preservation, parameterized URLs + query string separation, dynamic `unresolved` classification, and syntax error diagnostics.
- **OpenAPI Analyzer (`tests/openapi-analyzer.test.ts` — 5/5 passed):** Verified OpenAPI 3.0 JSON, OpenAPI 3.1 YAML, invalid spec rejection, path traversal rejection, `in: query` vs `in: querystring` separation, and `@scalar/openapi-parser@0.24.1` vs `0.29.38` OpenAPI 3.2 behavior.
- **Contract Matcher & Reliability (`tests/contract-matcher.test.ts` — 6/6, `tests/matching-reliability.test.ts` — 7/7):** Verified multiple servers, base path stripping, URL encoding, strict vs ignored trailing slashes, duplicate/ambiguous operations, method mismatches, undocumented endpoints, and unresolved safety.
- **Real Angular 17–21 Workspaces (`tests/angular-compatibility.test.ts` — 5/5 passed):** Verified isolated `ng17`–`ng21` workspaces with real `@angular/core`, `@angular/common/http`, `provideHttpClient()`, and workspace-resolved TypeScript `5.4.5`, `5.5.4`, `5.8.3`, and `5.9.3`.
- **Realistic Developer Fixture (`tests/realistic-fixture.test.ts` — 1/1 passed):** Verified `realistic-app` + `realistic-api.yaml` with **0 false positives**, **0 false negatives**, and **1 unresolved** call.

### 2.2 Integration Tests
- Run the compiled CLI against `fixtures/angular-projects/` paired with `fixtures/openapi/` (3.0, 3.1, 3.2) and assert exact JSON report outputs and exit codes.

### 2.3 Angular Demo Application (`apps/demo`) Strategy
When implementation is approved, `apps/demo` will be scaffolded as a standalone **Angular 21** application (compatible with our local Node `v22.22.3`) containing:
- Services using `HttpClient` (`get`, `post`, `put`, `patch`, `delete`, `request`) and a custom `ApiClientService` wrapper.
- Static endpoints, `environment.apiUrl`-prefixed endpoints, parameterized template URLs, and intentionally unresolvable dynamic URLs.
- Intentional contract drift examples: an undocumented endpoint and an HTTP method mismatch.
- Accompanying sample OpenAPI 3.0 / 3.1 / 3.2 specs and expected analyzer JSON/HTML outputs.

# Requirements & Acceptance Criteria

## 1. Functional Requirements

### FR-1: CLI Interface (`packages/analyzer/src/cli`)
The package MUST expose an executable CLI (`angular-api-contract-analyzer`, short alias `aaca`) supporting three primary commands:

1. **`analyze`** — Runs full Angular source analysis + OpenAPI parsing + contract matching + report generation + CI quality gate evaluation.
   - Flags: `--project <path>` (Angular workspace or `tsconfig.json`), `--spec <path>` (OpenAPI JSON/YAML), `--config <path>` (optional config file), `--out-dir <path>`, `--format <json|html|both>`, `--env <name>` (environment file/target), `--base-url <url>`, `--fail-on-undocumented <n>`, `--fail-on-missing-ops <list>`, `--fail-on-unresolved <ignore|warn|fail>`, `--strict`.
2. **`validate`** — Validates one or more OpenAPI specification files (3.0, 3.1, 3.2) and reports structural or `$ref` errors without running Angular source analysis.
3. **`report`** — Regenerates HTML or summary reports from an existing JSON analysis report artifact.

**Acceptance Criteria:**
- Running `analyze` with valid `--project` and `--spec` exits `0` when all configured quality gates pass, and non-zero (`1` for gate failure, `2` for invalid CLI args/config/malformed spec) otherwise.
- Supports configuration via `contract-analyzer.config.json` (or `.ts`/`.mjs`) merged with CLI flags (CLI flags take precedence).

---

### FR-2: Angular Source Analyzer (`packages/analyzer/src/source-analyzer`)
Must use the **TypeScript Compiler API** resolved from the target Angular workspace (`tsconfig.json` project scope, excluding `node_modules`, `dist`, and `*.spec.ts` by default unless configured).
- If TypeScript resolution in the target workspace fails, the analyzer MUST report a clear error and exit non-zero.
- An explicit opt-in fallback compiler flag may be supported only if implemented and tested; the analyzer MUST NEVER silently fall back to an incompatible bundled TypeScript version.

**Supported Patterns (v1.0):**
- Direct `HttpClient` injection via constructor (`constructor(private http: HttpClient)`) or `inject(HttpClient)`.
- `HttpClient` convenience methods: `get`, `post`, `put`, `patch`, `delete`.
- `HttpClient.request(method, url, options)` and `HttpClient.request(new HttpRequest(...))` where method/url are statically resolvable.
- **Wrapper Services:** Single-hop and configurable multi-hop custom HTTP wrapper services (e.g., `ApiService.get<T>(path)` delegating to `this.http.get(...)` with a base URL prefix).
- **URL Expression Resolution:**
  - String literals: `'/api/users'`, `'https://api.example.com/v1/users'`
  - Template literals with static/parameterized parts: `` `/api/users/${id}` `` -> `/api/users/{param}`
  - `const` / `readonly` local or imported constants and `enum` values
  - Environment-based URLs: `` `${environment.apiUrl}/users` `` resolved against `src/environments/environment*.ts`
  - Binary string concatenation (`+`): `this.baseUrl + '/users/' + id`
  - Query parameters in URL string or `HttpParams` static object literals (extracted for reporting, stripped from path matching)

**Unsupported / Explicitly Classified Patterns:**
- Runtime-computed URLs (e.g., URLs fetched from a config endpoint, function return values with non-constant branching, array `.join()` over dynamic runtime values).
- Dynamic HTTP method variables that cannot be narrowed statically.
- **Rule:** Unsupported/dynamic expressions MUST be recorded as `unresolved` with source file, line/column, and raw expression snippet—NEVER silently dropped and NEVER misclassified as `undocumented`.

**Acceptance Criteria:**
- Extracts file path, line, column, enclosing class/method name, HTTP method, raw URL expression, normalized path, resolution status (`resolved` | `parameterized` | `unresolved`), and wrapper chain if applicable.

---

### FR-3: OpenAPI Analyzer (`packages/analyzer/src/openapi-analyzer`)
Must load, validate, dereference, and normalize OpenAPI 3.0, 3.1, and 3.2 specifications in JSON and YAML formats.

**Requirements:**
- Parse JSON and YAML specs.
- Validate against the corresponding OpenAPI 3.0 / 3.1 / 3.2 schema.
- Safely resolve local `$ref` pointers (and block/flag external network `$ref` unless explicitly enabled).
- Extract all paths and HTTP operations (`get`, `post`, `put`, `patch`, `delete`, `head`, `options`, `trace`, and OpenAPI 3.2 `query`).
- Extract operation metadata: `operationId`, `summary`, `tags`, `deprecated` flag, `servers` / base path, path parameters, and query parameters.
- Detect and report duplicate `operationId`s or ambiguous path templates (e.g., `/users/{id}` vs `/users/{userId}`).
- Report malformed specifications and unresolved `$ref` errors with clear diagnostic messages.

**Acceptance Criteria:**
- Valid 3.0, 3.1, and 3.2 specs produce a normalized `OpenApiOperation[]` list.
- Invalid specs or broken `$ref` pointers fail `validate` and `analyze` with actionable error paths.

---

### FR-4: Contract Matching Engine (`packages/analyzer/src/matcher`)
Compares extracted frontend `ApiCall[]` against normalized `OpenApiOperation[]` using explainable, deterministic rules:

1. **Unresolved Guard:** If a frontend call has status `unresolved`, classify it as `unresolved` (do not attempt path matching).
2. **Base URL & Environment Prefix Normalization:** Strip configured `servers[].url` base paths or `environment.apiUrl` prefixes before path comparison.
3. **Query String Stripping:** Separate `?key=val` from the path before matching.
4. **Trailing Slash Normalization:** Configurable (`ignore` by default, or `strict`), recording when a match succeeded only after trailing-slash normalization.
5. **Exact Path Match:** Static frontend path matches an OpenAPI path literally + HTTP method matches.
6. **Parameterized Path Match:** Frontend template/concatenated path `/users/{param}/orders/{param}` matches OpenAPI `/users/{id}/orders/{orderId}` with matching segment count and HTTP method.
7. **Method Mismatch Detection:** Path matches an OpenAPI path (exact or parameterized), but the HTTP method does not exist on that path -> classify as `method-mismatch` and list available methods on that path.
8. **Undocumented Endpoint:** Statically resolved path does not match any OpenAPI path -> classify as `undocumented`.
9. **Duplicate / Ambiguous Matches:** Flag when multiple OpenAPI paths match the same frontend pattern (e.g., `/users/{id}` and `/users/me` or overlapping templates).

**Acceptance Criteria:**
- Every frontend call receives exactly one primary classification (`matched-exact`, `matched-parameterized`, `method-mismatch`, `undocumented`, `unresolved`) plus an `explanation` string and confidence/normalization notes.

---

### FR-5: Reporting (`packages/analyzer/src/reporting`)
Generate both JSON and self-contained HTML reports containing:
- Summary metrics:
  - Total discovered API calls
  - Unique frontend endpoint patterns
  - Matched OpenAPI operations (and unused OpenAPI operations, if informative)
  - Undocumented frontend endpoints
  - Method mismatches
  - Unresolved dynamic endpoints
  - Duplicate/ambiguous operations
  - **Mapping coverage:** `(matched calls / statically resolvable calls) * 100` (and separate disclosure of unresolved call count so coverage is never overstated)
- Detailed tables with source file, line number, HTTP method, frontend expression, normalized path, matched OpenAPI operation, and explanation.
- **Explicit Disclaimer:** Reports MUST NOT claim 100% contract validation merely because endpoint paths and HTTP methods match (since static v1 does not validate runtime payloads/auth).

---

### FR-6: CI Quality Gates
Configurable pass/fail thresholds:
- `failOnInvalidSpec` (default: `true`)
- `maxUndocumented` (default: `0` in strict mode, configurable integer)
- `maxMethodMismatches` (default: `0`)
- `unresolvedPolicy`: `'ignore' | 'warn' | 'fail'` (default: `'warn'`)
- `requiredOperations`: optional list of `operationId`s or `METHOD /path` entries that must be referenced by the frontend (or fail if missing).

---

## 2. Non-Functional Requirements

### NFR-1: Security & Reliability
- **Safe File Discovery:** Respect `.gitignore` / `tsconfig.json` boundaries; never scan outside the configured workspace root.
- **Local Reference Path Restrictions & Path Traversal Protection:** Local OpenAPI `$ref` resolution MUST be confined to the configured spec directory (or explicitly allowed root). Canonicalize (`realpath`) resolved paths, reject `..` traversal or symlink escapes outside allowed roots, and reject absolute paths outside allowed roots.
- **No Automatic Network Access:** External HTTP/HTTPS `$ref` loading MUST be disabled by default; only enabled via an explicit opt-in flag (`--allow-remote-refs`).
- **No Credential Storage:** Never log, persist, or embed environment secrets, API keys, or tokens found in `environment*.ts` or OpenAPI server URLs.
- **Predictable Error Handling:** Malformed TypeScript files, unresolved target TypeScript compilers, or invalid OpenAPI specs produce structured errors and non-zero exit codes without unhandled exceptions.

### NFR-2: Performance, Runtime & Portability
- **Node.js Support:** Technical compatibility target is Node.js 20+; however, **Node.js 20 is end-of-life**, so an actively supported Node.js LTS release (e.g., Node.js 22.x or 24.x) is recommended for production usage.
- Analyze a medium Angular workspace (200–500 `.ts` files) within a few seconds using TypeScript's `Program` API.
- Zero OS-specific path assumptions (works identically on Windows, macOS, and Linux via `node:path`).
- Zero paid services or mandatory cloud dependencies.

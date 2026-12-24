# Security Model — Angular API Contract Analyzer

## 1. Security Boundaries
- **Workspace & Spec Root Confinement:** File discovery and OpenAPI loading are confined to explicitly configured project/specification roots.
- **No Code Execution:** Target Angular TypeScript files are parsed exclusively via TypeScript's static `ts.Program` AST API. Target application code is never executed, imported, or evaluated at runtime.
- **No Network Access:** Static analysis performs zero network requests. External HTTP/HTTPS `$ref` resolution is disabled by default and blocked.
- **No Telemetry:** No source files, OpenAPI specs, or analysis results are transmitted externally.

## 2. Threat Model
| Threat | Mitigation Implemented |
| :--- | :--- |
| **Path Traversal (`../`)** | `validateSafePath()` rejects any path resolving outside `allowedRoot`. |
| **Symlink / Junction Escape** | `fs.realpathSync()` is checked against `realpathSync(allowedRoot)` for both input files and output path ancestors. |
| **Malicious Filenames** | `assertCleanFilename()` rejects ASCII control characters and null bytes (`\0`); OpenAPI loader enforces `.json`, `.yaml`, `.yml` extensions. |
| **SSRF / Arbitrary File Read via OpenAPI `$ref`** | External `$ref` URLs (`http://`, `https://`, `file://`, or non-`#` refs) are detected and rejected without network/file fetching. |
| **Resource Exhaustion (DoS)** | `DEFAULT_RESOURCE_LIMITS` enforces `maxSpecBytes` (10 MB), `maxSourceFiles` (2000), `maxSourceFileBytes` (2 MB), `maxAnalysisDurationMs` (30s), and `maxNestingDepth` (100). |
| **Secret Leakage in Logs / Reports** | `rawUrlExpression` and `queryString` are **omitted (`null`) by default**; `environment.*` values are never emitted in diagnostics; `isSensitiveKey()` excludes secret-like keys; `redactSecrets()` acts as a secondary safety measure for JWTs, URL userinfo, Bearer tokens, and custom credentials (`x-api-key`, `sig`, `pwd`, etc.). |
| **Arbitrary File Overwrite** | `assertSafeOutputPath()` confines report writes to `allowedRoot` and refuses to overwrite existing files unless `overwrite: true` is explicitly specified. |
| **Untrusted Directory Scanning** | `IGNORED_DIRS` skips `node_modules`, `dist`, `.git`, `.angular`, and `coverage`. |

## 3. Safe Defaults
- External OpenAPI `$ref` loading: **Disabled**.
- Raw URL expressions & query strings in reports: **Omitted (`null`) by default** (`includeRawExpressions: false`, `includeQueryStrings: false`).
- Environment variable values in diagnostics: **Disabled**.
- Report file overwrite: **Disabled** unless explicitly opted in.
- Bundled TypeScript silent fallback: **Disabled** (fails clearly if target workspace TypeScript cannot be resolved).

## 4. Known Limitations & Developer Responsibilities
- **Time-of-Check to Time-of-Use (TOCTOU):** `realpathSync()` validation and subsequent `readFileSync()` / `writeFileSync()` calls are separate filesystem operations; a local attacker with write access to the workspace during analysis could theoretically swap a path between check and use.
- **Static Redaction Heuristic:** When `includeRawExpressions` or `includeQueryStrings` is explicitly enabled, `redactSecrets()` uses pattern matching; non-standard credential names could still appear if embedded in URL literals.
- **Dependency Security (`npm audit` & `npm audit --omit=dev`):**
  - **Analyzer package (`packages/analyzer`):** Both `npm audit` and `npm audit --omit=dev` report **0 vulnerabilities**.
  - **Demo application (`apps/demo`):** Production runtime dependencies (`npm audit --omit=dev`) report **0 vulnerabilities**. `npm audit` reports 18 dev-only advisories (13 moderate, 5 high) in `@angular/cli@21.2.34` and `@angular/build@21.2.34` transitive build tooling, which cannot be resolved without a breaking major upgrade to Angular 22.
- **Developer Responsibility:** Review generated JSON/HTML reports before sharing externally, run on an actively supported Node.js LTS (`>=22.12.0`), and keep `allowedRoot` scoped to the project directory.

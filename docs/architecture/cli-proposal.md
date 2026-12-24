# CLI Architecture Proposal (Phase 4)

> **Status:** Proposed — pending architecture & acceptance criteria review before implementation.

## 1. CLI Entry Point & Commands
- **Primary binary:** `angular-api-contract-analyzer`
- **Short alias:** `aaca`
- **Framework:** `commander@14.0.3` (zero-telemetry, offline-capable)

### Planned Commands
1. **`analyze`**
   - Runs TypeScript Compiler resolution → Angular `HttpClient` AST extraction → OpenAPI validation/extraction → Contract matching → Report output → CI Quality Gate evaluation.
   - **Flags:** `--project <dir>` (default `.`), `--spec <file>` (required unless in config), `--config <file>`, `--out-dir <dir>`, `--format <console|json|html|all>` (default `console`), `--overwrite`, `--ignore-trailing-slash`, `--max-undocumented <n>`, `--max-method-mismatches <n>`, `--unresolved-policy <ignore|warn|fail>` (default `warn`), `--strict`.
2. **`validate`**
   - Validates one or more OpenAPI 3.0 / 3.1 / 3.2 JSON/YAML files (with external `$ref`s blocked by default and local paths confined to `allowedRoot`).
   - **Flags:** `--spec <file>` (required), `--format <console|json>`.
3. **`report`**
   - Regenerates an HTML or console summary from an existing JSON analysis report artifact.
   - **Flags:** `--input <report.json>` (required), `--out-dir <dir>`, `--format <html|console>`, `--overwrite`.

## 2. Exit Codes
| Code | Meaning |
| :--- | :--- |
| `0` | Success (valid spec and all configured CI quality gates passed) |
| `1` | Quality gate failure (e.g., undocumented endpoints or method mismatches exceed threshold) |
| `2` | Operational / configuration / security / invalid OpenAPI / missing TypeScript error |

## 3. Security & Safe Defaults
- All file paths (`--project`, `--spec`, `--out-dir`) validated via `validateSafePath()` / `assertSafeOutputPath()`.
- Refuses to overwrite existing report files unless `--overwrite` is explicitly passed.
- External OpenAPI `$ref` fetching disabled by default.
- Zero telemetry, zero cloud dependencies, zero execution of analyzed Angular code.
- Secrets redacted in all console, JSON, and HTML outputs via `redactSecrets()`.

## 4. Reporting Scope
- **Terminal:** Concise summary table + color-free CI-friendly breakdown by classification (`matched-exact`, `matched-parameterized`, `method-mismatch`, `undocumented`, `unresolved`) + explicit static-analysis disclaimer.
- **JSON Report:** Machine-readable `ContractAnalysisReport` + gate evaluation result.
- **HTML Report:** Single-file, zero-external-CDN self-contained HTML report with summary cards and filterable findings table.

# Angular API Contract Analyzer

> **Status:**
> - **Package Version:** `0.1.0` (prepared for release; Node.js 24/26 CI pending).
> - **Verification:** `typecheck`, `build`, `59/59` Vitest tests, and `npm audit` (`0` vulnerabilities) passed on Node.js `v22.22.3`.
> - **Angular Demo (`apps/demo`):** `Implemented & Verified` (Angular 21.2 + TypeScript 5.9.3).

A reusable, CLI-first Node.js + TypeScript tool that statically analyzes Angular application source code (`HttpClient` calls) and compares frontend API usage against backend OpenAPI specifications (3.0, 3.1, and 3.2).

## Requirements

- **Node.js:** `>=22.12.0` (**Node.js 24 Active LTS** recommended for new installations; verified locally on Node.js `v22.22.3` / npm `10.9.8`)
- **Angular:** Verified on isolated Angular 17, 18, 19, 20, and 21 workspaces (`TS 5.4.5`–`5.9.3`)
- **OpenAPI:** 3.0, 3.1, and 3.2 (JSON and YAML)

## Installation (Local Workspace)

```bash
npm install
npm run build
```

## Quick Start

```bash
# 1. Validate an OpenAPI specification
node packages/analyzer/dist/cli/index.js validate -s fixtures/openapi/realistic-api.yaml

# 2. Analyze an Angular workspace against an OpenAPI spec (console summary)
node packages/analyzer/dist/cli/index.js analyze -p fixtures/angular-projects/realistic-app -s fixtures/openapi/realistic-api.yaml

# 3. Generate JSON & HTML reports
node packages/analyzer/dist/cli/index.js analyze -p fixtures/angular-projects/realistic-app -s fixtures/openapi/realistic-api.yaml -f all -o ./reports --allowed-root .
```

*(When installed as a package binary, use `angular-api-contract-analyzer` or `aaca`.)*

## Commands

| Command | Purpose | Key Options |
| :--- | :--- | :--- |
| `analyze` | Extract `HttpClient` calls, match OpenAPI operations, evaluate CI gates, and output reports | `-p, --project <dir>`, `-s, --spec <file>`, `-f, --format <console\|json\|html\|all>`, `-o, --out-dir <dir>`, `--strict`, `--max-undocumented <n>`, `--max-method-mismatches <n>`, `--unresolved-policy <ignore\|warn\|fail>`, `--overwrite`, `--allowed-root <dir>` |
| `validate` | Validate an OpenAPI 3.0 / 3.1 / 3.2 JSON or YAML specification | `-s, --spec <file>`, `-f, --format <console\|json>`, `--allowed-root <dir>` |
| `report` | Regenerate console, JSON, or HTML reports from an existing JSON report artifact | `-i, --input <file>`, `-f, --format <console\|json\|html\|all>`, `-o, --out-dir <dir>`, `--overwrite`, `--allowed-root <dir>` |

## Exit Codes

| Code | Meaning |
| :--- | :--- |
| `0` | Success; no configured quality-gate violations |
| `1` | Analysis completed, but configured quality-gate violations exist |
| `2` | Invalid arguments, invalid configuration, invalid OpenAPI spec, security error, or TypeScript resolution failure |

## Security & Privacy Limitations

- **Zero Code Execution & Zero Network:** Target Angular files are parsed via the TypeScript Compiler API only; external OpenAPI `$ref` loading is disabled and blocked.
- **Safe Defaults:** Raw URL expressions and query strings are omitted (`null`) from reports by default; `environment.*` values are never emitted in diagnostics; output writes are confined to `--allowed-root` and refuse to overwrite existing files without `--overwrite`.
- **Static Scope:** Endpoint path and HTTP method matching does **not** validate request/response payloads, headers, or runtime authorization.

## Documentation

- [Angular 21 Demo Application](apps/demo/README.md)
- [CLI Usage Guide](docs/cli-usage.md)
- [Project Memory](PROJECT_MEMORY.md)
- [Progress Tracker](docs/progress.md)
- [Security Model](docs/security/security-model.md) & [Security Test Matrix](docs/security/security-test-matrix.md)
- [Compatibility Matrix & Test Strategy](docs/testing/compatibility-matrix.md)
- [Architecture Overview](docs/architecture/overview.md)

## License

MIT

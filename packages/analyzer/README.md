# Angular API Contract Analyzer

A CLI-first Node.js + TypeScript tool that statically analyzes Angular application source code (`HttpClient` calls) and compares frontend API usage against backend OpenAPI specifications (3.0, 3.1, and 3.2).

## Requirements

- **Node.js:** `>=22.12.0` (verified on Node.js `v22.22.3`; Node.js 24 Active LTS recommended)
- **Angular:** Verified on isolated Angular **17, 18, 19, 20, and 21** workspaces (`TypeScript 5.4.5`–`5.9.3`). Angular 22 is not yet verified.
- **OpenAPI:** 3.0, 3.1, and 3.2 (JSON and YAML)

## Installation

```bash
npm install --save-dev angular-api-contract-analyzer
```

Both `angular-api-contract-analyzer` and the short alias `aaca` are provided.

## Quick Start

```bash
# Validate an OpenAPI specification
npx aaca validate -s ./openapi.yaml

# Analyze an Angular workspace against an OpenAPI spec (console summary)
npx aaca analyze -p . -s ./openapi.yaml

# Generate JSON and self-contained HTML reports
npx aaca analyze -p . -s ./openapi.yaml -f all -o ./reports --allowed-root .
```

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

## Security & Privacy Guarantees

- **Zero Code Execution & Zero Network:** Target Angular files are parsed via the target workspace's TypeScript Compiler API only; external OpenAPI `$ref` loading (`http://`, `https://`, `file://`, relative escapes) is disabled and blocked.
- **Safe Defaults:** Raw URL expressions and query strings are omitted (`null`) from reports by default; `environment.*` values are never emitted in diagnostics; output writes are confined to `--allowed-root` and refuse to overwrite existing files without `--overwrite`.
- **Zero Telemetry:** No analytics, telemetry, or external uploads.

## Known Limitations

- Static path and HTTP method matching does **not** validate runtime request/response payloads, headers, or authorization.
- Supports direct `HttpClient` (`get`, `post`, `put`, `patch`, `delete`, `request`), constructor injection, and `inject(HttpClient)`; custom HTTP wrapper services and binary `+` string concatenation are not yet supported.
- Dynamic URL expressions that cannot be statically resolved are classified as `unresolved` (never falsely reported as `undocumented`).

## Documentation & Support

- **Repository:** https://github.com/vandanarenuse/angular-api-contract-analyzer
- **CLI Usage Guide:** https://github.com/vandanarenuse/angular-api-contract-analyzer/blob/master/docs/cli-usage.md
- **Security Model:** https://github.com/vandanarenuse/angular-api-contract-analyzer/blob/master/docs/security/security-model.md
- **Angular 21 Demo:** https://github.com/vandanarenuse/angular-api-contract-analyzer/blob/master/apps/demo/README.md
- **Issue Tracker:** https://github.com/vandanarenuse/angular-api-contract-analyzer/issues

## License

MIT © 2026 Bluebenz Digitization

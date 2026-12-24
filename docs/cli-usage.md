# CLI Usage Guide (`angular-api-contract-analyzer` / `aaca`)

## Installation

```bash
npm install --save-dev angular-api-contract-analyzer
```

Verify installation:

```bash
npx angular-api-contract-analyzer --version
npx aaca --version
```

## Commands

### 1. `analyze`
Analyzes an Angular workspace's TypeScript source files against an OpenAPI 3.0–3.2 specification.

```bash
aaca analyze -p <angular-workspace> -s <openapi-spec> [options]
```

**Options:**
- `-p, --project <dir>` (required): Angular workspace root directory.
- `-s, --spec <file>` (required): OpenAPI JSON or YAML specification file.
- `-f, --format <type>`: `console` (default), `json`, `html`, or `all`.
- `-o, --out-dir <dir>`: Output directory for JSON/HTML reports (default `.`).
- `--overwrite`: Allow overwriting existing report files (disabled by default).
- `--no-ignore-trailing-slash`: Treat trailing-slash differences as mismatches.
- `--max-undocumented <n>`: Fail (exit `1`) if undocumented endpoints exceed `<n>`.
- `--max-method-mismatches <n>`: Fail (exit `1`) if HTTP method mismatches exceed `<n>`.
- `--unresolved-policy <ignore|warn|fail>`: How to treat dynamic URLs (default `warn`).
- `--strict`: Shorthand for `--max-undocumented 0 --max-method-mismatches 0`.
- `--allowed-root <dir>`: Allowed filesystem root for output files (defaults to `cwd`).

### 2. `validate`
Validates an OpenAPI 3.0 / 3.1 / 3.2 JSON or YAML file without scanning Angular code.

```bash
aaca validate -s <openapi-spec> [-f console|json] [--allowed-root <dir>]
```

### 3. `report`
Regenerates console, JSON, or HTML reports from an existing `contract-report.json` artifact.

```bash
aaca report -i <contract-report.json> [-f html|console|json|all] [-o <dir>] [--overwrite] [--allowed-root <dir>]
```

## Example Terminal Output

```text
Angular API Contract Analyzer — Summary
=======================================
TypeScript Compiler : 5.9.3
Analyzed Files      : 2
OpenAPI Version     : 3.1.0 (6 operations)
Total API Calls     : 8
  Resolvable Calls  : 7
  Matched (Exact)   : 3
  Matched (Param)   : 2
  Method Mismatches : 1
  Undocumented      : 1
  Unresolved        : 1
Mapping Coverage    : 71.43% (of resolvable calls)
```

## Exit Codes
- `0`: Successful execution; no configured quality-gate violations.
- `1`: Analysis completed, but configured quality-gate violations exist.
- `2`: Invalid arguments, invalid configuration, invalid specification, security error, or execution error.

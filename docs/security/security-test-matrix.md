# Security Test Matrix

All controls below are verified by automated tests in [security.test.ts](file:///d:/KRA/Angular%20API%20Contract%20Analyzer/packages/analyzer/tests/security.test.ts) (9/9 tests passed on Node.js `v22.22.3`).

| Control / Threat | Test Case | Expected Behavior | Status |
| :--- | :--- | :--- | :--- |
| Directory traversal | `../../package.json` outside `allowedRoot` | Rejected with `Path traversal rejected` | `Verified` |
| Symlink / junction escape | Junction inside `allowedRoot` pointing outside | Rejected with `Symlink escape rejected` | `Verified` |
| External `$ref` fetching | `http://`, `https://`, `file://`, and `../secret.yaml` `$ref`s | Blocked without network request | `Verified` |
| Secret protection (default & opt-in) | `environment.apiKey`, `?access_token=...`, `x-api-key`, `sig`, JWT, URL userinfo, `Bearer` | Omitted (`null`) by default; redacted with `[REDACTED]` / `[REDACTED_JWT]` when enabled; no env values in diagnostics | `Verified` |
| Oversized, deep, count & timeout limits | File > `maxSpecBytes`; nesting > `maxNestingDepth`; files > `maxSourceFiles`; duration > `maxAnalysisDurationMs` | Rejected with `RESOURCE_LIMIT` / size error | `Verified` |
| Malicious filenames | Null byte `\0`; `.exe` extension | Rejected with `INVALID_FILENAME` / extension error | `Verified` |
| Malformed YAML/JSON | Unclosed YAML bracket | Safe `valid: false` error return, no crash | `Verified` |
| Unauthorized output path | Output outside `allowedRoot` or overwriting existing file | Rejected with `SecurityError` | `Verified` |
| Resource limits (`maxSourceFiles`, `maxAnalysisDurationMs`) | `maxSourceFiles: 1`, `maxAnalysisDurationMs: -1` | Throws `SecurityError('RESOURCE_LIMIT')` | `Verified` |

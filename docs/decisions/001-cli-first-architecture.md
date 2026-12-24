# ADR-001: CLI-First Static Analysis Architecture

- **Status:** Accepted for proof-of-concept planning (2026-12-24)
- **Date:** 2026-12-24
- **Context:** We are building a reusable npm package (**Angular API Contract Analyzer**) to audit Angular frontend API calls against backend OpenAPI specifications.

## Decision

1. **CLI-First Node.js + TypeScript Package:** Distribute the analyzer as a standalone CLI tool (`angular-api-contract-analyzer`, short alias `aaca`) runnable via `npx` or local `devDependencies` in any Angular project or CI pipeline.
2. **Zero-Intrusion Static AST Analysis:** Do not require developers to install or integrate an Angular runtime library, HTTP interceptor, or telemetry module for basic analysis. Runtime HTTP observation is deferred.
3. **Target-Workspace TypeScript Resolution:** Resolve the `typescript` compiler installed in the target Angular workspace and use it for AST analysis. If resolution fails, report a clear error. Allow an explicit opt-in fallback compiler only if implemented and tested, and never silently use an incompatible bundled TypeScript version.
4. **Demo Isolation:** Keep the Angular 21 demo application (`apps/demo`) completely separate from the published `packages/analyzer` npm package.

## Rationale

- **Adoption Friction:** Requiring an Angular runtime dependency or code annotations blocks adoption on legacy or large enterprise apps. A CLI-first static analyzer runs immediately in CI or locally with zero app code changes.
- **Compatibility:** Angular 17.3–22 spans TypeScript `5.2.0` through `<6.1.0` (`https://angular.dev/reference/versions`), while npm `latest` is TypeScript `7.1.2`. Using the target workspace's `typescript` package ensures AST parsing matches the project's exact syntax and `tsconfig.json` semantics, and failing clearly when it is missing prevents silent AST mismatches.
- **Separation of Concerns:** Runtime HTTP observation can be added later as an optional companion package without complicating the core static analyzer.

## Consequences

- **Positive:** Immediate CI integration, no runtime bundle impact on Angular apps, works offline with local OpenAPI files.
- **Negative / Trade-offs:** Purely static analysis cannot resolve runtime-computed URLs (e.g., URLs returned from a backend config endpoint or complex imperative string builders). These must be explicitly classified as `unresolved` rather than falsely flagged as missing endpoints.
- **Mitigation:** Clear confidence/resolution statuses (`exact`, `parameterized`, `unresolved`, `method-mismatch`, `undocumented`) and configurable CI gate behavior for unresolved calls.

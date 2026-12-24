# Angular 21 Demo — Angular API Contract Analyzer

This standalone Angular 21 application demonstrates the **Angular API Contract Analyzer** (`aaca`) CLI on a realistic set of Angular `HttpClient` services and an OpenAPI 3.1 specification.

## Prerequisites

- **Node.js:** `>=22.12.0` (verified on `v22.22.3`; Node.js 24 Active LTS recommended)
- **npm:** `10.x`

## Setup & Building the Analyzer

1. Build and pack the analyzer from the repository root:
   ```bash
   npm run build
   npm pack --workspace=packages/analyzer
   ```
2. Install demo dependencies and the packed analyzer artifact inside `apps/demo`:
   ```bash
   cd apps/demo
   npm install
   ```

## Generating Contract Reports

Run the real analyzer CLI against the demo Angular services and `openapi/demo-api.yaml`:

```bash
npm run analyze:contract
```

This writes `public/reports/contract-report.json` and `public/reports/contract-report.html`.

## Running the Angular Demo Locally

```bash
npm start
```

Open `http://localhost:4200` to view the dashboard, filter findings by status, and inspect links to the generated HTML report, JSON report, and OpenAPI spec.

## Expected Findings (`11` Calls, `80%` Mapping Coverage)

| Source | Call | Expected Classification |
| :--- | :--- | :--- |
| `users.service.ts` | `GET /api/users` | `matched-exact` |
| `users.service.ts` | `POST /api/users` | `matched-exact` |
| `users.service.ts` | `GET /api/users/${id}` | `matched-parameterized` |
| `users.service.ts` | `PUT /api/users/${id}` | `matched-parameterized` |
| `users.service.ts` | `PATCH /api/users/${id}` | `matched-parameterized` |
| `users.service.ts` | `DELETE /api/users/${id}` | `matched-parameterized` |
| `users.service.ts` | `GET ${environment.apiUrl}/profile` | `matched-exact` |
| `orders.service.ts` | `GET /api/orders/${orderId}?include=items` | `matched-parameterized` |
| `orders.service.ts` | `GET /api/internal/audit-events` | `undocumented` |
| `orders.service.ts` | `POST /api/health` | `method-mismatch` (OpenAPI defines `GET`) |
| `orders.service.ts` | `this.http.get(this.buildDynamicPath())` | `unresolved` |

## Limitations & Dependency Audit Notes

- The browser dashboard displays the offline CLI-generated `contract-report.json` rather than executing shell commands in the browser.
- Static path and HTTP method matching does not validate runtime request/response payloads or authorization.
- **Demo Dependency Audit:** Production runtime dependencies (`npm audit --omit=dev`) have **0 vulnerabilities**. `npm audit` reports 18 dev-only advisories (13 moderate, 5 high) inside `@angular/cli@21.2.34` and `@angular/build@21.2.34` transitive dependencies (`beasties`/`css-select`/`css-what`/`domutils`/`htmlparser2`, `pacote`/`sigstore`/`tuf-js`/`@sigstore/tuf`/`@tufjs/models`/`npm-packlist`/`ignore-walk`/`minimatch`/`glob`/`semver`/`tar`), which require a breaking major upgrade to Angular 22 (`@angular/cli@22.3.2` / `@angular/build@22.3.2`). Per project policy, Angular 21 is preserved and no breaking upgrades or `--force` overrides are applied.

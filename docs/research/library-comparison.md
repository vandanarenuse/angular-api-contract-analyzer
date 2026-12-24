# Library & Competitor Research Comparison

All npm metadata below was queried directly against `https://registry.npmjs.org/` using `npm.cmd view` on 2026-12-24.

---

## 1. OpenAPI Parser Candidates

| Package | Version Checked | License | Node.js `engines` | OpenAPI Support | Key Dependencies | Notes & Limitations |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`@scalar/openapi-parser`** (Pinned candidate) | `0.24.1` | MIT | `>=20` | OpenAPI 3.2, 3.1, 3.0, Swagger 2.0 | `yaml`, `@scalar/json-magic`, `@scalar/openapi-types`, `@scalar/openapi-upgrader`, AJV | Supports `validate()`, `dereference()`, `filter()`, `upgrade()`. External `$ref` requires `load()` with `readFiles()`/`fetchUrls()`. `upgrade()` officially targets 3.0 -> 3.1. |
| **`@scalar/openapi-parser`** (Latest on npm) | `0.29.38` | MIT | `>=22` | OpenAPI 3.2, 3.1, 3.0, Swagger 2.0 | `yaml`, `@scalar/types`, `@scalar/helpers`, `@scalar/json-magic`, `@scalar/openapi-types`, `@scalar/openapi-upgrader`, `@scalar/openapi-validator` | Drops Node 20 (`>=22`). |
| **`@apidevtools/swagger-parser`** | `13.1.0` | MIT | `>=22.19.0` | Swagger 2.0, OpenAPI 3.0 | `ajv`, `ajv-draft-04`, `@apidevtools/json-schema-ref-parser`, `@apidevtools/openapi-schemas` | Does **not** support OpenAPI 3.1 or 3.2; latest requires Node `>=22.19.0`. |

**Provisional PoC Candidate:** `@scalar/openapi-parser@0.24.1` (pending installation and runtime tests) behind an internal `OpenApiAdapter` interface. Note that Node.js 20 is end-of-life; if the minimum Node.js engine is later raised to `>=22` for production-supported runtimes only, upgrading to `@scalar/openapi-parser@^0.29.x` becomes trivial.

---

## 2. CLI Argument Parsing Candidates

| Package | Version Checked | License | Node.js `engines` | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **`commander`** | `14.0.3` (also `13.1.0`) | MIT | `>=20` (`14.x`), `>=18` (`13.x`) | Mature, zero-dependency, rich subcommand/help/option support. Note `commander@15.1.0` requires `>=22.12.0`. |
| **`citty`** | `0.2.2` | MIT | Not declared | Lightweight UnJS CLI builder, ESM-first, smaller ecosystem than Commander. |
| **`node:util` (`parseArgs`)** | Built-in (Node >= 20) | Node.js | `>=20` | Zero dependencies, but lacks built-in subcommand routing, help formatting, and type coercion. |

**Provisional Candidate:** `commander@^14.0.3` for subcommands (`analyze`, `validate`, `report`), option validation, and Node >= 20 compatibility (pending installation and runtime tests).

---

## 3. Testing & Tooling Candidates

| Package | Version Checked | License | Node.js `engines` | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **`vitest`** (Pinned candidate) | `3.2.7` | MIT | `^18.0.0 \|\| ^20.0.0 \|\| >=22.0.0` | Compatible with Node 20 and 22+. Note `vitest@5.1.2` requires `^22.12.0 \|\| ^24.0.0 \|\| >=26.0.0`. |
| **`vite`** | `6.4.6` | MIT | `^18.0.0 \|\| ^20.0.0 \|\| >=22.0.0` | Paired with `vitest@3.2.7`. |
| **`typescript`** | `5.4.5` – `5.9.3` (npm latest: `7.1.2`) | Apache-2.0 | Varies | Analyzer must resolve the **target Angular workspace's** `typescript` compiler dynamically rather than forcing one version. |

---

## 4. Competitor & Ecosystem Reference Comparison

We do **not** claim uniqueness or that no existing tool performs a feature without verified evidence. Below, we separate **confirmed capabilities** (observed in npm metadata, GitHub repositories, or official documentation), **research observations**, **assumptions**, and **potential product differentiation**.

| Tool | Primary Purpose (Confirmed) | License / Latest Checked | Research Observations & Potential Product Differentiation |
| :--- | :--- | :--- | :--- |
| **Orval** (`orval`) | Multi-framework OpenAPI client/SDK, MSW mock, and Zod code generator (supports Angular `HttpClient` and `httpResource`) | MIT (`8.55.0` on npm) | **Confirmed:** Generates client code *from* OpenAPI specs. **Observation:** Primary documented workflow is code generation rather than auditing existing hand-written Angular `HttpClient` calls. |
| **`ng-openapi-gen`** (`cyclosproject/ng-openapi-gen`) | Angular-specific OpenAPI 3.0/3.1 `@Injectable()` service generator | MIT (`1.1.1` on npm) | **Confirmed:** Generates Angular services from OpenAPI specs. **Observation:** Focused on code generation rather than reverse-auditing pre-existing Angular services. |
| **`ng-openapi`** (`ng-openapi/ng-openapi`) | Modern Angular-first OpenAPI generator (Signals, `httpResource`, `inject()`, Zod plugins) | MIT (`0.7.1` on npm) | **Confirmed:** Generates modern Angular API clients. *(Note: `ngx-openapi` returned `E404` on npm.)* **Observation:** Focused on generation rather than static source auditing. |
| **Pact** | Consumer-driven contract testing (CDC) framework | MIT | **Confirmed:** Uses consumer contract tests generating Pact JSON files verified against providers (often via Pact Broker). **Differentiation:** Our tool requires no consumer test suite or broker, using static AST analysis instead. |
| **Schemathesis** | Spec-driven API testing and fuzzing against running servers | MIT | **Confirmed:** Tests *running* backend instances against OpenAPI/GraphQL/AsyncAPI specs. **Differentiation:** Our tool inspects frontend Angular source code statically without needing a running backend. |
| **oasdiff** | OpenAPI specification diffing and breaking-change detection | MIT | **Confirmed:** Compares two OpenAPI specs (`v1` vs `v2`). **Differentiation:** Our tool compares Angular frontend source usage against an OpenAPI spec rather than spec-to-spec. |

### Evidence Classification
- **Confirmed Capabilities:** All package versions, licenses, and primary workflows above were verified via `npm.cmd view` and official project documentation/repositories.
- **Assumptions:** We assume many Angular teams have existing hand-written `HttpClient` services (not generated by Orval/`ng-openapi-gen`) where contract drift occurs; this assumption will be validated with real-world Angular fixtures.
- **Potential Product Differentiation:** Focusing specifically on **zero-intrusion static AST auditing of existing Angular `HttpClient` codebases against OpenAPI 3.0–3.2 contracts** with explainable matching and CI quality gates—without replacing Orval/`ng-openapi`, Pact, Schemathesis, or `oasdiff`.

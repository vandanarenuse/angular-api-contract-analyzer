import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { resolveWorkspaceTypeScript } from '../src/core/ts-resolver.js';
import type { ApiCall, OpenApiAnalysisResult, SourceAnalysisResult } from '../src/core/types.js';
import { matchContracts } from '../src/matcher/contract-matcher.js';
import { analyzeOpenApiSpec } from '../src/openapi-analyzer/scalar-adapter.js';
import { analyzeAngularSource } from '../src/source-analyzer/http-client-analyzer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');
const fixtureWorkspace = path.join(repoRoot, 'fixtures', 'angular-projects', 'basic-http-client');
const basicSpecPath = path.join(repoRoot, 'fixtures', 'openapi', 'basic-api.json');

function makeSource(apiCalls: ApiCall[]): SourceAnalysisResult {
  return {
    typescriptVersion: '5.8.3',
    typescriptPath: 'mock',
    analyzedFiles: ['mock.ts'],
    syntaxErrors: [],
    apiCalls,
  };
}

const sampleOpenApi: OpenApiAnalysisResult = {
  valid: true,
  specVersion: '3.0.3',
  servers: ['https://api.example.com/v1'],
  duplicateOperations: [],
  errors: [],
  operations: [
    {
      method: 'GET',
      path: '/api/users',
      normalizedTemplate: '/api/users',
      operationId: 'listUsers',
      pathParams: [],
      queryParams: [],
      querystringParams: [],
    },
    {
      method: 'GET',
      path: '/api/users/{id}',
      normalizedTemplate: '/api/users/{param}',
      operationId: 'getUser',
      pathParams: ['id'],
      queryParams: [],
      querystringParams: [],
    },
    {
      method: 'GET',
      path: '/api/health',
      normalizedTemplate: '/api/health',
      operationId: 'healthCheck',
      pathParams: [],
      queryParams: [],
      querystringParams: [],
    },
  ],
};

function makeCall(overrides: Partial<ApiCall>): ApiCall {
  return {
    httpMethod: 'GET',
    rawUrlExpression: "'/api/users'",
    normalizedPath: '/api/users',
    queryString: null,
    environmentBaseVar: null,
    sourceFile: 'users.service.ts',
    line: 10,
    column: 5,
    injectionStyle: 'constructor',
    resolutionStatus: 'resolved',
    notes: [],
    ...overrides,
  };
}

describe('matchContracts', () => {
  it('17. classifies exact endpoint match as matched-exact', () => {
    const report = matchContracts(makeSource([makeCall({})]), sampleOpenApi);
    expect(report.results[0]?.classification).toBe('matched-exact');
  });

  it('18. classifies parameterized endpoint match as matched-parameterized', () => {
    const report = matchContracts(
      makeSource([
        makeCall({ normalizedPath: '/api/users/123', rawUrlExpression: "'/api/users/123'" }),
        makeCall({ normalizedPath: '/api/users/{id}', resolutionStatus: 'parameterized' }),
      ]),
      sampleOpenApi
    );
    expect(report.results[0]?.classification).toBe('matched-parameterized');
    expect(report.results[1]?.classification).toBe('matched-parameterized');
  });

  it('19. classifies HTTP method mismatch as method-mismatch', () => {
    const report = matchContracts(
      makeSource([makeCall({ httpMethod: 'POST', normalizedPath: '/api/health' })]),
      sampleOpenApi
    );
    expect(report.results[0]?.classification).toBe('method-mismatch');
    expect(report.results[0]?.availableMethods).toEqual(['GET']);
  });

  it('20. classifies missing endpoint as undocumented', () => {
    const report = matchContracts(
      makeSource([makeCall({ normalizedPath: '/api/internal-metrics' })]),
      sampleOpenApi
    );
    expect(report.results[0]?.classification).toBe('undocumented');
  });

  it('21. classifies unresolved dynamic endpoint as unresolved (not undocumented)', () => {
    const report = matchContracts(
      makeSource([
        makeCall({
          normalizedPath: null,
          resolutionStatus: 'unresolved',
          rawUrlExpression: 'this.urlFactory.createEndpoint()',
        }),
      ]),
      sampleOpenApi
    );
    expect(report.results[0]?.classification).toBe('unresolved');
    expect(report.summary.undocumented).toBe(0);
    expect(report.summary.unresolved).toBe(1);
  });

  it('runs end-to-end PoC pipeline on basic-http-client fixture + basic-api.json', async () => {
    const tsCompiler = resolveWorkspaceTypeScript(fixtureWorkspace);
    const source = analyzeAngularSource({ workspaceRoot: fixtureWorkspace, tsCompiler });
    const openapi = await analyzeOpenApiSpec({ specPath: basicSpecPath });
    const report = matchContracts(source, openapi);

    expect(openapi.valid).toBe(true);
    expect(report.summary.totalCalls).toBe(12);
    expect(report.summary.matchedExact).toBe(3); // GET /api/users (x2), POST /api/users
    expect(report.summary.matchedParameterized).toBe(5); // users/{id} (x4), orders/{orderId}
    expect(report.summary.methodMismatches).toBe(1); // POST /api/health
    expect(report.summary.undocumented).toBe(2); // /users (env), /api/internal-metrics
    expect(report.summary.unresolved).toBe(1); // urlFactory.createEndpoint()
    expect(report.disclaimer).toContain('Static path and HTTP method matching only');
  });
});

import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ApiCall, OpenApiAnalysisResult, SourceAnalysisResult } from '../src/core/types.js';
import { matchContracts } from '../src/matcher/contract-matcher.js';
import { analyzeOpenApiContent, analyzeOpenApiSpec } from '../src/openapi-analyzer/scalar-adapter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');
const openapiDir = path.join(repoRoot, 'fixtures', 'openapi');

function makeSource(apiCalls: ApiCall[]): SourceAnalysisResult {
  return {
    typescriptVersion: '5.8.3',
    typescriptPath: 'mock',
    analyzedFiles: ['mock.ts'],
    syntaxErrors: [],
    apiCalls,
  };
}

function makeCall(overrides: Partial<ApiCall>): ApiCall {
  return {
    httpMethod: 'GET',
    rawUrlExpression: "'/api/users'",
    normalizedPath: '/api/users',
    queryString: null,
    environmentBaseVar: null,
    sourceFile: 'test.service.ts',
    line: 1,
    column: 1,
    injectionStyle: 'constructor',
    resolutionStatus: 'resolved',
    notes: [],
    ...overrides,
  };
}

function makeOpenApi(overrides: Partial<OpenApiAnalysisResult>): OpenApiAnalysisResult {
  return {
    valid: true,
    specVersion: '3.1.0',
    servers: [],
    operations: [],
    duplicateOperations: [],
    errors: [],
    ...overrides,
  };
}

describe('Matching reliability', () => {
  it('handles multiple OpenAPI servers and strips server base paths/prefixes', () => {
    const openapi = makeOpenApi({
      servers: ['https://api.example.com/v1', 'https://staging.example.com/v2'],
      operations: [
        {
          method: 'GET',
          path: '/users',
          normalizedTemplate: '/users',
          pathParams: [],
          queryParams: [],
          querystringParams: [],
        },
      ],
    });
    const source = makeSource([
      makeCall({ normalizedPath: 'https://api.example.com/v1/users' }),
      makeCall({ normalizedPath: '/v2/users' }),
    ]);
    const report = matchContracts(source, openapi);
    expect(report.results[0]?.classification).toBe('matched-exact');
    expect(report.results[1]?.classification).toBe('matched-exact');
  });

  it('does not confuse query strings with path parameters', () => {
    const openapi = makeOpenApi({
      operations: [
        {
          method: 'GET',
          path: '/api/items',
          normalizedTemplate: '/api/items',
          pathParams: [],
          queryParams: ['filter'],
          querystringParams: [],
        },
      ],
    });
    const source = makeSource([
      makeCall({ normalizedPath: '/api/items', queryString: 'filter=active&page=2' }),
    ]);
    const report = matchContracts(source, openapi);
    expect(report.results[0]?.classification).toBe('matched-exact');
  });

  it('respects trailing slash configuration (ignore vs strict)', () => {
    const openapi = makeOpenApi({
      operations: [
        {
          method: 'GET',
          path: '/api/users',
          normalizedTemplate: '/api/users',
          pathParams: [],
          queryParams: [],
          querystringParams: [],
        },
      ],
    });
    const source = makeSource([makeCall({ normalizedPath: '/api/users/' })]);

    const ignored = matchContracts(source, openapi, { ignoreTrailingSlash: true });
    expect(ignored.results[0]?.classification).toBe('matched-exact');

    const strict = matchContracts(source, openapi, { ignoreTrailingSlash: false });
    expect(strict.results[0]?.classification).toBe('undocumented');
  });

  it('normalizes URL-encoded literal path segments', () => {
    const openapi = makeOpenApi({
      operations: [
        {
          method: 'GET',
          path: '/api/files/my report',
          normalizedTemplate: '/api/files/my report',
          pathParams: [],
          queryParams: [],
          querystringParams: [],
        },
      ],
    });
    const source = makeSource([makeCall({ normalizedPath: '/api/files/my%20report' })]);
    const report = matchContracts(source, openapi);
    expect(report.results[0]?.classification).toBe('matched-exact');
  });

  it('detects duplicate and ambiguous OpenAPI operations', async () => {
    const duplicateSpec = `
openapi: 3.1.0
info:
  title: Ambiguous Spec
  version: 1.0.0
paths:
  /users/{id}:
    get:
      operationId: getUser
      responses:
        '200':
          description: OK
  /users/{userId}:
    get:
      operationId: getUser
      responses:
        '200':
          description: OK
`;
    const dupRes = await analyzeOpenApiContent(duplicateSpec);
    // @scalar/openapi-parser@0.29.38 rejects duplicate operationId / equivalent templated paths
    expect(dupRes.valid).toBe(false);
    expect(dupRes.errors.length).toBeGreaterThan(0);

    // Also verify contract-matcher flags ambiguous parameterized matches when multiple ops match
    const ambiguousOpenApi = makeOpenApi({
      operations: [
        {
          method: 'GET',
          path: '/users/{id}',
          normalizedTemplate: '/users/{param}',
          operationId: 'getUserById',
          pathParams: ['id'],
          queryParams: [],
          querystringParams: [],
        },
        {
          method: 'GET',
          path: '/users/{userId}',
          normalizedTemplate: '/users/{param}',
          operationId: 'getUserByUserId',
          pathParams: ['userId'],
          queryParams: [],
          querystringParams: [],
        },
      ],
    });
    const source = makeSource([makeCall({ normalizedPath: '/users/123' })]);
    const report = matchContracts(source, ambiguousOpenApi);
    expect(report.results[0]?.classification).toBe('matched-parameterized');
    expect(report.results[0]?.explanation).toContain('ambiguous match');
  });

  it('handles missing OpenAPI specification file gracefully', async () => {
    const res = await analyzeOpenApiSpec({
      specPath: path.join(openapiDir, 'does-not-exist.yaml'),
      allowedRoot: openapiDir,
    });
    expect(res.valid).toBe(false);
    expect(res.errors[0]).toMatch(/not found/);
  });

  it('never classifies unresolved dynamic or environment-suffix calls as undocumented when unresolved', () => {
    const openapi = makeOpenApi({ operations: [] });
    const source = makeSource([
      makeCall({
        normalizedPath: null,
        resolutionStatus: 'unresolved',
        rawUrlExpression: 'this.urlBuilder.get()',
      }),
    ]);
    const report = matchContracts(source, openapi);
    expect(report.results[0]?.classification).toBe('unresolved');
    expect(report.summary.undocumented).toBe(0);
    expect(report.summary.unresolved).toBe(1);
  });
});

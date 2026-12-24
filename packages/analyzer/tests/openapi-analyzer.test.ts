import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { analyzeOpenApiSpec } from '../src/openapi-analyzer/scalar-adapter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');
const openapiDir = path.join(repoRoot, 'fixtures', 'openapi');

describe('analyzeOpenApiSpec', () => {
  it('13. rejects invalid OpenAPI specification with error details', async () => {
    const res = await analyzeOpenApiSpec({
      specPath: path.join(openapiDir, 'invalid-spec.json'),
      allowedRoot: openapiDir,
    });
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThan(0);
  });

  it('14. extracts operations from OpenAPI 3.0 JSON specification', async () => {
    const res = await analyzeOpenApiSpec({
      specPath: path.join(openapiDir, 'basic-api.json'),
      allowedRoot: openapiDir,
    });
    expect(res.valid).toBe(true);
    expect(res.specVersion).toBe('3.0.3');
    expect(res.operations.some((op) => op.method === 'GET' && op.path === '/api/users')).toBe(true);
    expect(res.operations.some((op) => op.method === 'PUT' && op.path === '/api/users/{id}')).toBe(true);
  });

  it('15. extracts operations from OpenAPI 3.1 YAML specification', async () => {
    const res = await analyzeOpenApiSpec({
      specPath: path.join(openapiDir, 'basic-api.yaml'),
      allowedRoot: openapiDir,
    });
    expect(res.valid).toBe(true);
    expect(res.specVersion).toBe('3.1.0');
    expect(res.operations).toHaveLength(2);
    expect(res.operations[1]?.pathParams).toContain('id');
  });

  it('16. validates OpenAPI 3.2 YAML (QUERY method and in: querystring) and distinguishes in: query vs in: querystring', async () => {
    const valid32 = await analyzeOpenApiSpec({
      specPath: path.join(openapiDir, 'openapi-32.yaml'),
      allowedRoot: openapiDir,
    });
    const invalid32 = await analyzeOpenApiSpec({
      specPath: path.join(openapiDir, 'openapi-32-invalid.yaml'),
      allowedRoot: openapiDir,
    });

    expect(invalid32.valid).toBe(false);
    expect(invalid32.errors.length).toBeGreaterThan(0);

    expect(valid32.valid).toBe(true);
    expect(valid32.specVersion).toBe('3.2.0');
    const stdOp = valid32.operations.find((o) => o.path === '/api/standard-query');
    const qsOp = valid32.operations.find((o) => o.path === '/api/search');
    const queryMethodOp = valid32.operations.find((o) => o.path === '/api/items/query');
    expect(stdOp?.queryParams).toEqual(['page']);
    expect(stdOp?.querystringParams).toEqual([]);
    expect(qsOp?.queryParams).toEqual([]);
    expect(qsOp?.querystringParams).toEqual(['advancedFilters']);
    expect(queryMethodOp?.method).toBe('QUERY');
  });

  it('rejects spec paths outside allowedRoot (path traversal protection)', async () => {
    const res = await analyzeOpenApiSpec({
      specPath: path.join(openapiDir, '..', '..', 'package.json'),
      allowedRoot: openapiDir,
    });
    expect(res.valid).toBe(false);
    expect(res.errors[0]).toMatch(/Path traversal rejected/);
  });
});

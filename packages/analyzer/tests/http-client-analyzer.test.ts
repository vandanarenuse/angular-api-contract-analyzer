import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { resolveWorkspaceTypeScript } from '../src/core/ts-resolver.js';
import { analyzeAngularSource } from '../src/source-analyzer/http-client-analyzer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');
const fixtureWorkspace = path.join(repoRoot, 'fixtures', 'angular-projects', 'basic-http-client');

describe('analyzeAngularSource', () => {
  const tsCompiler = resolveWorkspaceTypeScript(fixtureWorkspace);
  const result = analyzeAngularSource({
    workspaceRoot: fixtureWorkspace,
    tsCompiler,
    includeRawExpressions: true,
    includeQueryStrings: true,
  });

  it('1. extracts static GET endpoint', () => {
    const call = result.apiCalls.find(
      (c) => c.httpMethod === 'GET' && c.normalizedPath === '/api/users' && c.rawUrlExpression === "'/api/users'"
    );
    expect(call).toBeDefined();
    expect(call?.resolutionStatus).toBe('resolved');
  });

  it('2. extracts POST endpoint', () => {
    const call = result.apiCalls.find((c) => c.httpMethod === 'POST' && c.normalizedPath === '/api/users');
    expect(call).toBeDefined();
    expect(call?.resolutionStatus).toBe('resolved');
  });

  it('3. extracts PUT endpoint', () => {
    const call = result.apiCalls.find((c) => c.httpMethod === 'PUT' && c.normalizedPath === '/api/users/{id}');
    expect(call).toBeDefined();
    expect(call?.resolutionStatus).toBe('parameterized');
  });

  it('4. extracts PATCH endpoint', () => {
    const call = result.apiCalls.find((c) => c.httpMethod === 'PATCH' && c.normalizedPath === '/api/users/{id}');
    expect(call).toBeDefined();
    expect(call?.resolutionStatus).toBe('parameterized');
  });

  it('5. extracts DELETE endpoint', () => {
    const call = result.apiCalls.find((c) => c.httpMethod === 'DELETE' && c.normalizedPath === '/api/users/{id}');
    expect(call).toBeDefined();
    expect(call?.resolutionStatus).toBe('parameterized');
  });

  it('6. extracts HttpClient.request() call', () => {
    const requestCalls = result.apiCalls.filter(
      (c) => c.httpMethod === 'GET' && c.normalizedPath === '/api/users'
    );
    expect(requestCalls.length).toBeGreaterThanOrEqual(2);
  });

  it('7. detects constructor-injected HttpClient', () => {
    const usersCalls = result.apiCalls.filter((c) => c.sourceFile.endsWith('users.service.ts'));
    expect(usersCalls.length).toBeGreaterThan(0);
    expect(usersCalls.every((c) => c.injectionStyle === 'constructor')).toBe(true);
  });

  it('8. detects inject(HttpClient) field injection', () => {
    const ordersCalls = result.apiCalls.filter((c) => c.sourceFile.endsWith('orders.service.ts'));
    expect(ordersCalls.length).toBeGreaterThan(0);
    expect(ordersCalls.every((c) => c.injectionStyle === 'inject')).toBe(true);
  });

  it('9. resolves environment URL and preserves suffix if environment base is unknown', () => {
    const envCall = result.apiCalls.find((c) => c.environmentBaseVar === 'environment.apiUrl');
    expect(envCall).toBeDefined();
    expect(envCall?.normalizedPath).toBe('https://api.example.com/v1/users');

    // Also test when environment base cannot be resolved
    const unresolvedEnvResult = analyzeAngularSource({
      workspaceRoot: fixtureWorkspace,
      tsCompiler,
      environmentValues: {},
    });
    const suffixCall = unresolvedEnvResult.apiCalls.find((c) => c.environmentBaseVar === 'environment.apiUrl');
    expect(suffixCall?.resolutionStatus).toBe('environment-suffix');
    expect(suffixCall?.normalizedPath).toBe('/users');
  });

  it('10. normalizes parameterized URL and separates query string', () => {
    const orderCall = result.apiCalls.find((c) => c.normalizedPath === '/api/orders/{orderId}');
    expect(orderCall).toBeDefined();
    expect(orderCall?.queryString).toBe('include=items');
    expect(orderCall?.resolutionStatus).toBe('parameterized');
  });

  it('11. classifies fully dynamic URL as unresolved without fabricating an endpoint', () => {
    const dynamicCall = result.apiCalls.find((c) => c.rawUrlExpression?.includes('createEndpoint'));
    expect(dynamicCall).toBeDefined();
    expect(dynamicCall?.resolutionStatus).toBe('unresolved');
    expect(dynamicCall?.normalizedPath).toBeNull();
  });

  it('12. reports invalid TypeScript syntax diagnostics cleanly', () => {
    const badDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aaca-bad-ts-'));
    try {
      fs.mkdirSync(path.join(badDir, 'src'), { recursive: true });
      fs.writeFileSync(path.join(badDir, 'tsconfig.json'), JSON.stringify({ include: ['src/**/*.ts'] }));
      fs.writeFileSync(path.join(badDir, 'src', 'broken.ts'), 'export class Broken { get( { return ; }');
      const badResult = analyzeAngularSource({
        workspaceRoot: badDir,
        tsCompiler,
      });
      expect(badResult.syntaxErrors.length).toBeGreaterThan(0);
    } finally {
      fs.rmSync(badDir, { recursive: true, force: true });
    }
  });
});

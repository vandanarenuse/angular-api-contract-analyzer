import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  assertSafeOutputPath,
  redactSecrets,
  SecurityError,
  validateSafePath,
} from '../src/core/security.js';
import { resolveWorkspaceTypeScript } from '../src/core/ts-resolver.js';
import { analyzeOpenApiContent, analyzeOpenApiSpec } from '../src/openapi-analyzer/scalar-adapter.js';
import { analyzeAngularSource } from '../src/source-analyzer/http-client-analyzer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');
const fixtureWorkspace = path.join(repoRoot, 'fixtures', 'angular-projects', 'basic-http-client');

describe('Security controls', () => {
  it('1. rejects directory traversal outside allowedRoot', async () => {
    const allowed = path.join(repoRoot, 'fixtures', 'openapi');
    const res = await analyzeOpenApiSpec({
      specPath: path.join(allowed, '..', '..', 'package.json'),
      allowedRoot: allowed,
    });
    expect(res.valid).toBe(false);
    expect(res.errors[0]).toMatch(/Path traversal rejected/);
  });

  it('2. rejects symbolic-link / junction escape outside allowedRoot', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aaca-sym-root-'));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'aaca-sym-out-'));
    try {
      const secretFile = path.join(outside, 'secret.json');
      fs.writeFileSync(secretFile, '{}');
      const linkDir = path.join(root, 'linked-out');
      fs.symlinkSync(outside, linkDir, 'junction');
      const escapedPath = path.join(linkDir, 'secret.json');
      expect(() => validateSafePath(escapedPath, root)).toThrowError(SecurityError);
      expect(() => validateSafePath(escapedPath, root)).toThrowError(/Symlink escape rejected/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });

  it('3. blocks external HTTP, HTTPS, file://, and relative path $ref pointers without fetching', async () => {
    const externalRefs = [
      'https://evil.example.com/schema.json',
      'http://127.0.0.1:8080/internal.json',
      'file:///etc/passwd',
      '../secret.yaml#/components/schemas/Key',
    ];
    for (const ref of externalRefs) {
      const spec = `
openapi: 3.1.0
info:
  title: External Ref Test
  version: 1.0.0
paths:
  /users:
    get:
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                $ref: '${ref}'
`;
      const res = await analyzeOpenApiContent(spec);
      expect(res.valid).toBe(false);
      expect(res.errors[0]).toMatch(/External or escaping \$ref blocked/);
    }
  });

  it('4. omits raw URLs/query strings by default and redacts custom credentials & unusual tokens when enabled', () => {
    const tempWs = fs.mkdtempSync(path.join(os.tmpdir(), 'aaca-secret-ws-'));
    try {
      fs.mkdirSync(path.join(tempWs, 'src', 'environments'), { recursive: true });
      fs.mkdirSync(path.join(tempWs, 'src', 'app'), { recursive: true });
      fs.writeFileSync(path.join(tempWs, 'tsconfig.json'), JSON.stringify({ include: ['src/**/*.ts'] }));
      fs.writeFileSync(
        path.join(tempWs, 'src', 'environments', 'environment.ts'),
        `export const environment = { apiUrl: 'https://api.example.com', apiKey: 'SUPER_SECRET_KEY_123', authToken: 'tok_xyz', clientSecret: 'cs_999' };`
      );
      fs.writeFileSync(
        path.join(tempWs, 'src', 'app', 'auth.service.ts'),
        `
        export interface HttpClient { get(url: string): unknown; }
        export class AuthService {
          constructor(private http: HttpClient) {}
          callWithSecret() {
            return this.http.get('/api/data?access_token=my_secret_token_999&x-api-key=custom123&sig=abc987&page=1');
          }
        }
        `
      );
      const tsCompiler = resolveWorkspaceTypeScript(fixtureWorkspace);

      // Default mode: rawUrlExpression & queryString omitted, no env values in diagnostics
      const defaultResult = analyzeAngularSource({ workspaceRoot: tempWs, tsCompiler });
      expect(defaultResult.apiCalls[0]?.rawUrlExpression).toBeNull();
      expect(defaultResult.apiCalls[0]?.queryString).toBeNull();
      const defaultSerialized = JSON.stringify(defaultResult);
      expect(defaultSerialized).not.toContain('SUPER_SECRET_KEY_123');
      expect(defaultSerialized).not.toContain('tok_xyz');
      expect(defaultSerialized).not.toContain('cs_999');
      expect(defaultSerialized).not.toContain('my_secret_token_999');

      // Opt-in mode: secondary redaction masks standard and custom credentials
      const optInResult = analyzeAngularSource({
        workspaceRoot: tempWs,
        tsCompiler,
        includeRawExpressions: true,
        includeQueryStrings: true,
      });
      const optInSerialized = JSON.stringify(optInResult);
      expect(optInSerialized).not.toContain('my_secret_token_999');
      expect(optInSerialized).not.toContain('custom123');
      expect(optInSerialized).not.toContain('abc987');
      expect(optInResult.apiCalls[0]?.queryString).toContain('access_token=[REDACTED]');
      expect(optInResult.apiCalls[0]?.queryString).toContain('x-api-key=[REDACTED]');
      expect(optInResult.apiCalls[0]?.queryString).toContain('sig=[REDACTED]');

      // Unusual token formats: JWT, URL userinfo, Bearer
      expect(redactSecrets('Authorization: Bearer eyJhbGciOiJIUzI1NiJ9')).toContain('Bearer [REDACTED]');
      expect(redactSecrets('token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.sig12345')).toContain('[REDACTED');
      expect(redactSecrets('https://admin:s3cr3t@api.example.com/v1')).toBe('https://[REDACTED]@api.example.com/v1');
    } finally {
      fs.rmSync(tempWs, { recursive: true, force: true });
    }
  });

  it('5. rejects oversized specifications and deeply nested inputs', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aaca-size-'));
    try {
      const bigFile = path.join(tempDir, 'big.json');
      fs.writeFileSync(bigFile, JSON.stringify({ openapi: '3.0.3', info: { title: 'Big', version: '1' }, paths: {} }));
      const sizeRes = await analyzeOpenApiSpec({ specPath: bigFile, allowedRoot: tempDir, maxSpecBytes: 10 });
      expect(sizeRes.valid).toBe(false);
      expect(sizeRes.errors[0]).toMatch(/exceeds limit/);

      let nested: Record<string, unknown> = { type: 'string' };
      for (let i = 0; i < 30; i++) {
        nested = { properties: { a: nested } };
      }
      const deepSpec = JSON.stringify({
        openapi: '3.1.0',
        info: { title: 'Deep', version: '1.0.0' },
        paths: {},
        components: { schemas: { Deep: nested } },
      });
      const depthRes = await analyzeOpenApiContent(deepSpec, { maxNestingDepth: 20 });
      expect(depthRes.valid).toBe(false);
      expect(depthRes.errors[0]).toMatch(/maximum nesting depth/);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('6. rejects malicious filenames (null bytes and disallowed extensions)', async () => {
    const resNull = await analyzeOpenApiSpec({ specPath: 'bad\0spec.yaml' });
    expect(resNull.valid).toBe(false);
    expect(resNull.errors[0]).toMatch(/null bytes/);

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aaca-ext-'));
    try {
      const badExt = path.join(tempDir, 'payload.exe');
      fs.writeFileSync(badExt, 'not yaml');
      const resExt = await analyzeOpenApiSpec({ specPath: badExt, allowedRoot: tempDir });
      expect(resExt.valid).toBe(false);
      expect(resExt.errors[0]).toMatch(/Unsupported specification file extension/);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('7. handles malformed YAML/JSON parser errors safely without crashing', async () => {
    const malformed = `openapi: 3.1.0\npaths:\n  /bad: [unclosed`;
    const res = await analyzeOpenApiContent(malformed);
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThan(0);
  });

  it('8. blocks unauthorized report output paths and accidental overwrites', () => {
    const outRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aaca-out-'));
    try {
      expect(() =>
        assertSafeOutputPath(path.join(outRoot, '..', 'evil.json'), outRoot)
      ).toThrowError(SecurityError);

      const existing = path.join(outRoot, 'report.json');
      fs.writeFileSync(existing, '{}');
      expect(() => assertSafeOutputPath(existing, outRoot)).toThrowError(/Refusing to overwrite/);
      expect(() => assertSafeOutputPath(existing, outRoot, { overwrite: true })).not.toThrow();
    } finally {
      fs.rmSync(outRoot, { recursive: true, force: true });
    }
  });

  it('9. enforces maxSourceFiles and maxAnalysisDurationMs resource limits', () => {
    const tsCompiler = resolveWorkspaceTypeScript(fixtureWorkspace);
    expect(() =>
      analyzeAngularSource({
        workspaceRoot: fixtureWorkspace,
        tsCompiler,
        limits: { maxSourceFiles: 1 },
      })
    ).toThrowError(/Source file count/);

    expect(() =>
      analyzeAngularSource({
        workspaceRoot: fixtureWorkspace,
        tsCompiler,
        limits: { maxAnalysisDurationMs: -1 },
      })
    ).toThrowError(/exceeded maximum duration/);
  });
});

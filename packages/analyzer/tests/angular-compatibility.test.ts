import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { resolveWorkspaceTypeScript } from '../src/core/ts-resolver.js';
import { analyzeAngularSource } from '../src/source-analyzer/http-client-analyzer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');

const ANGULAR_TARGETS = [
  { name: 'ng17', expectedTsPrefix: '5.4.' },
  { name: 'ng18', expectedTsPrefix: '5.5.' },
  { name: 'ng19', expectedTsPrefix: '5.8.' },
  { name: 'ng20', expectedTsPrefix: '5.9.' },
  { name: 'ng21', expectedTsPrefix: '5.9.' },
] as const;

describe('Real Angular 17-21 compatibility workspaces', () => {
  for (const target of ANGULAR_TARGETS) {
    it(`resolves TypeScript (${target.expectedTsPrefix}x) and extracts real @angular/common/http calls for ${target.name}`, () => {
      const workspaceRoot = path.join(repoRoot, 'fixtures', 'angular-projects', target.name);
      const tsCompiler = resolveWorkspaceTypeScript(workspaceRoot);

      expect(tsCompiler.version.startsWith(target.expectedTsPrefix)).toBe(true);
      expect(tsCompiler.resolvedPath).toContain(path.join('fixtures', 'angular-projects', target.name));

      const sourceResult = analyzeAngularSource({ workspaceRoot, tsCompiler });
      expect(sourceResult.syntaxErrors).toHaveLength(0);
      expect(sourceResult.apiCalls).toHaveLength(3);

      const getUsers = sourceResult.apiCalls.find(
        (c) => c.httpMethod === 'GET' && c.normalizedPath === '/api/users'
      );
      const getUser = sourceResult.apiCalls.find(
        (c) => c.httpMethod === 'GET' && c.normalizedPath === '/api/users/{id}'
      );
      const createOrder = sourceResult.apiCalls.find(
        (c) => c.httpMethod === 'POST' && c.normalizedPath === '/api/orders'
      );

      expect(getUsers?.injectionStyle).toBe('constructor');
      expect(getUser?.injectionStyle).toBe('constructor');
      expect(getUser?.resolutionStatus).toBe('parameterized');
      expect(createOrder?.injectionStyle).toBe('inject');
    });
  }
});

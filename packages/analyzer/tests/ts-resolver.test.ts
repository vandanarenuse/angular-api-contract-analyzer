import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { resolveWorkspaceTypeScript, TypeScriptResolutionError } from '../src/core/ts-resolver.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');
const fixtureWorkspace = path.join(repoRoot, 'fixtures', 'angular-projects', 'basic-http-client');

describe('resolveWorkspaceTypeScript', () => {
  it('resolves the TypeScript compiler from the target fixture workspace', () => {
    const resolved = resolveWorkspaceTypeScript(fixtureWorkspace);
    expect(resolved.version).toMatch(/^5\./);
    expect(resolved.resolvedPath).toContain('typescript');
    expect(typeof resolved.ts.createProgram).toBe('function');
  });

  it('throws a clear actionable error when target workspace has no typescript installed', () => {
    const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aaca-no-ts-'));
    try {
      fs.writeFileSync(path.join(emptyDir, 'package.json'), JSON.stringify({ name: 'no-ts', private: true }));
      expect(() => resolveWorkspaceTypeScript(emptyDir)).toThrowError(TypeScriptResolutionError);
      expect(() => resolveWorkspaceTypeScript(emptyDir)).toThrowError(/Failed to resolve "typescript"/);
    } finally {
      fs.rmSync(emptyDir, { recursive: true, force: true });
    }
  });
});

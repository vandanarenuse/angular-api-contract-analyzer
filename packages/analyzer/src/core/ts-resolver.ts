import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import type * as ts from 'typescript';
import { assertCleanFilename } from './security.js';
import type { TypeScriptResolutionResult } from './types.js';

export class TypeScriptResolutionError extends Error {
  constructor(
    public readonly workspaceRoot: string,
    message: string
  ) {
    super(message);
    this.name = 'TypeScriptResolutionError';
  }
}

/**
 * Resolves the `typescript` compiler installed in the target Angular workspace.
 * Does not silently fall back to the analyzer's own TypeScript version.
 */
export function resolveWorkspaceTypeScript(workspaceRoot: string): TypeScriptResolutionResult {
  assertCleanFilename(workspaceRoot);
  const absoluteRoot = path.resolve(workspaceRoot);
  if (!fs.existsSync(absoluteRoot)) {
    throw new TypeScriptResolutionError(
      absoluteRoot,
      `Target Angular workspace does not exist: ${absoluteRoot}`
    );
  }

  let resolvedPath: string;
  try {
    const anchorFile = path.join(absoluteRoot, 'package.json');
    const localRequire = createRequire(anchorFile);
    resolvedPath = localRequire.resolve('typescript', { paths: [absoluteRoot] });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new TypeScriptResolutionError(
      absoluteRoot,
      `Failed to resolve "typescript" from target Angular workspace "${absoluteRoot}". ` +
        `Ensure dependencies are installed in the target project (e.g., npm install). ` +
        `Silent fallback to the analyzer's bundled TypeScript is disabled. Details: ${detail}`
    );
  }

  const requireFromResolved = createRequire(import.meta.url);
  const tsModule = requireFromResolved(resolvedPath) as typeof ts;

  if (!tsModule || typeof tsModule.createProgram !== 'function' || typeof tsModule.version !== 'string') {
    throw new TypeScriptResolutionError(
      absoluteRoot,
      `Resolved module at "${resolvedPath}" is not a valid TypeScript compiler.`
    );
  }

  return {
    ts: tsModule,
    version: tsModule.version,
    resolvedPath,
  };
}

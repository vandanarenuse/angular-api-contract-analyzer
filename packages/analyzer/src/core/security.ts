import * as fs from 'node:fs';
import * as path from 'node:path';

export class SecurityError extends Error {
  constructor(
    public readonly code:
      | 'INVALID_FILENAME'
      | 'PATH_TRAVERSAL'
      | 'SYMLINK_ESCAPE'
      | 'UNAUTHORIZED_OUTPUT_PATH'
      | 'FILE_EXISTS'
      | 'RESOURCE_LIMIT'
      | 'EXTERNAL_REF_BLOCKED',
    message: string
  ) {
    super(message);
    this.name = 'SecurityError';
  }
}

export interface ResourceLimits {
  maxSpecBytes: number;
  maxSourceFiles: number;
  maxSourceFileBytes: number;
  maxAnalysisDurationMs: number;
  maxNestingDepth: number;
}

export const DEFAULT_RESOURCE_LIMITS: ResourceLimits = {
  maxSpecBytes: 10 * 1024 * 1024, // 10 MB
  maxSourceFiles: 2000,
  maxSourceFileBytes: 2 * 1024 * 1024, // 2 MB
  maxAnalysisDurationMs: 30_000, // 30 seconds
  maxNestingDepth: 100,
};

const SENSITIVE_KEY_PATTERN =
  /^(?:.*(?:secret|token|password|passwd|pwd|apikey|api_key|auth|cookie|session|credential|private_?key|bearer|signature|csrf).*)$/i;

const SENSITIVE_KV_IN_TEXT =
  /((?:access_?token|refresh_?token|private_?token|x[-_]?(?:api[-_]?key|auth[-_]?token)|client_?secret|api_?key|apikey|password|passwd|pwd|secret|token|auth|authorization|cookie|session(?:_?id)?|credential|signature|sig|key)=)([^&\s'"`]+)/gi;

const BEARER_PATTERN = /(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi;
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]{4,}\.eyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\b/g;
const URL_USERINFO_PATTERN = /(https?:\/\/)([^:@\s/]+:[^@\s/]+@)/gi;

/**
 * Rejects null bytes and ASCII control characters in file paths.
 */
export function assertCleanFilename(targetPath: string): void {
  if (/[\x00-\x1f]/.test(targetPath)) {
    throw new SecurityError(
      'INVALID_FILENAME',
      'Path contains null bytes or control characters.'
    );
  }
}

/**
 * Resolves a path and ensures neither the path nor any symlink escapes `allowedRoot`.
 */
export function validateSafePath(targetPath: string, allowedRoot: string): string {
  assertCleanFilename(targetPath);
  assertCleanFilename(allowedRoot);

  const resolvedRoot = path.resolve(allowedRoot);
  const realRoot = fs.existsSync(resolvedRoot) ? fs.realpathSync(resolvedRoot) : resolvedRoot;

  const resolvedTarget = path.resolve(targetPath);
  const lexRel = path.relative(resolvedRoot, resolvedTarget);
  if (lexRel.startsWith('..') || path.isAbsolute(lexRel)) {
    throw new SecurityError(
      'PATH_TRAVERSAL',
      `Path traversal rejected: "${resolvedTarget}" is outside allowed root "${resolvedRoot}".`
    );
  }

  if (fs.existsSync(resolvedTarget)) {
    const realTarget = fs.realpathSync(resolvedTarget);
    const realRel = path.relative(realRoot, realTarget);
    if (realRel.startsWith('..') || path.isAbsolute(realRel)) {
      throw new SecurityError(
        'SYMLINK_ESCAPE',
        `Symlink escape rejected: "${resolvedTarget}" resolves outside allowed root "${realRoot}".`
      );
    }
    return realTarget;
  }

  return resolvedTarget;
}

/**
 * Validates that a report output path is inside `allowedRoot`, does not escape via symlinks,
 * and does not overwrite existing files unless `overwrite` is explicitly true.
 */
export function assertSafeOutputPath(
  outPath: string,
  allowedRoot: string,
  options: { overwrite?: boolean } = {}
): string {
  assertCleanFilename(outPath);
  const resolvedRoot = path.resolve(allowedRoot);
  const realRoot = fs.existsSync(resolvedRoot) ? fs.realpathSync(resolvedRoot) : resolvedRoot;
  const resolvedOut = path.resolve(outPath);

  const lexRel = path.relative(resolvedRoot, resolvedOut);
  if (lexRel.startsWith('..') || path.isAbsolute(lexRel)) {
    throw new SecurityError(
      'UNAUTHORIZED_OUTPUT_PATH',
      `Unauthorized output path: "${resolvedOut}" is outside allowed root "${resolvedRoot}".`
    );
  }

  // Check nearest existing ancestor for symlink escape
  let cursor = path.dirname(resolvedOut);
  while (!fs.existsSync(cursor)) {
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
  if (fs.existsSync(cursor)) {
    const realAncestor = fs.realpathSync(cursor);
    const ancestorRel = path.relative(realRoot, realAncestor);
    if (ancestorRel.startsWith('..') || path.isAbsolute(ancestorRel)) {
      throw new SecurityError(
        'SYMLINK_ESCAPE',
        `Output path ancestor escapes allowed root via symlink: "${cursor}".`
      );
    }
  }

  if (fs.existsSync(resolvedOut)) {
    const realOut = fs.realpathSync(resolvedOut);
    const realRel = path.relative(realRoot, realOut);
    if (realRel.startsWith('..') || path.isAbsolute(realRel)) {
      throw new SecurityError(
        'SYMLINK_ESCAPE',
        `Output file symlink escapes allowed root: "${resolvedOut}".`
      );
    }
    if (!options.overwrite) {
      throw new SecurityError(
        'FILE_EXISTS',
        `Refusing to overwrite existing file without explicit permission: "${resolvedOut}".`
      );
    }
  }

  return resolvedOut;
}

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY_PATTERN.test(key);
}

export function redactSecrets(input: string): string {
  return input
    .replace(URL_USERINFO_PATTERN, '$1[REDACTED]@')
    .replace(JWT_PATTERN, '[REDACTED_JWT]')
    .replace(SENSITIVE_KV_IN_TEXT, '$1[REDACTED]')
    .replace(BEARER_PATTERN, '$1[REDACTED]');
}

export function checkNestingDepth(value: unknown, maxDepth: number, current = 0): void {
  if (current > maxDepth) {
    throw new SecurityError(
      'RESOURCE_LIMIT',
      `Specification exceeds maximum nesting depth of ${maxDepth}.`
    );
  }
  if (value && typeof value === 'object') {
    if (Array.isArray(value)) {
      for (const item of value) {
        checkNestingDepth(item, maxDepth, current + 1);
      }
    } else {
      for (const v of Object.values(value as Record<string, unknown>)) {
        checkNestingDepth(v, maxDepth, current + 1);
      }
    }
  }
}

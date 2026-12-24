import * as fs from 'node:fs';
import * as path from 'node:path';
import { validate } from '@scalar/openapi-parser';
import {
  assertCleanFilename,
  checkNestingDepth,
  DEFAULT_RESOURCE_LIMITS,
  redactSecrets,
  SecurityError,
  validateSafePath,
} from '../core/security.js';
import type { HttpMethod, OpenApiAnalysisResult, OpenApiOperation } from '../core/types.js';

const SUPPORTED_METHODS = new Set<string>([
  'get',
  'post',
  'put',
  'patch',
  'delete',
  'head',
  'options',
  'trace',
  'query',
]);

const ALLOWED_SPEC_EXTENSIONS = new Set(['.json', '.yaml', '.yml']);

export interface LoadOpenApiOptions {
  specPath: string;
  allowedRoot?: string;
  maxSpecBytes?: number;
  maxNestingDepth?: number;
}

/**
 * Loads, validates, and extracts normalized operations from an OpenAPI 3.0 / 3.1 / 3.2
 * JSON or YAML file using @scalar/openapi-parser@0.24.1.
 * External $ref fetching is disabled.
 */
export async function analyzeOpenApiSpec(options: LoadOpenApiOptions): Promise<OpenApiAnalysisResult> {
  let resolvedSpecPath: string;
  try {
    assertCleanFilename(options.specPath);
    resolvedSpecPath = options.allowedRoot
      ? validateSafePath(options.specPath, options.allowedRoot)
      : path.resolve(options.specPath);
  } catch (err) {
    return {
      valid: false,
      specVersion: null,
      servers: [],
      operations: [],
      duplicateOperations: [],
      errors: [err instanceof Error ? redactSecrets(err.message) : String(err)],
    };
  }

  const ext = path.extname(resolvedSpecPath).toLowerCase();
  if (!ALLOWED_SPEC_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      specVersion: null,
      servers: [],
      operations: [],
      duplicateOperations: [],
      errors: [`Unsupported specification file extension "${ext}". Allowed: .json, .yaml, .yml.`],
    };
  }

  if (!fs.existsSync(resolvedSpecPath)) {
    return {
      valid: false,
      specVersion: null,
      servers: [],
      operations: [],
      duplicateOperations: [],
      errors: [`OpenAPI specification file not found: ${path.basename(resolvedSpecPath)}`],
    };
  }

  const maxBytes = options.maxSpecBytes ?? DEFAULT_RESOURCE_LIMITS.maxSpecBytes;
  const stat = fs.statSync(resolvedSpecPath);
  if (stat.size > maxBytes) {
    return {
      valid: false,
      specVersion: null,
      servers: [],
      operations: [],
      duplicateOperations: [],
      errors: [`OpenAPI specification size (${stat.size} bytes) exceeds limit (${maxBytes} bytes).`],
    };
  }

  const rawContent = fs.readFileSync(resolvedSpecPath, 'utf8');
  return analyzeOpenApiContent(rawContent, {
    maxNestingDepth: options.maxNestingDepth ?? DEFAULT_RESOURCE_LIMITS.maxNestingDepth,
  });
}

/**
 * Parses and validates raw OpenAPI JSON or YAML content without external reference loading.
 */
export async function analyzeOpenApiContent(
  rawContent: string,
  options: { maxNestingDepth?: number } = {}
): Promise<OpenApiAnalysisResult> {
  const maxBytes = DEFAULT_RESOURCE_LIMITS.maxSpecBytes;
  if (Buffer.byteLength(rawContent, 'utf8') > maxBytes) {
    return {
      valid: false,
      specVersion: null,
      servers: [],
      operations: [],
      duplicateOperations: [],
      errors: [`OpenAPI specification content exceeds maximum size (${maxBytes} bytes).`],
    };
  }

  let result: Awaited<ReturnType<typeof validate>>;
  try {
    result = await validate(rawContent);
  } catch (err) {
    return {
      valid: false,
      specVersion: null,
      servers: [],
      operations: [],
      duplicateOperations: [],
      errors: [err instanceof Error ? redactSecrets(err.message) : String(err)],
    };
  }

  const errors: string[] = [];
  if (Array.isArray(result.errors)) {
    for (const err of result.errors) {
      if (typeof err === 'string') {
        errors.push(redactSecrets(err));
      } else if (err && typeof err === 'object' && 'message' in err) {
        errors.push(redactSecrets(String(err.message)));
      } else {
        errors.push(redactSecrets(JSON.stringify(err)));
      }
    }
  }

  const schema = result.schema as Record<string, unknown> | undefined;
  if (schema) {
    try {
      checkNestingDepth(schema, options.maxNestingDepth ?? DEFAULT_RESOURCE_LIMITS.maxNestingDepth);
      const externalRefs = findBlockedExternalRefs(schema);
      if (externalRefs.length > 0) {
        return {
          valid: false,
          specVersion: typeof schema.openapi === 'string' ? schema.openapi : null,
          servers: [],
          operations: [],
          duplicateOperations: [],
          errors: externalRefs.map((ref) => `External or escaping $ref blocked: ${ref}`),
        };
      }
    } catch (err) {
      if (err instanceof SecurityError) {
        return {
          valid: false,
          specVersion: null,
          servers: [],
          operations: [],
          duplicateOperations: [],
          errors: [err.message],
        };
      }
      throw err;
    }
  }

  if (!result.valid || !schema) {
    return {
      valid: false,
      specVersion: typeof schema?.openapi === 'string' ? schema.openapi : null,
      servers: [],
      operations: [],
      duplicateOperations: [],
      errors: errors.length > 0 ? errors : ['OpenAPI specification failed validation.'],
    };
  }

  const specVersion = typeof schema.openapi === 'string' ? schema.openapi : null;
  const servers = extractServerUrls(schema.servers);
  const operations = extractOperations(schema.paths);
  const duplicateOperations = detectDuplicateOperations(operations);

  return {
    valid: true,
    specVersion,
    servers,
    operations,
    duplicateOperations,
    errors: [],
  };
}

function findBlockedExternalRefs(node: unknown, found: string[] = []): string[] {
  if (!node || typeof node !== 'object') return found;
  if (Array.isArray(node)) {
    for (const item of node) findBlockedExternalRefs(item, found);
    return found;
  }
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (k === '$ref' && typeof v === 'string') {
      const trimmed = v.trim();
      if (!trimmed.startsWith('#')) {
        found.push(trimmed);
      }
    } else if (v && typeof v === 'object') {
      findBlockedExternalRefs(v, found);
    }
  }
  return found;
}

function extractServerUrls(serversField: unknown): string[] {
  if (!Array.isArray(serversField)) return [];
  const urls: string[] = [];
  for (const item of serversField) {
    if (item && typeof item === 'object' && 'url' in item && typeof item.url === 'string') {
      urls.push(item.url);
    }
  }
  return urls;
}

function extractOperations(pathsField: unknown): OpenApiOperation[] {
  if (!pathsField || typeof pathsField !== 'object') return [];
  const operations: OpenApiOperation[] = [];

  for (const [rawPath, pathItem] of Object.entries(pathsField as Record<string, unknown>)) {
    if (!pathItem || typeof pathItem !== 'object') continue;
    const pathLevelParams = extractParameters((pathItem as Record<string, unknown>).parameters);

    for (const [methodKey, opValue] of Object.entries(pathItem as Record<string, unknown>)) {
      const lowerMethod = methodKey.toLowerCase();
      if (!SUPPORTED_METHODS.has(lowerMethod) || !opValue || typeof opValue !== 'object') {
        continue;
      }

      const opObj = opValue as Record<string, unknown>;
      const opParams = extractParameters(opObj.parameters);
      const mergedParams = [...pathLevelParams, ...opParams];

      const pathParams = mergedParams.filter((p) => p.in === 'path').map((p) => p.name);
      const queryParams = mergedParams.filter((p) => p.in === 'query').map((p) => p.name);
      const querystringParams = mergedParams.filter((p) => p.in === 'querystring').map((p) => p.name);

      const operation: OpenApiOperation = {
        method: lowerMethod.toUpperCase() as HttpMethod,
        path: rawPath,
        normalizedTemplate: normalizeOpenApiPath(rawPath),
        pathParams,
        queryParams,
        querystringParams,
      };
      if (typeof opObj.operationId === 'string') {
        operation.operationId = opObj.operationId;
      }
      if (typeof opObj.deprecated === 'boolean') {
        operation.deprecated = opObj.deprecated;
      }
      operations.push(operation);
    }
  }

  return operations;
}

function extractParameters(paramsField: unknown): Array<{ name: string; in: string }> {
  if (!Array.isArray(paramsField)) return [];
  const out: Array<{ name: string; in: string }> = [];
  for (const p of paramsField) {
    if (p && typeof p === 'object' && 'name' in p && 'in' in p) {
      out.push({ name: String(p.name), in: String(p.in) });
    }
  }
  return out;
}

function detectDuplicateOperations(
  operations: OpenApiOperation[]
): OpenApiAnalysisResult['duplicateOperations'] {
  const duplicates: OpenApiAnalysisResult['duplicateOperations'] = [];
  const seenOpIds = new Set<string>();
  const seenNormalized = new Set<string>();

  for (const op of operations) {
    if (op.operationId) {
      if (seenOpIds.has(op.operationId)) {
        duplicates.push({
          operationId: op.operationId,
          method: op.method,
          path: op.path,
          reason: `Duplicate operationId "${op.operationId}".`,
        });
      }
      seenOpIds.add(op.operationId);
    }

    const key = `${op.method} ${op.normalizedTemplate}`;
    if (seenNormalized.has(key)) {
      duplicates.push({
        ...(op.operationId ? { operationId: op.operationId } : {}),
        method: op.method,
        path: op.path,
        reason: `Ambiguous normalized operation "${key}" collides with another path template.`,
      });
    }
    seenNormalized.add(key);
  }

  return duplicates;
}

export function normalizeOpenApiPath(rawPath: string): string {
  const trimmed = rawPath.length > 1 && rawPath.endsWith('/') ? rawPath.slice(0, -1) : rawPath;
  return trimmed.replace(/\{[^}]+\}/g, '{param}');
}

import * as fs from 'node:fs';
import * as path from 'node:path';
import type * as ts from 'typescript';
import {
  DEFAULT_RESOURCE_LIMITS,
  isSensitiveKey,
  redactSecrets,
  type ResourceLimits,
  SecurityError,
  validateSafePath,
} from '../core/security.js';
import type {
  ApiCall,
  HttpMethod,
  InjectionStyle,
  SourceAnalysisResult,
  TypeScriptResolutionResult,
} from '../core/types.js';

const HTTP_CONVENIENCE_METHODS = new Map<string, HttpMethod>([
  ['get', 'GET'],
  ['post', 'POST'],
  ['put', 'PUT'],
  ['patch', 'PATCH'],
  ['delete', 'DELETE'],
]);

const VALID_HTTP_METHODS = new Set<HttpMethod>([
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
  'TRACE',
  'QUERY',
]);

const IGNORED_DIRS = new Set(['node_modules', 'dist', '.git', '.angular', 'coverage']);

export interface AnalyzeSourceOptions {
  workspaceRoot: string;
  tsconfigPath?: string;
  tsCompiler: TypeScriptResolutionResult;
  environmentValues?: Record<string, string>;
  limits?: Partial<ResourceLimits>;
  /** Include raw TypeScript URL expressions in output (default: false for secret protection). */
  includeRawExpressions?: boolean;
  /** Include query string values in output (default: false for secret protection). */
  includeQueryStrings?: boolean;
}

/**
 * Analyzes Angular TypeScript files using the target workspace's TypeScript Compiler API
 * to extract HttpClient API calls.
 */
export function analyzeAngularSource(options: AnalyzeSourceOptions): SourceAnalysisResult {
  const startTime = Date.now();
  const limits: ResourceLimits = { ...DEFAULT_RESOURCE_LIMITS, ...options.limits };
  const { ts: tsApi, version, resolvedPath } = options.tsCompiler;
  const workspaceRoot = path.resolve(options.workspaceRoot);
  const realWorkspaceRoot = fs.existsSync(workspaceRoot) ? fs.realpathSync(workspaceRoot) : workspaceRoot;
  const tsconfigPath = options.tsconfigPath
    ? validateSafePath(path.resolve(workspaceRoot, options.tsconfigPath), workspaceRoot)
    : path.join(workspaceRoot, 'tsconfig.json');

  const sourceFilesToAnalyze = loadProjectFileList(tsApi, workspaceRoot, tsconfigPath, limits);
  const compilerOptions: ts.CompilerOptions = loadCompilerOptions(tsApi, tsconfigPath);
  const program = tsApi.createProgram(sourceFilesToAnalyze, compilerOptions);

  const envMap = options.environmentValues ?? extractEnvironmentMap(tsApi, program, realWorkspaceRoot);
  const syntaxErrors: SourceAnalysisResult['syntaxErrors'] = [];
  const apiCalls: ApiCall[] = [];
  const analyzedFiles: string[] = [];

  const includeRawExpressions = options.includeRawExpressions ?? false;
  const includeQueryStrings = options.includeQueryStrings ?? false;

  for (const sourceFile of program.getSourceFiles()) {
    if (Date.now() - startTime > limits.maxAnalysisDurationMs) {
      throw new SecurityError(
        'RESOURCE_LIMIT',
        `Analysis exceeded maximum duration of ${limits.maxAnalysisDurationMs}ms.`
      );
    }

    const normalizedFile = path.resolve(sourceFile.fileName);
    if (!isInsideWorkspace(normalizedFile, realWorkspaceRoot)) {
      continue;
    }
    if (hasIgnoredSegment(normalizedFile) || normalizedFile.endsWith('.spec.ts')) {
      continue;
    }

    analyzedFiles.push(path.relative(realWorkspaceRoot, normalizedFile).replaceAll('\\', '/'));

    const syntactic = program.getSyntacticDiagnostics(sourceFile);
    for (const diag of syntactic) {
      const pos = diag.start !== undefined ? sourceFile.getLineAndCharacterOfPosition(diag.start) : { line: 0, character: 0 };
      syntaxErrors.push({
        file: path.relative(realWorkspaceRoot, normalizedFile).replaceAll('\\', '/'),
        message: redactSecrets(tsApi.flattenDiagnosticMessageText(diag.messageText, '\n')),
        line: pos.line + 1,
        column: pos.character + 1,
      });
    }

    const calls = extractCallsFromSourceFile(
      tsApi,
      sourceFile,
      realWorkspaceRoot,
      envMap,
      includeRawExpressions,
      includeQueryStrings
    );
    apiCalls.push(...calls);
  }

  return {
    typescriptVersion: version,
    typescriptPath: resolvedPath,
    analyzedFiles,
    syntaxErrors,
    apiCalls,
  };
}

function hasIgnoredSegment(filePath: string): boolean {
  const parts = filePath.split(path.sep);
  return parts.some((p) => IGNORED_DIRS.has(p));
}

function isInsideWorkspace(filePath: string, realWorkspaceRoot: string): boolean {
  if (!fs.existsSync(filePath)) return false;
  const realFile = fs.realpathSync(filePath);
  const rel = path.relative(realWorkspaceRoot, realFile);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function loadCompilerOptions(tsApi: typeof ts, tsconfigPath: string): ts.CompilerOptions {
  if (!fs.existsSync(tsconfigPath)) {
    return { target: tsApi.ScriptTarget.ES2022, module: tsApi.ModuleKind.ES2022 };
  }
  const configFile = tsApi.readConfigFile(tsconfigPath, (p) => fs.readFileSync(p, 'utf8'));
  if (configFile.error) {
    return { target: tsApi.ScriptTarget.ES2022, module: tsApi.ModuleKind.ES2022 };
  }
  const parsed = tsApi.parseJsonConfigFileContent(configFile.config, tsApi.sys, path.dirname(tsconfigPath));
  return parsed.options;
}

function loadProjectFileList(
  tsApi: typeof ts,
  workspaceRoot: string,
  tsconfigPath: string,
  limits: ResourceLimits
): string[] {
  let files: string[];
  if (fs.existsSync(tsconfigPath)) {
    const configFile = tsApi.readConfigFile(tsconfigPath, (p) => fs.readFileSync(p, 'utf8'));
    if (!configFile.error) {
      const parsed = tsApi.parseJsonConfigFileContent(configFile.config, tsApi.sys, path.dirname(tsconfigPath));
      files = parsed.fileNames.filter((f) => !hasIgnoredSegment(f) && !f.endsWith('.spec.ts'));
    } else {
      files = collectTsFiles(path.join(workspaceRoot, 'src'));
    }
  } else {
    files = collectTsFiles(path.join(workspaceRoot, 'src'));
  }

  if (files.length > limits.maxSourceFiles) {
    throw new SecurityError(
      'RESOURCE_LIMIT',
      `Source file count (${files.length}) exceeds configured limit (${limits.maxSourceFiles}).`
    );
  }

  for (const file of files) {
    if (fs.existsSync(file)) {
      const size = fs.statSync(file).size;
      if (size > limits.maxSourceFileBytes) {
        throw new SecurityError(
          'RESOURCE_LIMIT',
          `Source file "${path.basename(file)}" (${size} bytes) exceeds limit (${limits.maxSourceFileBytes} bytes).`
        );
      }
    }
  }

  return files;
}

function collectTsFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')) {
      results.push(full);
    }
  }
  return results;
}

function extractEnvironmentMap(
  tsApi: typeof ts,
  program: ts.Program,
  workspaceRoot: string
): Record<string, string> {
  const envMap: Record<string, string> = {};
  for (const sf of program.getSourceFiles()) {
    const rel = path.relative(workspaceRoot, sf.fileName).replaceAll('\\', '/');
    if (!rel.includes('environment') || !rel.endsWith('.ts')) continue;
    tsApi.forEachChild(sf, function visit(node) {
      if (
        tsApi.isVariableDeclaration(node) &&
        tsApi.isIdentifier(node.name) &&
        node.name.text === 'environment' &&
        node.initializer &&
        tsApi.isObjectLiteralExpression(node.initializer)
      ) {
        for (const prop of node.initializer.properties) {
          if (
            tsApi.isPropertyAssignment(prop) &&
            tsApi.isIdentifier(prop.name) &&
            tsApi.isStringLiteralLike(prop.initializer) &&
            !isSensitiveKey(prop.name.text)
          ) {
            envMap[`environment.${prop.name.text}`] = prop.initializer.text;
          }
        }
      }
      tsApi.forEachChild(node, visit);
    });
  }
  return envMap;
}

function extractCallsFromSourceFile(
  tsApi: typeof ts,
  sourceFile: ts.SourceFile,
  workspaceRoot: string,
  envMap: Record<string, string>,
  includeRawExpressions: boolean,
  includeQueryStrings: boolean
): ApiCall[] {
  const results: ApiCall[] = [];
  const relFile = path.relative(workspaceRoot, sourceFile.fileName).replaceAll('\\', '/');

  function visitClass(classNode: ts.ClassDeclaration): void {
    const httpBindings = findHttpClientBindings(tsApi, classNode);
    if (httpBindings.size === 0) return;

    const walk = (node: ts.Node): void => {
      if (tsApi.isCallExpression(node) && tsApi.isPropertyAccessExpression(node.expression)) {
        const methodName = node.expression.name.text;
        const receiverName = getReceiverIdentifier(tsApi, node.expression.expression);
        if (receiverName && httpBindings.has(receiverName)) {
          const style = httpBindings.get(receiverName) ?? 'unknown';
          const call = parseHttpClientCall(
            tsApi,
            node,
            methodName,
            style,
            sourceFile,
            relFile,
            envMap,
            includeRawExpressions,
            includeQueryStrings
          );
          if (call) {
            results.push(call);
          }
        }
      }
      tsApi.forEachChild(node, walk);
    };

    tsApi.forEachChild(classNode, walk);
  }

  tsApi.forEachChild(sourceFile, (node) => {
    if (tsApi.isClassDeclaration(node)) {
      visitClass(node);
    }
  });

  return results;
}

function findHttpClientBindings(tsApi: typeof ts, classNode: ts.ClassDeclaration): Map<string, InjectionStyle> {
  const bindings = new Map<string, InjectionStyle>();

  for (const member of classNode.members) {
    // Constructor injection: constructor(private http: HttpClient)
    if (tsApi.isConstructorDeclaration(member)) {
      for (const param of member.parameters) {
        if (
          tsApi.isIdentifier(param.name) &&
          param.type &&
          tsApi.isTypeReferenceNode(param.type) &&
          tsApi.isIdentifier(param.type.typeName) &&
          param.type.typeName.text === 'HttpClient'
        ) {
          bindings.set(param.name.text, 'constructor');
        }
      }
    }

    // Field injection: private readonly http = inject(HttpClient) or inject<HttpClient>(...)
    if (
      tsApi.isPropertyDeclaration(member) &&
      tsApi.isIdentifier(member.name) &&
      member.initializer &&
      tsApi.isCallExpression(member.initializer) &&
      tsApi.isIdentifier(member.initializer.expression) &&
      member.initializer.expression.text === 'inject'
    ) {
      const hasHttpClientArg = member.initializer.arguments.some(
        (arg) => tsApi.isIdentifier(arg) && arg.text === 'HttpClient'
      );
      const hasHttpClientTypeArg = member.initializer.typeArguments?.some(
        (t) => tsApi.isTypeReferenceNode(t) && tsApi.isIdentifier(t.typeName) && t.typeName.text === 'HttpClient'
      );
      if (hasHttpClientArg || hasHttpClientTypeArg) {
        bindings.set(member.name.text, 'inject');
      }
    }
  }

  return bindings;
}

function getReceiverIdentifier(tsApi: typeof ts, expr: ts.Expression): string | null {
  if (tsApi.isPropertyAccessExpression(expr) && expr.expression.kind === tsApi.SyntaxKind.ThisKeyword) {
    return expr.name.text;
  }
  if (tsApi.isIdentifier(expr)) {
    return expr.text;
  }
  return null;
}

function parseHttpClientCall(
  tsApi: typeof ts,
  callExpr: ts.CallExpression,
  methodName: string,
  injectionStyle: InjectionStyle,
  sourceFile: ts.SourceFile,
  relFile: string,
  envMap: Record<string, string>,
  includeRawExpressions: boolean,
  includeQueryStrings: boolean
): ApiCall | null {
  let httpMethod: HttpMethod | 'UNKNOWN' | undefined;
  let urlExpr: ts.Expression | undefined;

  if (HTTP_CONVENIENCE_METHODS.has(methodName)) {
    httpMethod = HTTP_CONVENIENCE_METHODS.get(methodName)!;
    urlExpr = callExpr.arguments[0];
  } else if (methodName === 'request') {
    const methodArg = callExpr.arguments[0];
    urlExpr = callExpr.arguments[1];
    if (methodArg && tsApi.isStringLiteralLike(methodArg)) {
      const upper = methodArg.text.toUpperCase() as HttpMethod;
      httpMethod = VALID_HTTP_METHODS.has(upper) ? upper : 'UNKNOWN';
    } else {
      httpMethod = 'UNKNOWN';
    }
  } else {
    return null;
  }

  const pos = sourceFile.getLineAndCharacterOfPosition(callExpr.getStart(sourceFile));
  if (!urlExpr) {
    return {
      httpMethod,
      rawUrlExpression: '',
      normalizedPath: null,
      queryString: null,
      environmentBaseVar: null,
      sourceFile: relFile,
      line: pos.line + 1,
      column: pos.character + 1,
      injectionStyle,
      resolutionStatus: 'unresolved',
      notes: ['Missing URL argument in HttpClient call.'],
    };
  }

  const rawUrlExpression = includeRawExpressions ? redactSecrets(urlExpr.getText(sourceFile)) : null;
  const evaluated = evaluateUrlExpression(tsApi, urlExpr, sourceFile, envMap);

  return {
    httpMethod,
    rawUrlExpression,
    normalizedPath: evaluated.normalizedPath,
    queryString: includeQueryStrings && evaluated.queryString ? redactSecrets(evaluated.queryString) : null,
    environmentBaseVar: evaluated.environmentBaseVar,
    sourceFile: relFile,
    line: pos.line + 1,
    column: pos.character + 1,
    injectionStyle,
    resolutionStatus: evaluated.status,
    notes: evaluated.notes.map(redactSecrets),
  };
}

interface EvaluatedUrl {
  normalizedPath: string | null;
  queryString: string | null;
  environmentBaseVar: string | null;
  status: ApiCall['resolutionStatus'];
  notes: string[];
}

function splitQueryString(rawPath: string): { pathPart: string; queryString: string | null } {
  const qIndex = rawPath.indexOf('?');
  if (qIndex === -1) {
    return { pathPart: rawPath, queryString: null };
  }
  return {
    pathPart: rawPath.slice(0, qIndex),
    queryString: rawPath.slice(qIndex + 1),
  };
}

function evaluateUrlExpression(
  tsApi: typeof ts,
  expr: ts.Expression,
  sourceFile: ts.SourceFile,
  envMap: Record<string, string>
): EvaluatedUrl {
  // Example A: Static string literal
  if (tsApi.isStringLiteralLike(expr)) {
    const { pathPart, queryString } = splitQueryString(expr.text);
    return {
      normalizedPath: pathPart,
      queryString,
      environmentBaseVar: null,
      status: 'resolved',
      notes: ['Static string literal URL.'],
    };
  }

  // Example B & C: Template literal
  if (tsApi.isTemplateExpression(expr)) {
    const notes: string[] = [];
    let built = expr.head.text;
    let hasParam = false;
    let envVar: string | null = null;
    let unresolvedBase = false;

    for (const span of expr.templateSpans) {
      const spanText = span.expression.getText(sourceFile);
      if (spanText.startsWith('environment.') && built === '') {
        envVar = spanText;
        const resolvedEnv = envMap[spanText];
        if (resolvedEnv !== undefined) {
          built += resolvedEnv;
          notes.push(`Resolved ${spanText} from workspace environment configuration.`);
        } else {
          unresolvedBase = true;
          notes.push(`Environment base "${spanText}" could not be statically resolved; preserving suffix.`);
        }
      } else if (tsApi.isIdentifier(span.expression) || tsApi.isPropertyAccessExpression(span.expression)) {
        const paramName = tsApi.isIdentifier(span.expression)
          ? span.expression.text
          : span.expression.name.text;
        built += `{${paramName}}`;
        hasParam = true;
      } else {
        return {
          normalizedPath: null,
          queryString: null,
          environmentBaseVar: envVar,
          status: 'unresolved',
          notes: [`Dynamic template expression "${spanText}" cannot be statically identified.`],
        };
      }
      built += span.literal.text;
    }

    const { pathPart, queryString } = splitQueryString(built);
    const status: ApiCall['resolutionStatus'] = unresolvedBase
      ? 'environment-suffix'
      : hasParam
        ? 'parameterized'
        : 'resolved';

    return {
      normalizedPath: pathPart,
      queryString,
      environmentBaseVar: envVar,
      status,
      notes,
    };
  }

  // Example D: Dynamic call / unsupported expression
  return {
    normalizedPath: null,
    queryString: null,
    environmentBaseVar: null,
    status: 'unresolved',
    notes: ['Dynamic URL expression cannot be statically resolved.'],
  };
}

import * as fs from 'node:fs';
import * as path from 'node:path';
import { Command, CommanderError } from 'commander';
import {
  checkNestingDepth,
  DEFAULT_RESOURCE_LIMITS,
  redactSecrets,
  SecurityError,
  validateSafePath,
} from '../core/security.js';
import { resolveWorkspaceTypeScript, TypeScriptResolutionError } from '../core/ts-resolver.js';
import type { ContractAnalysisReport } from '../core/types.js';
import { matchContracts } from '../matcher/contract-matcher.js';
import { analyzeOpenApiSpec } from '../openapi-analyzer/scalar-adapter.js';
import {
  buildSerializedReport,
  evaluateQualityGates,
  formatTerminalSummary,
  type GateEvaluationResult,
  renderHtmlReport,
  type SerializedReportPayload,
  serializeJsonReport,
  type UnresolvedPolicy,
  writeReportFile,
} from '../reporting/reporters.js';
import { analyzeAngularSource } from '../source-analyzer/http-client-analyzer.js';

export const CLI_VERSION = '0.1.0';

export interface CliIo {
  stdout: (msg: string) => void;
  stderr: (msg: string) => void;
}

const defaultIo: CliIo = {
  stdout: (msg) => process.stdout.write(`${msg}\n`),
  stderr: (msg) => process.stderr.write(`${msg}\n`),
};

function parseNonNegativeInt(value: string, flagName: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 0 || String(parsed) !== value.trim()) {
    throw new Error(`Invalid value "${value}" for ${flagName}: expected a non-negative integer.`);
  }
  return parsed;
}

function parseUnresolvedPolicy(value: string): UnresolvedPolicy {
  if (value === 'ignore' || value === 'warn' || value === 'fail') {
    return value;
  }
  throw new Error(`Invalid --unresolved-policy "${value}". Expected: ignore, warn, or fail.`);
}

export async function runCli(argv: string[], io: CliIo = defaultIo): Promise<number> {
  let exitCode = 0;

  const program = new Command();
  program
    .name('angular-api-contract-analyzer')
    .description('Static AST analyzer comparing Angular HttpClient calls against OpenAPI 3.0-3.2 specs.')
    .version(CLI_VERSION)
    .exitOverride()
    .configureOutput({
      writeOut: (str) => io.stdout(str.trimEnd()),
      writeErr: (str) => io.stderr(str.trimEnd()),
    });

  program
    .command('analyze')
    .description('Analyze an Angular project against an OpenAPI specification')
    .requiredOption('-p, --project <dir>', 'Angular workspace root directory')
    .requiredOption('-s, --spec <file>', 'OpenAPI JSON or YAML specification file')
    .option('-o, --out-dir <dir>', 'Output directory for JSON/HTML reports', '.')
    .option('-f, --format <type>', 'Output format: console, json, html, or all', 'console')
    .option('--overwrite', 'Allow overwriting existing report files', false)
    .option('--no-ignore-trailing-slash', 'Treat trailing slash differences as mismatches')
    .option('--max-undocumented <n>', 'Fail if undocumented endpoints exceed <n>')
    .option('--max-method-mismatches <n>', 'Fail if method mismatches exceed <n>')
    .option('--unresolved-policy <policy>', 'Policy for dynamic calls: ignore, warn, or fail', 'warn')
    .option('--strict', 'Fail on any undocumented endpoint or method mismatch', false)
    .option('--allowed-root <dir>', 'Allowed filesystem root for output files (defaults to cwd)')
    .action(async (opts: Record<string, unknown>) => {
      const format = String(opts.format);
      if (!['console', 'json', 'html', 'all'].includes(format)) {
        io.stderr(`Error: Unsupported --format "${format}". Expected console, json, html, or all.`);
        exitCode = 2;
        return;
      }

      const projectRoot = path.resolve(String(opts.project));
      const specPath = path.resolve(String(opts.spec));
      const outDir = path.resolve(String(opts.outDir));
      const allowedOutRoot = opts.allowedRoot ? path.resolve(String(opts.allowedRoot)) : process.cwd();
      const overwrite = Boolean(opts.overwrite);
      const ignoreTrailingSlash = Boolean(opts.ignoreTrailingSlash);

      const gateOpts = {
        strict: Boolean(opts.strict),
        unresolvedPolicy: parseUnresolvedPolicy(String(opts.unresolvedPolicy)),
        ...(opts.maxUndocumented !== undefined
          ? { maxUndocumented: parseNonNegativeInt(String(opts.maxUndocumented), '--max-undocumented') }
          : {}),
        ...(opts.maxMethodMismatches !== undefined
          ? { maxMethodMismatches: parseNonNegativeInt(String(opts.maxMethodMismatches), '--max-method-mismatches') }
          : {}),
      };

      const tsCompiler = resolveWorkspaceTypeScript(projectRoot);
      const source = analyzeAngularSource({ workspaceRoot: projectRoot, tsCompiler });
      const openapi = await analyzeOpenApiSpec({
        specPath,
        allowedRoot: path.dirname(specPath),
      });

      if (!openapi.valid) {
        io.stderr(`OpenAPI specification is invalid:\n${openapi.errors.map((e) => `  - ${e}`).join('\n')}`);
        exitCode = 2;
        return;
      }

      const report = matchContracts(source, openapi, { ignoreTrailingSlash });
      const gates = evaluateQualityGates(report, gateOpts);

      if (format === 'console' || format === 'all') {
        io.stdout(formatTerminalSummary(report, gates));
      }
      if (format === 'json') {
        if (opts.outDir !== '.' || opts.format === 'all') {
          const written = writeReportFile(
            path.join(outDir, 'contract-report.json'),
            serializeJsonReport(report, gates),
            allowedOutRoot,
            overwrite
          );
          io.stdout(`JSON report written to ${written}`);
        } else {
          io.stdout(serializeJsonReport(report, gates).trimEnd());
        }
      } else if (format === 'all') {
        const jsonPath = writeReportFile(
          path.join(outDir, 'contract-report.json'),
          serializeJsonReport(report, gates),
          allowedOutRoot,
          overwrite
        );
        const htmlPath = writeReportFile(
          path.join(outDir, 'contract-report.html'),
          renderHtmlReport(report, gates),
          allowedOutRoot,
          overwrite
        );
        io.stdout(`Reports written:\n  - ${jsonPath}\n  - ${htmlPath}`);
      } else if (format === 'html') {
        const htmlPath = writeReportFile(
          path.join(outDir, 'contract-report.html'),
          renderHtmlReport(report, gates),
          allowedOutRoot,
          overwrite
        );
        io.stdout(`HTML report written to ${htmlPath}`);
      }

      exitCode = gates.passed ? 0 : 1;
    });

  program
    .command('validate')
    .description('Validate an OpenAPI 3.0 / 3.1 / 3.2 JSON or YAML specification')
    .requiredOption('-s, --spec <file>', 'OpenAPI JSON or YAML specification file')
    .option('-f, --format <type>', 'Output format: console or json', 'console')
    .option('--allowed-root <dir>', 'Allowed filesystem root for spec path')
    .action(async (opts: Record<string, unknown>) => {
      const format = String(opts.format);
      if (!['console', 'json'].includes(format)) {
        io.stderr(`Error: Unsupported --format "${format}". Expected console or json.`);
        exitCode = 2;
        return;
      }

      const specPath = path.resolve(String(opts.spec));
      const allowedRoot = opts.allowedRoot ? path.resolve(String(opts.allowedRoot)) : path.dirname(specPath);
      const res = await analyzeOpenApiSpec({ specPath, allowedRoot });

      if (format === 'json') {
        io.stdout(JSON.stringify(res, null, 2));
      } else if (res.valid) {
        io.stdout(
          `Valid OpenAPI ${res.specVersion ?? 'unknown'} specification (${res.operations.length} operations extracted).`
        );
      } else {
        io.stderr(`Invalid OpenAPI specification:\n${res.errors.map((e) => `  - ${e}`).join('\n')}`);
      }

      exitCode = res.valid ? 0 : 2;
    });

  program
    .command('report')
    .description('Generate console, JSON, or HTML reports from an existing JSON report artifact')
    .requiredOption('-i, --input <file>', 'Existing JSON analysis report file')
    .option('-o, --out-dir <dir>', 'Output directory', '.')
    .option('-f, --format <type>', 'Output format: console, json, html, or all', 'html')
    .option('--overwrite', 'Allow overwriting existing report files', false)
    .option('--allowed-root <dir>', 'Allowed filesystem root (defaults to cwd)')
    .action(async (opts: Record<string, unknown>) => {
      const format = String(opts.format);
      if (!['console', 'json', 'html', 'all'].includes(format)) {
        io.stderr(`Error: Unsupported --format "${format}". Expected console, json, html, or all.`);
        exitCode = 2;
        return;
      }

      const allowedRoot = opts.allowedRoot ? path.resolve(String(opts.allowedRoot)) : process.cwd();
      const inputPath = validateSafePath(String(opts.input), allowedRoot);
      if (!fs.existsSync(inputPath)) {
        io.stderr(`Input report file not found: ${inputPath}`);
        exitCode = 2;
        return;
      }

      const stat = fs.statSync(inputPath);
      if (stat.size > DEFAULT_RESOURCE_LIMITS.maxSpecBytes) {
        io.stderr(
          `Input report size (${stat.size} bytes) exceeds limit (${DEFAULT_RESOURCE_LIMITS.maxSpecBytes} bytes).`
        );
        exitCode = 2;
        return;
      }

      const parsed = JSON.parse(fs.readFileSync(inputPath, 'utf8')) as unknown;
      checkNestingDepth(parsed, DEFAULT_RESOURCE_LIMITS.maxNestingDepth);
      if (!isValidSerializedReport(parsed)) {
        io.stderr('Invalid JSON report artifact structure or unexpected field types.');
        exitCode = 2;
        return;
      }

      const hydrated = hydrateReportFromSerialized(parsed);
      const gates: GateEvaluationResult = parsed.gates ?? { passed: true, violations: [], warnings: [] };
      const outDir = path.resolve(String(opts.outDir));
      const overwrite = Boolean(opts.overwrite);

      if (format === 'console' || format === 'all') {
        io.stdout(formatTerminalSummary(hydrated, gates));
      }
      if (format === 'json' || format === 'all') {
        const jsonPath = writeReportFile(
          path.join(outDir, 'contract-report.json'),
          `${JSON.stringify(buildSerializedReport(hydrated, gates), null, 2)}\n`,
          allowedRoot,
          overwrite
        );
        io.stdout(`JSON report written to ${jsonPath}`);
      }
      if (format === 'html' || format === 'all') {
        const htmlPath = writeReportFile(
          path.join(outDir, 'contract-report.html'),
          renderHtmlReport(hydrated, gates),
          allowedRoot,
          overwrite
        );
        io.stdout(`HTML report written to ${htmlPath}`);
      }

      exitCode = 0;
    });

  try {
    await program.parseAsync(argv);
  } catch (err) {
    if (err instanceof CommanderError) {
      // --help and --version exit cleanly with code 0
      if (err.exitCode === 0) {
        return 0;
      }
      return 2;
    }
    if (err instanceof SecurityError || err instanceof TypeScriptResolutionError) {
      io.stderr(`Error: ${redactSecrets(err.message)}`);
      return 2;
    }
    const msg = err instanceof Error ? err.message : String(err);
    io.stderr(`Error: ${redactSecrets(msg)}`);
    return 2;
  }

  return exitCode;
}

function isValidSerializedReport(value: unknown): value is SerializedReportPayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  if (!obj.summary || typeof obj.summary !== 'object' || Array.isArray(obj.summary)) return false;
  const s = obj.summary as Record<string, unknown>;
  if (
    typeof s.totalCalls !== 'number' ||
    typeof s.resolvableCalls !== 'number' ||
    typeof s.mappingCoveragePercent !== 'number'
  ) {
    return false;
  }
  if (!obj.openapi || typeof obj.openapi !== 'object' || !obj.source || typeof obj.source !== 'object') {
    return false;
  }
  if (typeof obj.disclaimer !== 'string' || !Array.isArray(obj.results)) return false;
  for (const item of obj.results) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
    const r = item as Record<string, unknown>;
    if (
      typeof r.classification !== 'string' ||
      typeof r.httpMethod !== 'string' ||
      typeof r.sourceFile !== 'string' ||
      typeof r.line !== 'number' ||
      typeof r.explanation !== 'string'
    ) {
      return false;
    }
  }
  return true;
}

function hydrateReportFromSerialized(payload: SerializedReportPayload): ContractAnalysisReport {
  return {
    summary: payload.summary,
    disclaimer: payload.disclaimer,
    openapi: {
      valid: payload.openapi.valid,
      specVersion: payload.openapi.specVersion,
      servers: payload.openapi.servers,
      operations: [],
      duplicateOperations: payload.openapi.duplicateOperations ?? [],
      errors: [],
    },
    source: {
      typescriptVersion: payload.source.typescriptVersion,
      typescriptPath: '',
      analyzedFiles: Array.from({ length: payload.source.analyzedFileCount }, (_, i) => `file-${i + 1}`),
      syntaxErrors: [],
      apiCalls: [],
    },
    results: payload.results.map((r) => ({
      apiCall: {
        httpMethod: r.httpMethod,
        rawUrlExpression: null,
        normalizedPath: r.normalizedPath,
        queryString: null,
        environmentBaseVar: null,
        sourceFile: r.sourceFile,
        line: r.line,
        column: r.column,
        injectionStyle: r.injectionStyle,
        resolutionStatus: r.resolutionStatus,
        notes: [],
      },
      classification: r.classification,
      matchedOperation: r.matchedOpenApiPath
        ? {
            method: r.httpMethod === 'UNKNOWN' ? 'GET' : r.httpMethod,
            path: r.matchedOpenApiPath,
            normalizedTemplate: r.matchedOpenApiPath,
            ...(r.matchedOperationId ? { operationId: r.matchedOperationId } : {}),
            pathParams: [],
            queryParams: [],
            querystringParams: [],
          }
        : null,
      availableMethods: r.availableMethods,
      explanation: r.explanation,
    })),
  };
}

import * as fs from 'node:fs';
import * as path from 'node:path';
import { assertSafeOutputPath, redactSecrets } from '../core/security.js';
import type { ContractAnalysisReport, MatchResult } from '../core/types.js';

export type UnresolvedPolicy = 'ignore' | 'warn' | 'fail';

export interface QualityGateOptions {
  maxUndocumented?: number;
  maxMethodMismatches?: number;
  unresolvedPolicy?: UnresolvedPolicy;
  strict?: boolean;
}

export interface GateEvaluationResult {
  passed: boolean;
  violations: string[];
  warnings: string[];
}

export interface SerializedReportPayload {
  schemaVersion: '1.0.0';
  summary: ContractAnalysisReport['summary'];
  gates: GateEvaluationResult;
  openapi: {
    valid: boolean;
    specVersion: string | null;
    servers: string[];
    operationCount: number;
    duplicateOperations: ContractAnalysisReport['openapi']['duplicateOperations'];
  };
  source: {
    typescriptVersion: string;
    analyzedFileCount: number;
    syntaxErrorCount: number;
  };
  results: Array<{
    classification: MatchResult['classification'];
    httpMethod: MatchResult['apiCall']['httpMethod'];
    normalizedPath: string | null;
    sourceFile: string;
    line: number;
    column: number;
    injectionStyle: MatchResult['apiCall']['injectionStyle'];
    resolutionStatus: MatchResult['apiCall']['resolutionStatus'];
    matchedOperationId?: string;
    matchedOpenApiPath?: string;
    availableMethods: MatchResult['availableMethods'];
    explanation: string;
  }>;
  disclaimer: string;
}

export function evaluateQualityGates(
  report: ContractAnalysisReport,
  options: QualityGateOptions = {}
): GateEvaluationResult {
  const violations: string[] = [];
  const warnings: string[] = [];

  const maxUndocumented =
    options.maxUndocumented ?? (options.strict ? 0 : undefined);
  const maxMethodMismatches =
    options.maxMethodMismatches ?? (options.strict ? 0 : undefined);
  const unresolvedPolicy: UnresolvedPolicy = options.unresolvedPolicy ?? 'warn';

  if (maxUndocumented !== undefined && report.summary.undocumented > maxUndocumented) {
    violations.push(
      `Undocumented endpoints (${report.summary.undocumented}) exceed threshold (${maxUndocumented}).`
    );
  }

  if (maxMethodMismatches !== undefined && report.summary.methodMismatches > maxMethodMismatches) {
    violations.push(
      `HTTP method mismatches (${report.summary.methodMismatches}) exceed threshold (${maxMethodMismatches}).`
    );
  }

  if (report.summary.unresolved > 0) {
    const msg = `${report.summary.unresolved} dynamic endpoint call(s) could not be statically resolved.`;
    if (unresolvedPolicy === 'fail') {
      violations.push(msg);
    } else if (unresolvedPolicy === 'warn') {
      warnings.push(msg);
    }
  }

  return {
    passed: violations.length === 0,
    violations,
    warnings,
  };
}

export function buildSerializedReport(
  report: ContractAnalysisReport,
  gates: GateEvaluationResult
): SerializedReportPayload {
  return {
    schemaVersion: '1.0.0',
    summary: report.summary,
    gates,
    openapi: {
      valid: report.openapi.valid,
      specVersion: report.openapi.specVersion,
      servers: report.openapi.servers,
      operationCount: report.openapi.operations.length,
      duplicateOperations: report.openapi.duplicateOperations,
    },
    source: {
      typescriptVersion: report.source.typescriptVersion,
      analyzedFileCount: report.source.analyzedFiles.length,
      syntaxErrorCount: report.source.syntaxErrors.length,
    },
    results: report.results.map((r) => ({
      classification: r.classification,
      httpMethod: r.apiCall.httpMethod,
      normalizedPath: r.apiCall.normalizedPath ? redactSecrets(r.apiCall.normalizedPath) : null,
      sourceFile: r.apiCall.sourceFile,
      line: r.apiCall.line,
      column: r.apiCall.column,
      injectionStyle: r.apiCall.injectionStyle,
      resolutionStatus: r.apiCall.resolutionStatus,
      ...(r.matchedOperation?.operationId ? { matchedOperationId: r.matchedOperation.operationId } : {}),
      ...(r.matchedOperation?.path ? { matchedOpenApiPath: r.matchedOperation.path } : {}),
      availableMethods: r.availableMethods,
      explanation: redactSecrets(r.explanation),
    })),
    disclaimer: report.disclaimer,
  };
}

export function serializeJsonReport(
  report: ContractAnalysisReport,
  gates: GateEvaluationResult
): string {
  return `${JSON.stringify(buildSerializedReport(report, gates), null, 2)}\n`;
}

export function formatTerminalSummary(
  report: ContractAnalysisReport,
  gates: GateEvaluationResult
): string {
  const s = report.summary;
  const lines: string[] = [
    'Angular API Contract Analyzer — Summary',
    '=======================================',
    `TypeScript Compiler : ${report.source.typescriptVersion}`,
    `Analyzed Files      : ${report.source.analyzedFiles.length}`,
    `OpenAPI Version     : ${report.openapi.specVersion ?? 'unknown'} (${report.openapi.operations.length} operations)`,
    `Total API Calls     : ${s.totalCalls}`,
    `  Resolvable Calls  : ${s.resolvableCalls}`,
    `  Matched (Exact)   : ${s.matchedExact}`,
    `  Matched (Param)   : ${s.matchedParameterized}`,
    `  Method Mismatches : ${s.methodMismatches}`,
    `  Undocumented      : ${s.undocumented}`,
    `  Unresolved        : ${s.unresolved}`,
    `Mapping Coverage    : ${s.mappingCoveragePercent}% (of resolvable calls)`,
    '',
  ];

  if (report.results.length > 0) {
    lines.push('Findings:');
    for (const r of report.results) {
      const target = r.apiCall.normalizedPath ? redactSecrets(r.apiCall.normalizedPath) : '<dynamic>';
      lines.push(
        `  [${r.classification}] ${r.apiCall.httpMethod} ${target} (${r.apiCall.sourceFile}:${r.apiCall.line}) — ${redactSecrets(r.explanation)}`
      );
    }
    lines.push('');
  }

  if (gates.warnings.length > 0) {
    lines.push('Warnings:');
    for (const w of gates.warnings) lines.push(`  - ${redactSecrets(w)}`);
    lines.push('');
  }

  if (gates.violations.length > 0) {
    lines.push('Quality Gate Violations:');
    for (const v of gates.violations) lines.push(`  - ${redactSecrets(v)}`);
    lines.push('');
  }

  lines.push(`Note: ${report.disclaimer}`);
  return lines.join('\n');
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function renderHtmlReport(
  report: ContractAnalysisReport,
  gates: GateEvaluationResult
): string {
  const payload = buildSerializedReport(report, gates);
  const s = payload.summary;

  const rows = payload.results
    .map(
      (r) => `<tr>
  <td><span class="badge badge-${escapeHtml(r.classification)}">${escapeHtml(r.classification)}</span></td>
  <td><code>${escapeHtml(r.httpMethod)}</code></td>
  <td><code>${escapeHtml(r.normalizedPath ?? '<dynamic>')}</code></td>
  <td>${escapeHtml(r.sourceFile)}:${r.line}</td>
  <td>${escapeHtml(r.matchedOpenApiPath ?? '-')}</td>
  <td>${escapeHtml(r.explanation)}</td>
</tr>`
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Angular API Contract Analyzer Report</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 2rem; color: #1f2937; background: #f9fafb; }
    h1 { margin-bottom: 0.25rem; }
    .meta { color: #4b5563; font-size: 0.9rem; margin-bottom: 1.5rem; }
    .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 0.75rem; margin-bottom: 1.5rem; }
    .card { background: #fff; border: 1px solid #e5e7eb; border-radius: 8px; padding: 0.9rem; }
    .card .label { font-size: 0.8rem; color: #6b7280; }
    .card .value { font-size: 1.4rem; font-weight: 700; margin-top: 0.25rem; }
    table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid #e5e7eb; }
    th, td { text-align: left; padding: 0.6rem 0.75rem; border-bottom: 1px solid #e5e7eb; font-size: 0.88rem; vertical-align: top; }
    th { background: #f3f4f6; }
    .badge { padding: 0.15rem 0.45rem; border-radius: 4px; font-size: 0.78rem; font-weight: 600; }
    .badge-matched-exact, .badge-matched-parameterized { background: #dcfce7; color: #166534; }
    .badge-method-mismatch { background: #fef3c7; color: #92400e; }
    .badge-undocumented { background: #fee2e2; color: #991b1b; }
    .badge-unresolved { background: #e0e7ff; color: #3730a3; }
    .disclaimer { margin-top: 1.5rem; font-size: 0.85rem; color: #4b5563; }
  </style>
</head>
<body>
  <h1>Angular API Contract Analyzer Report</h1>
  <div class="meta">TypeScript ${escapeHtml(payload.source.typescriptVersion)} | OpenAPI ${escapeHtml(payload.openapi.specVersion ?? 'unknown')} | Gate: ${gates.passed ? 'PASSED' : 'FAILED'}</div>
  <div class="cards">
    <div class="card"><div class="label">Total Calls</div><div class="value">${s.totalCalls}</div></div>
    <div class="card"><div class="label">Matched Exact</div><div class="value">${s.matchedExact}</div></div>
    <div class="card"><div class="label">Matched Param</div><div class="value">${s.matchedParameterized}</div></div>
    <div class="card"><div class="label">Method Mismatch</div><div class="value">${s.methodMismatches}</div></div>
    <div class="card"><div class="label">Undocumented</div><div class="value">${s.undocumented}</div></div>
    <div class="card"><div class="label">Unresolved</div><div class="value">${s.unresolved}</div></div>
    <div class="card"><div class="label">Coverage</div><div class="value">${s.mappingCoveragePercent}%</div></div>
  </div>
  <table>
    <thead>
      <tr><th>Status</th><th>Method</th><th>Endpoint</th><th>Source</th><th>OpenAPI Path</th><th>Explanation</th></tr>
    </thead>
    <tbody>
${rows}
    </tbody>
  </table>
  <p class="disclaimer">${escapeHtml(payload.disclaimer)}</p>
</body>
</html>
`;
}

export function writeReportFile(
  outPath: string,
  content: string,
  allowedRoot: string,
  overwrite: boolean
): string {
  const safePath = assertSafeOutputPath(outPath, allowedRoot, { overwrite });
  fs.mkdirSync(path.dirname(safePath), { recursive: true });
  fs.writeFileSync(safePath, content, 'utf8');
  return safePath;
}

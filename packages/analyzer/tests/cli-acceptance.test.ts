import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runCli } from '../src/cli/program.js';
import type { ContractAnalysisReport } from '../src/core/types.js';
import { evaluateQualityGates, renderHtmlReport } from '../src/reporting/reporters.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');
const realisticProject = path.join(repoRoot, 'fixtures', 'angular-projects', 'realistic-app');
const realisticSpec = path.join(repoRoot, 'fixtures', 'openapi', 'realistic-api.yaml');

function makeBufferIo() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    io: {
      stdout: (m: string) => out.push(m),
      stderr: (m: string) => err.push(m),
    },
  };
}

function makeSampleReport(overrides: Partial<ContractAnalysisReport['summary']> = {}): ContractAnalysisReport {
  return {
    summary: {
      totalCalls: 4,
      resolvableCalls: 3,
      matchedExact: 1,
      matchedParameterized: 0,
      methodMismatches: 1,
      undocumented: 1,
      unresolved: 1,
      mappingCoveragePercent: 33.33,
      ...overrides,
    },
    disclaimer: 'Static only.',
    openapi: {
      valid: true,
      specVersion: '3.1.0',
      servers: [],
      operations: [],
      duplicateOperations: [],
      errors: [],
    },
    source: {
      typescriptVersion: '5.9.3',
      typescriptPath: 'mock',
      analyzedFiles: ['a.ts'],
      syntaxErrors: [],
      apiCalls: [],
    },
    results: [],
  };
}

describe('CLI Acceptance: HTML Report Security', () => {
  it('escapes script tags, event handlers, HTML attributes, and malicious filenames', () => {
    const xssReport = makeSampleReport();
    xssReport.results = [
      {
        classification: 'undocumented',
        apiCall: {
          httpMethod: 'GET',
          rawUrlExpression: null,
          normalizedPath: '/api/<script>alert(1)</script>',
          queryString: null,
          environmentBaseVar: null,
          sourceFile: 'src/" onclick="alert(1).ts',
          line: 1,
          column: 1,
          injectionStyle: 'inject',
          resolutionStatus: 'resolved',
          notes: [],
        },
        matchedOperation: {
          method: 'GET',
          path: '/api/<img src=x onerror=alert(1)>',
          normalizedTemplate: '/api/xss',
          operationId: '<script>evilOp()</script>',
          pathParams: [],
          queryParams: [],
          querystringParams: [],
        },
        availableMethods: [],
        explanation: 'Untrusted <b>error</b> & "quoted" \'single\' <script>alert(2)</script>',
      },
    ];

    const html = renderHtmlReport(xssReport, { passed: true, violations: [], warnings: [] });
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x onerror=');
    expect(html).not.toContain('" onclick="alert(1)');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('&quot; onclick=&quot;alert(1)');
    expect(html).toContain('&lt;b&gt;error&lt;/b&gt;');
  });
});

describe('CLI Acceptance: Quality Gates & Exit Codes', () => {
  it('evaluates maxUndocumented, maxMethodMismatches, unresolvedPolicy, and combined violations', () => {
    const report = makeSampleReport({ undocumented: 1, methodMismatches: 1, unresolved: 1 });

    // Warning-only does not fail
    const warnOnly = evaluateQualityGates(report, { unresolvedPolicy: 'warn' });
    expect(warnOnly.passed).toBe(true);
    expect(warnOnly.warnings).toHaveLength(1);
    expect(warnOnly.violations).toHaveLength(0);

    // Ignore emits neither warning nor violation
    const ignored = evaluateQualityGates(report, { unresolvedPolicy: 'ignore' });
    expect(ignored.passed).toBe(true);
    expect(ignored.warnings).toHaveLength(0);

    // Combined violations
    const strictCombined = evaluateQualityGates(report, {
      maxUndocumented: 0,
      maxMethodMismatches: 0,
      unresolvedPolicy: 'fail',
    });
    expect(strictCombined.passed).toBe(false);
    expect(strictCombined.violations).toHaveLength(3);
  });

  it('returns exit 0 when thresholds allow existing drift, and exit 1 when exceeded', async () => {
    const passIo = makeBufferIo();
    const passCode = await runCli(
      [
        'node',
        'aaca',
        'analyze',
        '-p',
        realisticProject,
        '-s',
        realisticSpec,
        '--max-undocumented',
        '1',
        '--max-method-mismatches',
        '1',
        '--unresolved-policy',
        'warn',
      ],
      passIo.io
    );
    expect(passCode).toBe(0);

    const failIo = makeBufferIo();
    const failCode = await runCli(
      [
        'node',
        'aaca',
        'analyze',
        '-p',
        realisticProject,
        '-s',
        realisticSpec,
        '--max-undocumented',
        '0',
        '--max-method-mismatches',
        '0',
        '--unresolved-policy',
        'fail',
      ],
      failIo.io
    );
    expect(failCode).toBe(1);
    expect(failIo.out.join('\n')).toContain('Quality Gate Violations');
  });
});

describe('CLI Acceptance: Report Input Validation', () => {
  it('rejects malformed JSON, missing fields, unexpected types, and escapes malicious JSON strings', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aaca-rep-val-'));
    try {
      // 1. Malformed JSON
      const badJson = path.join(tmpDir, 'bad.json');
      fs.writeFileSync(badJson, '{bad json');
      const r1 = makeBufferIo();
      expect(
        await runCli(['node', 'aaca', 'report', '-i', badJson, '--allowed-root', tmpDir], r1.io)
      ).toBe(2);

      // 2. Missing fields
      const missingFields = path.join(tmpDir, 'missing.json');
      fs.writeFileSync(missingFields, JSON.stringify({ hello: 'world' }));
      const r2 = makeBufferIo();
      expect(
        await runCli(['node', 'aaca', 'report', '-i', missingFields, '--allowed-root', tmpDir], r2.io)
      ).toBe(2);

      // 3. Unexpected property types
      const badTypes = path.join(tmpDir, 'bad-types.json');
      fs.writeFileSync(
        badTypes,
        JSON.stringify({
          summary: { totalCalls: 'eight', resolvableCalls: 7, mappingCoveragePercent: 50 },
          openapi: {},
          source: {},
          disclaimer: 'ok',
          results: [],
        })
      );
      const r3 = makeBufferIo();
      expect(
        await runCli(['node', 'aaca', 'report', '-i', badTypes, '--allowed-root', tmpDir], r3.io)
      ).toBe(2);

      // 4. Malicious JSON string values escaped in HTML output
      const xssJson = path.join(tmpDir, 'xss.json');
      fs.writeFileSync(
        xssJson,
        JSON.stringify({
          schemaVersion: '1.0.0',
          summary: {
            totalCalls: 1,
            resolvableCalls: 1,
            matchedExact: 0,
            matchedParameterized: 0,
            methodMismatches: 0,
            undocumented: 1,
            unresolved: 0,
            mappingCoveragePercent: 0,
          },
          gates: { passed: true, violations: [], warnings: [] },
          openapi: { valid: true, specVersion: '3.1.0', servers: [], operationCount: 0, duplicateOperations: [] },
          source: { typescriptVersion: '5.9.3', analyzedFileCount: 1, syntaxErrorCount: 0 },
          results: [
            {
              classification: 'undocumented',
              httpMethod: 'GET',
              normalizedPath: '/api/<script>alert(9)</script>',
              sourceFile: 'evil.ts',
              line: 1,
              column: 1,
              injectionStyle: 'inject',
              resolutionStatus: 'resolved',
              availableMethods: [],
              explanation: '<img src=x onerror=alert(9)>',
            },
          ],
          disclaimer: 'Static only.',
        })
      );
      const r4 = makeBufferIo();
      const code4 = await runCli(
        ['node', 'aaca', 'report', '-i', xssJson, '-f', 'html', '-o', tmpDir, '--allowed-root', tmpDir],
        r4.io
      );
      expect(code4).toBe(0);
      const html = fs.readFileSync(path.join(tmpDir, 'contract-report.html'), 'utf8');
      expect(html).not.toContain('<script>alert(9)</script>');
      expect(html).not.toContain('<img src=x onerror=alert(9)>');
      expect(html).toContain('&lt;script&gt;alert(9)&lt;/script&gt;');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { resolveWorkspaceTypeScript } from '../src/core/ts-resolver.js';
import type { MatchClassification } from '../src/core/types.js';
import { matchContracts } from '../src/matcher/contract-matcher.js';
import { analyzeOpenApiSpec } from '../src/openapi-analyzer/scalar-adapter.js';
import { analyzeAngularSource } from '../src/source-analyzer/http-client-analyzer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');
const realisticAppRoot = path.join(repoRoot, 'fixtures', 'angular-projects', 'realistic-app');
const realisticSpecPath = path.join(repoRoot, 'fixtures', 'openapi', 'realistic-api.yaml');

describe('Realistic developer fixture validation', () => {
  it('matches manually expected classifications with 0 false positives and 0 false negatives', async () => {
    const tsCompiler = resolveWorkspaceTypeScript(realisticAppRoot);
    const source = analyzeAngularSource({
      workspaceRoot: realisticAppRoot,
      tsCompiler,
      includeRawExpressions: true,
      includeQueryStrings: true,
    });
    const openapi = await analyzeOpenApiSpec({ specPath: realisticSpecPath });

    expect(source.syntaxErrors).toHaveLength(0);
    expect(openapi.valid).toBe(true);

    const report = matchContracts(source, openapi);

    const expected: Array<{ snippet: string; classification: MatchClassification }> = [
      { snippet: '/api/products?page=1&limit=20', classification: 'matched-exact' },
      { snippet: '/api/products/${id}', classification: 'matched-parameterized' },
      { snippet: "'/api/products'", classification: 'matched-exact' },
      { snippet: '/api/products/${id}', classification: 'matched-parameterized' },
      { snippet: '${environment.apiUrl}/categories', classification: 'matched-exact' },
      { snippet: '/api/admin/audit-logs', classification: 'undocumented' },
      { snippet: '/api/health', classification: 'method-mismatch' },
      { snippet: 'this.buildDynamicUrl()', classification: 'unresolved' },
    ];

    expect(report.results).toHaveLength(expected.length);

    let falsePositives = 0;
    let falseNegatives = 0;

    expected.forEach((exp, idx) => {
      const actual = report.results[idx];
      expect(actual?.apiCall.rawUrlExpression).toContain(exp.snippet);
      if (actual?.classification !== exp.classification) {
        if (exp.classification === 'undocumented' || exp.classification === 'method-mismatch') {
          falseNegatives++;
        } else {
          falsePositives++;
        }
      }
      expect(actual?.classification).toBe(exp.classification);
    });

    expect(falsePositives).toBe(0);
    expect(falseNegatives).toBe(0);
    expect(report.summary.unresolved).toBe(1);
    expect(report.summary.mappingCoveragePercent).toBe(71.43); // 5 matched / 7 resolvable
  });
});

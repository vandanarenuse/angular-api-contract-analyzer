import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CLI_VERSION, runCli } from '../src/cli/program.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');
const realisticProject = path.join(repoRoot, 'fixtures', 'angular-projects', 'realistic-app');
const realisticSpec = path.join(repoRoot, 'fixtures', 'openapi', 'realistic-api.yaml');
const invalidSpec = path.join(repoRoot, 'fixtures', 'openapi', 'invalid-spec.json');
const valid32Spec = path.join(repoRoot, 'fixtures', 'openapi', 'openapi-32.yaml');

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

describe('CLI (angular-api-contract-analyzer / aaca)', () => {
  it('supports --help and --version with exit code 0', async () => {
    const helpIo = makeBufferIo();
    const helpCode = await runCli(['node', 'aaca', '--help'], helpIo.io);
    expect(helpCode).toBe(0);
    expect(helpIo.out.join('\n')).toContain('analyze');
    expect(helpIo.out.join('\n')).toContain('validate');
    expect(helpIo.out.join('\n')).toContain('report');

    const verIo = makeBufferIo();
    const verCode = await runCli(['node', 'aaca', '--version'], verIo.io);
    expect(verCode).toBe(0);
    expect(verIo.out.join('\n')).toContain(CLI_VERSION);
  });

  it('analyze succeeds with exit code 0 when no quality gate fails', async () => {
    const { out, io } = makeBufferIo();
    const code = await runCli(
      ['node', 'aaca', 'analyze', '-p', realisticProject, '-s', realisticSpec],
      io
    );
    expect(code).toBe(0);
    const text = out.join('\n');
    expect(text).toContain('Angular API Contract Analyzer — Summary');
    expect(text).toContain('Mapping Coverage');
    expect(text).toContain('Static path and HTTP method matching only');
  });

  it('analyze enforces CI quality gates and returns exit code 1 on violations', async () => {
    const strictIo = makeBufferIo();
    const strictCode = await runCli(
      ['node', 'aaca', 'analyze', '-p', realisticProject, '-s', realisticSpec, '--strict'],
      strictIo.io
    );
    expect(strictCode).toBe(1);
    expect(strictIo.out.join('\n')).toContain('Quality Gate Violations');

    const unresolvedIo = makeBufferIo();
    const unresolvedCode = await runCli(
      [
        'node',
        'aaca',
        'analyze',
        '-p',
        realisticProject,
        '-s',
        realisticSpec,
        '--unresolved-policy',
        'fail',
      ],
      unresolvedIo.io
    );
    expect(unresolvedCode).toBe(1);
  });

  it('analyze writes deterministic JSON and HTML reports and enforces overwrite protection', async () => {
    const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'aaca-cli-out-'));
    try {
      const first = makeBufferIo();
      const code1 = await runCli(
        [
          'node',
          'aaca',
          'analyze',
          '-p',
          realisticProject,
          '-s',
          realisticSpec,
          '-f',
          'all',
          '-o',
          tmpOut,
          '--allowed-root',
          tmpOut,
        ],
        first.io
      );
      expect(code1).toBe(0);
      const jsonFile = path.join(tmpOut, 'contract-report.json');
      const htmlFile = path.join(tmpOut, 'contract-report.html');
      expect(fs.existsSync(jsonFile)).toBe(true);
      expect(fs.existsSync(htmlFile)).toBe(true);

      const jsonParsed = JSON.parse(fs.readFileSync(jsonFile, 'utf8'));
      expect(jsonParsed.schemaVersion).toBe('1.0.0');
      expect(jsonParsed.summary.totalCalls).toBe(8);
      // Secrets/raw expressions/query strings omitted by default
      expect(jsonParsed.results[0]?.rawUrlExpression).toBeUndefined();
      expect(jsonParsed.results[0]?.queryString).toBeUndefined();
      expect(JSON.stringify(jsonParsed)).not.toContain('page=1&limit=20');

      const htmlText = fs.readFileSync(htmlFile, 'utf8');
      expect(htmlText).toContain('<!DOCTYPE html>');
      expect(htmlText).toContain('Angular API Contract Analyzer Report');

      // Refuses overwrite without --overwrite
      const second = makeBufferIo();
      const code2 = await runCli(
        [
          'node',
          'aaca',
          'analyze',
          '-p',
          realisticProject,
          '-s',
          realisticSpec,
          '-f',
          'json',
          '-o',
          tmpOut,
          '--allowed-root',
          tmpOut,
        ],
        second.io
      );
      expect(code2).toBe(2);
      expect(second.err.join('\n')).toMatch(/Refusing to overwrite/);

      // Succeeds with --overwrite
      const third = makeBufferIo();
      const code3 = await runCli(
        [
          'node',
          'aaca',
          'analyze',
          '-p',
          realisticProject,
          '-s',
          realisticSpec,
          '-f',
          'json',
          '-o',
          tmpOut,
          '--allowed-root',
          tmpOut,
          '--overwrite',
        ],
        third.io
      );
      expect(code3).toBe(0);
    } finally {
      fs.rmSync(tmpOut, { recursive: true, force: true });
    }
  });

  it('rejects unauthorized output paths outside allowedRoot with exit code 2', async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aaca-cli-root-'));
    try {
      const { err, io } = makeBufferIo();
      const code = await runCli(
        [
          'node',
          'aaca',
          'analyze',
          '-p',
          realisticProject,
          '-s',
          realisticSpec,
          '-f',
          'json',
          '-o',
          path.join(tmpRoot, '..'),
          '--allowed-root',
          tmpRoot,
        ],
        io
      );
      expect(code).toBe(2);
      expect(err.join('\n')).toMatch(/Unauthorized output path/);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('validate succeeds on OpenAPI 3.2 and fails with exit code 2 on invalid spec', async () => {
    const okIo = makeBufferIo();
    const okCode = await runCli(['node', 'aaca', 'validate', '-s', valid32Spec], okIo.io);
    expect(okCode).toBe(0);
    expect(okIo.out.join('\n')).toContain('Valid OpenAPI 3.2.0 specification');

    const badIo = makeBufferIo();
    const badCode = await runCli(['node', 'aaca', 'validate', '-s', invalidSpec], badIo.io);
    expect(badCode).toBe(2);
    expect(badIo.err.join('\n')).toContain('Invalid OpenAPI specification');
  });

  it('report regenerates HTML from an existing JSON report artifact', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aaca-cli-rep-'));
    try {
      await runCli(
        [
          'node',
          'aaca',
          'analyze',
          '-p',
          realisticProject,
          '-s',
          realisticSpec,
          '-f',
          'json',
          '-o',
          tmpDir,
          '--allowed-root',
          tmpDir,
        ],
        makeBufferIo().io
      );

      const repIo = makeBufferIo();
      const repCode = await runCli(
        [
          'node',
          'aaca',
          'report',
          '-i',
          path.join(tmpDir, 'contract-report.json'),
          '-f',
          'html',
          '-o',
          tmpDir,
          '--allowed-root',
          tmpDir,
        ],
        repIo.io
      );
      expect(repCode).toBe(0);
      expect(fs.existsSync(path.join(tmpDir, 'contract-report.html'))).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('returns exit code 2 on missing required arguments or invalid project paths', async () => {
    const missingIo = makeBufferIo();
    const missingCode = await runCli(['node', 'aaca', 'analyze', '-p', realisticProject], missingIo.io);
    expect(missingCode).toBe(2);

    const badPathIo = makeBufferIo();
    const badPathCode = await runCli(
      ['node', 'aaca', 'analyze', '-p', path.join(repoRoot, 'does-not-exist'), '-s', realisticSpec],
      badPathIo.io
    );
    expect(badPathCode).toBe(2);
    expect(badPathIo.err.join('\n')).toContain('Error:');
  });
});

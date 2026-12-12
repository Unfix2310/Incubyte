import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repoRoot = process.cwd();
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tc-test-report-'));
const withE2e = process.argv.includes('--with-e2e');

const PACKAGES = [
  { name: '@ticketcraft/shared', dir: 'packages/shared', targetPct: 100 },
  { name: '@ticketcraft/api', dir: 'apps/api', targetPct: 90 },
  { name: '@ticketcraft/web', dir: 'apps/web', targetPct: 80 },
];

function runVitestPackage(pkg) {
  const pkgCwd = path.join(repoRoot, pkg.dir);
  const slug = pkg.dir.replace(/\//g, '-');
  const jsonOut = path.join(tmpDir, `${slug}.json`);
  const covDir = path.join(tmpDir, `${slug}-cov`);

  const res = spawnSync(
    'npx',
    [
      'vitest',
      'run',
      '--reporter=json',
      `--outputFile=${jsonOut}`,
      '--coverage',
      '--coverage.reporter=json-summary',
      `--coverage.reportsDirectory=${covDir}`,
    ],
    { cwd: pkgCwd, encoding: 'utf8', stdio: 'inherit' },
  );

  if (res.status !== 0) {
    throw new Error(`Tests failed for ${pkg.name} (exit ${res.status ?? 'unknown'})`);
  }

  const report = JSON.parse(fs.readFileSync(jsonOut, 'utf8'));
  const summary = JSON.parse(fs.readFileSync(path.join(covDir, 'coverage-summary.json'), 'utf8'));

  return {
    name: pkg.name,
    targetPct: pkg.targetPct,
    files: report.testResults?.length ?? report.numTotalTestSuites ?? 0,
    passed: report.numPassedTests ?? 0,
    failed: report.numFailedTests ?? 0,
    total: report.numTotalTests ?? 0,
    linesPct: summary.total.lines.pct,
    stmtsPct: summary.total.statements.pct,
    branchesPct: summary.total.branches.pct,
    funcsPct: summary.total.functions.pct,
  };
}

function runPlaywrightE2e() {
  const webCwd = path.join(repoRoot, 'apps/web');
  const jsonOut = path.join(tmpDir, 'playwright.json');
  const res = spawnSync('npx', ['playwright', 'test', '--reporter=json'], {
    cwd: webCwd,
    encoding: 'utf8',
    env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_NAME: jsonOut },
    stdio: 'inherit',
  });
  if (res.status !== 0) {
    throw new Error(`Playwright E2E failed (exit ${res.status ?? 'unknown'})`);
  }
  const parsed = JSON.parse(fs.readFileSync(jsonOut, 'utf8'));
  const stats = parsed.stats ?? {};
  return {
    expected: stats.expected ?? 0,
    unexpected: stats.unexpected ?? 0,
    skipped: stats.skipped ?? 0,
    durationMs: Math.round(stats.duration ?? 0),
  };
}

try {
  const rows = [];
  for (const pkg of PACKAGES) {
    rows.push(runVitestPackage(pkg));
  }

  const e2eResult = withE2e ? runPlaywrightE2e() : null;

  const totalFiles = rows.reduce((sum, r) => sum + r.files, 0);
  const totalPassed = rows.reduce((sum, r) => sum + r.passed, 0);
  const totalFailed = rows.reduce((sum, r) => sum + r.failed, 0);
  const generatedAt = new Date().toISOString();

  const lines = [
    '# TicketCraft Test Report',
    '',
    `Generated at: \`${generatedAt}\``,
    '',
    '## Package Suites & Coverage',
    '',
    '| Package | Test Files | Passed | Failed | Lines % | Target | Stmts % | Branches % | Funcs % |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|',
    ...rows.map(
      (r) =>
        `| \`${r.name}\` | ${r.files} | ${r.passed} | ${r.failed} | ${r.linesPct}% | >= ${r.targetPct}% | ${r.stmtsPct}% | ${r.branchesPct}% | ${r.funcsPct}% |`,
    ),
    `| **Total** | **${totalFiles}** | **${totalPassed}** | **${totalFailed}** | — | — | — | — | — |`,
    '',
  ];

  if (e2eResult) {
    lines.push(
      '## Full-Stack Playwright E2E + Axe Accessibility',
      '',
      `- **Passed:** ${e2eResult.expected}`,
      `- **Failed:** ${e2eResult.unexpected}`,
      `- **Skipped:** ${e2eResult.skipped}`,
      `- **Duration:** ${(e2eResult.durationMs / 1000).toFixed(2)} s`,
      '',
    );
  }

  const outPath = path.join(repoRoot, 'docs', 'test-report', 'latest.md');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${lines.join('\n')}`);
  console.log(`Test report written to ${path.relative(repoRoot, outPath)}`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

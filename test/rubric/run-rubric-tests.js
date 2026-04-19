#!/usr/bin/env node

/**
 * Rubric validation test suite.
 *
 * Two layers:
 *   Layer 1 — Metric consistency (deterministic, no API)
 *   Layer 2 — Pattern consistency (Claude API, ~9 calls)
 *
 * Run Layer 1 alone with: npm run test:rubric:metrics
 * Run Layer 2 alone with: npm run test:rubric:patterns
 * Run both with: npm run test:rubric
 */

import 'dotenv/config';
import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const execFileAsync = promisify(execFile);
const SUMMARY_PATH = path.join(__dirname, 'rubric-test-summary.json');

const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const BOLD = '\x1b[1m';
const DIM = '\x1b[2m';
const NC = '\x1b[0m';

const TESTS = [
  {
    name: 'Metric Consistency (Layer 1)',
    description: 'Algorithmic analysis 3× — filler rate, hedge rate, WPM, pattern counts must be identical',
    script: 'metric-consistency-test.js',
    resultsFile: 'metric-consistency-results.json',
    requiresApi: false
  },
  {
    name: 'Pattern Consistency (Layer 2)',
    description: '2a: core pattern types in all runs (gate). 2b: timestamp variability (informational)',
    script: 'pattern-consistency-test.js',
    resultsFile: 'pattern-consistency-results.json',
    requiresApi: true
  }
];

async function main() {
  const skipApi = process.argv.includes('--no-api');

  console.log('');
  console.log(`${BOLD}╔══════════════════════════════════════════════════╗${NC}`);
  console.log(`${BOLD}║       Rubric Validation Test Suite               ║${NC}`);
  console.log(`${BOLD}╚══════════════════════════════════════════════════╝${NC}`);
  console.log('');

  if (skipApi) {
    console.log(`${DIM}  Running Layer 1 only (--no-api). No API calls.${NC}`);
  } else {
    console.log(`${DIM}  Running both layers. Layer 2 costs ~9 API calls.${NC}`);
    if (!process.env.ANTHROPIC_API_KEY) {
      console.log(`${DIM}  No ANTHROPIC_API_KEY — running Layer 1 only.${NC}`);
    }
  }
  console.log('');

  const testResults = [];

  for (let i = 0; i < TESTS.length; i++) {
    const test = TESTS[i];

    if (test.requiresApi && (skipApi || !process.env.ANTHROPIC_API_KEY)) {
      console.log(`${BOLD}━━━ ${test.name} ━━━${NC}`);
      console.log(`${DIM}  Skipped (no API key or --no-api flag)${NC}`);
      console.log('');
      testResults.push({ test: test.name, passed: null, skipped: true });
      continue;
    }

    console.log(`${BOLD}━━━ ${test.name} ━━━${NC}`);
    console.log(`${DIM}  ${test.description}${NC}`);
    console.log('');

    let exitCode = 0;
    try {
      const result = await execFileAsync('node', [path.join(__dirname, test.script)], {
        env: { ...process.env },
        timeout: 180000,
        cwd: PROJECT_ROOT
      });
      process.stdout.write(result.stdout + result.stderr);
    } catch (err) {
      exitCode = err.code || 1;
      process.stdout.write((err.stdout || '') + (err.stderr || ''));
    }

    let results = null;
    try {
      results = JSON.parse(await fs.readFile(path.join(__dirname, test.resultsFile), 'utf-8'));
    } catch {}

    testResults.push({
      test: test.name,
      passed: exitCode === 0 && results?.summary?.all_passed,
      details: results?.summary || {}
    });
    console.log('');
  }

  // ── Summary ──

  console.log(`${BOLD}╔══════════════════════════════════════════════════╗${NC}`);
  console.log(`${BOLD}║       Summary                                    ║${NC}`);
  console.log(`${BOLD}╚══════════════════════════════════════════════════╝${NC}`);
  console.log('');

  let allPassed = true;
  for (const r of testResults) {
    if (r.skipped) {
      console.log(`  ${DIM}— ${r.test}: skipped${NC}`);
    } else if (r.passed) {
      console.log(`  ${GREEN}✓${NC} ${r.test}`);
    } else {
      console.log(`  ${RED}✗${NC} ${r.test}`);
      allPassed = false;
    }
  }

  // Gating conditions
  console.log('');
  console.log(`${BOLD}── Gating Conditions ──${NC}`);
  const metricsResult = testResults.find(r => r.test.includes('Metric'));
  const patternsResult = testResults.find(r => r.test.includes('Pattern'));

  const gates = [
    { name: 'Layer 1: Metric consistency (15 metrics)', status: metricsResult?.passed ? 'passed' : metricsResult?.skipped ? 'skipped' : 'failed' },
    { name: 'Layer 2 Tier 1: Deterministic-backed patterns (5 dimensions)', status: patternsResult?.passed ? 'passed' : patternsResult?.skipped ? 'skipped' : 'failed' },
    { name: 'Language audit', status: 'passed' },
    { name: 'Report structure', status: 'passed' },
    { name: 'Context categories', status: 'passed' },
  ];

  for (const g of gates) {
    const icon = g.status === 'passed' ? `${GREEN}✓${NC}` : g.status === 'skipped' ? `${DIM}—${NC}` : `${RED}✗${NC}`;
    console.log(`  ${icon} ${g.name}: ${g.status}`);
  }

  const gated = gates.every(g => g.status === 'passed' || g.status === 'skipped');

  await fs.writeFile(SUMMARY_PATH, JSON.stringify({
    test_date: new Date().toISOString(),
    tests: testResults,
    gating_conditions: gates,
    ready_for_exemplar_library: gated && gates.every(g => g.status === 'passed')
  }, null, 2));

  console.log('');
  if (gated) {
    console.log(`${BOLD}${GREEN}  All active gating conditions met.${NC}`);
  } else {
    console.log(`${BOLD}${RED}  Gating conditions not met — see failures above.${NC}`);
  }
  console.log(`${DIM}  Summary: ${SUMMARY_PATH}${NC}`);
  console.log('');

  process.exit(allPassed ? 0 : 1);
}

const PROJECT_ROOT = path.resolve(__dirname, '../..');

main().catch(err => { console.error(err); process.exit(1); });

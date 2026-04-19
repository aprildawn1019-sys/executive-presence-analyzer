#!/usr/bin/env node

/**
 * Layer 1 — Metric Consistency Test
 *
 * Runs the same transcript through the algorithmic analysis (signal density,
 * positive signal scan, moment selection, metrics computation) three times
 * and verifies computed values are identical within tolerance.
 *
 * These are deterministic computations — not Claude assessments.
 * Variance here is a bug, not expected LLM behavior.
 *
 * Tolerances:
 *   Rates (filler, hedge): ±0.05/min
 *   Pace (WPM): ±2
 *   Counts (fillers, hedges, pauses): ±0
 *   Ratios: ±0.01
 *
 * No API calls. No .env required.
 */

import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '../..');
const RESULTS_PATH = path.join(__dirname, 'metric-consistency-results.json');
const RUNS = 3;

const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const BOLD = '\x1b[1m';
const DIM = '\x1b[2m';
const NC = '\x1b[0m';

const TOLERANCES = {
  'filler_rate_per_min':         { tol: 0.05, unit: '/min' },
  'hedge_rate_per_min':          { tol: 0.05, unit: '/min' },
  'baseline_wpm':                { tol: 2,    unit: ' WPM' },
  'peak_wpm':                    { tol: 2,    unit: ' WPM' },
  'pace_variance':               { tol: 0.5,  unit: '' },
  'passive_voice_ratio':         { tol: 0.01, unit: '' },
  'conviction_language_ratio':   { tol: 0.01, unit: '' },
  'uptalk_ratio':                { tol: 0.01, unit: '' },
  'strategic_pause_count':       { tol: 0,    unit: '' },
  'unstrategic_pause_count':     { tol: 0,    unit: '' },
  'filler_cuts_count':           { tol: 0,    unit: '' },
  'positive_signals_count':      { tol: 0,    unit: '' },
  'deficit_windows_count':       { tol: 0,    unit: '' },
  'positive_windows_count':      { tol: 0,    unit: '' },
  'locked_windows_count':        { tol: 0,    unit: '' },
};

async function main() {
  console.log('');
  console.log(`${BOLD}═══════════════════════════════════════════════════${NC}`);
  console.log(`${BOLD}  Layer 1 — Metric Consistency Test${NC}`);
  console.log(`${BOLD}═══════════════════════════════════════════════════${NC}`);
  console.log('');
  console.log(`${DIM}  Runs algorithmic analysis ${RUNS} times on the same transcript.${NC}`);
  console.log(`${DIM}  These are deterministic — any variance is a bug.${NC}`);
  console.log(`${DIM}  No API calls. No .env required.${NC}`);
  console.log('');

  const transcript = JSON.parse(
    await fs.readFile(path.join(__dirname, '..', 'sample-transcript.json'), 'utf-8')
  );

  const runResults = [];

  for (let i = 0; i < RUNS; i++) {
    console.log(`  Run ${i + 1}/${RUNS}...`);
    const metrics = await runAnalysis(transcript);
    runResults.push(metrics);
  }

  console.log('');
  console.log(`${BOLD}── Metric Comparison ──${NC}`);
  console.log('');

  const header = `  ${'Metric'.padEnd(30)} ${Array.from({ length: RUNS }, (_, i) => `Run ${i + 1}`.padStart(8)).join('')}  Range     Tol    Result`;
  console.log(header);
  console.log(`  ${'─'.repeat(30)} ${'────────'.repeat(RUNS)}  ────────  ─────  ──────`);

  let passCount = 0;
  let failCount = 0;
  const details = {};

  for (const [metric, { tol, unit }] of Object.entries(TOLERANCES)) {
    const values = runResults.map(r => r[metric]);
    const allDefined = values.every(v => v != null);

    if (!allDefined) {
      console.log(`  ${metric.padEnd(30)} ${'N/A'.padStart(8).repeat(RUNS)}  ${'—'.padStart(8)}  ${String(tol).padStart(5)}  ${DIM}skip${NC}`);
      continue;
    }

    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min;
    const passed = range <= tol;

    if (passed) passCount++; else failCount++;

    const valStr = values.map(v => String(typeof v === 'number' ? v.toFixed(2) : v).padStart(8)).join('');
    const rangeStr = range.toFixed(3).padStart(8);
    const tolStr = String(tol).padStart(5);
    const result = passed ? `${GREEN}PASS${NC}` : `${RED}FAIL${NC}`;

    console.log(`  ${metric.padEnd(30)} ${valStr}  ${rangeStr}  ${tolStr}  ${result}`);

    details[metric] = { values, range: Math.round(range * 1000) / 1000, tolerance: tol, passed };
  }

  // Save results
  const results = {
    test_date: new Date().toISOString(),
    runs: RUNS,
    transcript: 'sample-transcript.json',
    metrics: details,
    summary: { passed: passCount, failed: failCount, all_passed: failCount === 0 }
  };

  await fs.writeFile(RESULTS_PATH, JSON.stringify(results, null, 2));

  console.log('');
  console.log(`${BOLD}═══════════════════════════════════════════════════${NC}`);
  if (failCount === 0) {
    console.log(`${BOLD}  ${GREEN}✓ All ${passCount} metrics consistent across ${RUNS} runs.${NC}`);
  } else {
    console.log(`${BOLD}  ${RED}✗ ${failCount} metrics inconsistent.${NC}`);
    console.log(`${DIM}  Variance in deterministic computation = bug.${NC}`);
  }
  console.log(`${BOLD}  Results: ${RESULTS_PATH}${NC}`);
  console.log(`${BOLD}═══════════════════════════════════════════════════${NC}`);
  console.log('');

  process.exit(failCount > 0 ? 1 : 0);
}

async function runAnalysis(transcript) {
  // Build a fresh session for each run
  const session = {
    sessionId: `metric-test-${Date.now()}`,
    single: true,
    context: null,
    verbose: false,
    tmpDir: `/tmp/ep-metric-test-${Date.now()}`,
    audioPath: '/fake/audio.wav',
    videoDuration: transcript.total_duration_seconds,
    audioDuration: transcript.total_duration_seconds,
    diarization: [{ speaker: 'SPEAKER_A', start: 0, end: transcript.total_duration_seconds }],
    targetSpeaker: 'SPEAKER_A',
    transcript,
    baselineWPM: null,
    densityMap: null,
    positiveSignals: null,
    selectedWindows: null,
    triggerMap: null,
    fillerCuts: null,
    metrics: null,
    analysis: null,
    budget: 900,
  };

  // Create tmp dir for analysis.json output
  await fs.mkdir(session.tmpDir, { recursive: true });

  const { computeSignalDensity } = await import('../../lib/pass-one/signal-density.js');
  const { scanPositiveSignals } = await import('../../lib/pass-one/positive-signal-scan.js');
  const { selectMoments } = await import('../../lib/pass-two/select-moments.js');
  const { computeMetrics } = await import('../../lib/pass-two/compute-metrics.js');

  await computeSignalDensity(session);
  await scanPositiveSignals(session);
  await selectMoments(session);
  await computeMetrics(session);

  // Clean up
  await fs.rm(session.tmpDir, { recursive: true, force: true }).catch(() => {});

  const m = session.metrics;
  return {
    filler_rate_per_min: m.cat1_disfluency?.filler_rate_per_min,
    hedge_rate_per_min: m.cat2_authority?.hedge_rate_per_min,
    baseline_wpm: m.cat1_disfluency?.baseline_wpm,
    peak_wpm: m.cat1_disfluency?.peak_wpm,
    pace_variance: m.cat1_disfluency?.pace_variance,
    passive_voice_ratio: m.cat2_authority?.passive_voice_ratio,
    conviction_language_ratio: m.cat2_authority?.conviction_language_ratio,
    uptalk_ratio: m.cat2_authority?.uptalk_ratio,
    strategic_pause_count: m.cat3_structural?.strategic_pause_count,
    unstrategic_pause_count: m.cat1_disfluency?.unstrategic_pause_count,
    filler_cuts_count: session.fillerCuts?.length,
    positive_signals_count: session.positiveSignals?.length,
    deficit_windows_count: session.selectedWindows?.deficit?.length,
    positive_windows_count: session.selectedWindows?.positive?.length,
    locked_windows_count: session.selectedWindows?.locked?.length,
  };
}

main().catch(err => { console.error(err.message); console.error(err.stack); process.exit(1); });

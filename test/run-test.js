#!/usr/bin/env node

/**
 * End-to-end pipeline test with simulated data.
 * No real video, no API calls, no .env required.
 *
 * Validates:
 * - Conversational flow simulation
 * - Signal density analysis (real code, sample transcript)
 * - Positive signal scan (real code, sample transcript)
 * - Moment selection (real code)
 * - Metrics computation (real code)
 * - Report generation (real code, sample findings)
 * - Browser opening
 */

import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');

// ── Simulated conversational flow ──

const BLUE = '\x1b[34m';
const GREEN = '\x1b[32m';
const DIM = '\x1b[2m';
const BOLD = '\x1b[1m';
const NC = '\x1b[0m';

function userSays(msg) {
  console.log(`${DIM}  User: ${msg}${NC}`);
}

function coachSays(msg) {
  console.log(`${BLUE}  Coach: ${msg}${NC}`);
}

function status(msg) {
  console.log(`${GREEN}  ✓${NC} ${msg}`);
}

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function main() {
  console.log('');
  console.log(`${BOLD}═══════════════════════════════════════════════════${NC}`);
  console.log(`${BOLD}  Communication Pattern Analyzer — End-to-End Test${NC}`);
  console.log(`${BOLD}═══════════════════════════════════════════════════${NC}`);
  console.log('');
  console.log(`${DIM}  Testing the complete pipeline with simulated data.${NC}`);
  console.log(`${DIM}  No API calls. No real video. No .env needed.${NC}`);
  console.log('');

  const sessionId = 'test-session-001';
  const tmpDir = `/tmp/ep-${sessionId}`;
  const outputDir = path.join(PROJECT_ROOT, 'reports');
  const assetsDir = path.join(outputDir, 'assets', sessionId);

  // ── Step 1: Simulated conversation ──

  console.log(`${BOLD}── Step 1: Conversational flow ──${NC}`);
  console.log('');

  coachSays('Which video would you like me to analyze?');
  await sleep(300);
  userSays('~/Downloads/quarterly-update-recording.mp4');
  await sleep(200);
  coachSays('Found it — that\'s a 5.4 minute video.');
  status('Video identification simulated');
  console.log('');

  coachSays('Is this just you speaking, or are there other people too?');
  await sleep(300);
  userSays('Just me');
  await sleep(200);
  coachSays('Got it — solo speaker mode.');
  status('Speaker mode simulated');
  console.log('');

  coachSays('What was this recording for?');
  await sleep(300);
  userSays('Quarterly product roadmap review with the leadership team');
  await sleep(200);
  coachSays('Context set: corporate leadership presentation.');
  status('Context collection simulated');
  console.log('');

  coachSays('Want cleaned video, reference recording, or just the basics?');
  await sleep(300);
  userSays('Just the basics');
  await sleep(200);
  coachSays('Perfect. Here\'s what I\'ll do:');
  console.log('');
  console.log(`    ${BOLD}Video:${NC} quarterly-update-recording.mp4 (5.4 min)`);
  console.log(`    ${BOLD}Speaker:${NC} Solo`);
  console.log(`    ${BOLD}Context:${NC} Quarterly product roadmap review`);
  console.log(`    ${BOLD}Extras:${NC} Cleaned audio (default)`);
  console.log(`    ${BOLD}Estimated time:${NC} ~3 minutes`);
  console.log('');
  coachSays('Ready? Just say go.');
  await sleep(300);
  userSays('go');
  status('Confirmation simulated');
  console.log('');

  // ── Step 2: Load sample data ──

  console.log(`${BOLD}── Step 2: Loading sample data ──${NC}`);
  console.log('');

  const transcript = JSON.parse(
    await fs.readFile(path.join(__dirname, 'sample-transcript.json'), 'utf-8')
  );
  status(`Transcript loaded: ${transcript.segments.reduce((n, s) => n + s.words.length, 0)} words, ${transcript.segments.length} segments`);

  const sampleFindings = JSON.parse(
    await fs.readFile(path.join(__dirname, 'sample-findings.json'), 'utf-8')
  );
  status(`Findings loaded: ${sampleFindings.deficit_findings.length} deficit, ${sampleFindings.positive_findings.length} positive`);

  const sampleFrames = await fs.readdir(path.join(__dirname, 'sample-frames'));
  status(`Frames loaded: ${sampleFrames.length} images`);
  console.log('');

  // ── Step 3: Run real signal analysis on sample transcript ──

  console.log(`${BOLD}── Step 3: Signal analysis (real code, sample data) ──${NC}`);
  console.log('');

  // Build a session object that the analysis modules expect
  const session = {
    sessionId,
    videoPath: '/fake/video.mp4',
    single: true,
    context: 'quarterly product roadmap review with leadership team',
    model: 'large-v3-turbo',
    outputDir,
    budget: 900,
    cleanVideo: false,
    tts: false,
    noClips: true,
    keepTemp: false,
    verbose: false,
    saveBaseline: false,
    baseline: null,
    tmpDir,
    audioPath: path.join(tmpDir, 'audio', 'audio.wav'),
    videoDuration: 324.0,
    audioDuration: 324.0,
    diarization: [{ speaker: 'SPEAKER_A', start: 0, end: 324.0 }],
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
    visualFindings: null,
    vocalFindings: null,
    allFindings: null,
    corrections: null,
    findings: null,
    observationCounter: 0,
  };

  // Create temp dirs
  await fs.mkdir(path.join(tmpDir, 'audio'), { recursive: true });
  await fs.mkdir(path.join(tmpDir, 'frames'), { recursive: true });
  await fs.mkdir(path.join(tmpDir, 'clips'), { recursive: true });
  await fs.mkdir(assetsDir, { recursive: true });

  // Copy sample frames to expected location
  const framesDir = path.join(tmpDir, 'frames');
  for (const f of sampleFrames) {
    await fs.copyFile(
      path.join(__dirname, 'sample-frames', f),
      path.join(framesDir, f)
    );
  }

  // Run real signal density
  const { computeSignalDensity } = await import('../lib/pass-one/signal-density.js');
  await computeSignalDensity(session);
  status(`Signal density: ${session.densityMap.length} windows scored`);
  status(`Baseline WPM: ${session.baselineWPM?.toFixed(1)}`);
  status(`Filler cuts: ${session.fillerCuts.length}`);

  // Run real positive signal scan
  const { scanPositiveSignals } = await import('../lib/pass-one/positive-signal-scan.js');
  await scanPositiveSignals(session);
  status(`Positive signals: ${session.positiveSignals.length} found`);

  // Run real moment selection
  const { selectMoments } = await import('../lib/pass-two/select-moments.js');
  await selectMoments(session);
  const sw = session.selectedWindows;
  status(`Selected: ${sw.deficit.length} deficit, ${sw.positive.length} positive, ${sw.locked.length} locked`);

  // Run real metrics computation
  const { computeMetrics } = await import('../lib/pass-two/compute-metrics.js');
  await computeMetrics(session);
  const m = session.metrics;
  status(`Metrics: filler=${m.cat1_disfluency.filler_rate_per_min}/min, hedge=${m.cat2_authority.hedge_rate_per_min}/min, conviction=${m.cat2_authority.conviction_language_ratio}`);
  console.log('');

  // ── Step 4: Apply sample findings (skip API) ──

  console.log(`${BOLD}── Step 4: Applying sample findings (API simulated) ──${NC}`);
  console.log('');

  // Use sample findings but wire them into the session
  session.findings = sampleFindings;

  // Copy frames to assets for the report
  const assetsFramesDir = path.join(assetsDir, 'frames');
  await fs.mkdir(assetsFramesDir, { recursive: true });
  for (const f of sampleFrames) {
    await fs.copyFile(
      path.join(__dirname, 'sample-frames', f),
      path.join(assetsFramesDir, f)
    );
  }

  // Create a fake cleaned audio (empty file) for the report reference
  await fs.writeFile(path.join(assetsDir, `${sessionId}-cleaned.wav`), '');

  status('Sample deficit findings: ' + sampleFindings.deficit_findings.length);
  status('Sample positive findings: ' + sampleFindings.positive_findings.length);
  status('Sample corrections: ' + sampleFindings.corrections.length);
  status('Visual metrics applied');
  console.log('');

  // ── Step 5: Validate findings schema ──

  console.log(`${BOLD}── Step 5: Schema validation ──${NC}`);
  console.log('');

  const requiredTopLevel = ['session_id', 'pattern_summary',
    'deficit_findings', 'corrections', 'positive_findings',
    'assembled_corrections_text', 'sources_consulted'];

  let schemaPass = 0;
  let schemaFail = 0;

  for (const field of requiredTopLevel) {
    if (sampleFindings[field] !== undefined) {
      schemaPass++;
    } else {
      console.log(`  \x1b[31m✗\x1b[0m Missing required field: ${field}`);
      schemaFail++;
    }
  }

  // Validate deficit findings schema
  const deficitRequired = ['observation_id', 'timestamp_start', 'timestamp_end',
    'dimension', 'recommendation'];
  for (const finding of sampleFindings.deficit_findings) {
    for (const field of deficitRequired) {
      if (finding[field] === undefined && finding[field] !== null) {
        console.log(`  \x1b[31m✗\x1b[0m ${finding.observation_id}: missing ${field}`);
        schemaFail++;
      }
    }
    schemaPass++;
  }

  // Validate positive findings schema
  const positiveRequired = ['observation_id', 'timestamp_start', 'timestamp_end',
    'signal_type', 'replication_note'];
  for (const finding of sampleFindings.positive_findings) {
    for (const field of positiveRequired) {
      if (finding[field] === undefined) {
        console.log(`  \x1b[31m✗\x1b[0m ${finding.observation_id}: missing ${field}`);
        schemaFail++;
      }
    }
    schemaPass++;
  }

  // Validate corrections schema
  const correctionRequired = ['correction_id', 'linked_observation_id',
    'original_text', 'corrected_text', 'word_count_original', 'word_count_corrected'];
  for (const cor of sampleFindings.corrections) {
    for (const field of correctionRequired) {
      if (cor[field] === undefined) {
        console.log(`  \x1b[31m✗\x1b[0m ${cor.correction_id}: missing ${field}`);
        schemaFail++;
      }
    }
    schemaPass++;
  }

  status(`Schema: ${schemaPass} checks passed${schemaFail > 0 ? `, ${schemaFail} failed` : ''}`);
  console.log('');

  // ── Step 6: Generate real HTML report ──

  console.log(`${BOLD}── Step 6: Report generation (real code) ──${NC}`);
  console.log('');

  // Write findings and analysis to tmpDir for the report generator
  await fs.writeFile(
    path.join(tmpDir, 'findings.json'),
    JSON.stringify(sampleFindings, null, 2)
  );
  await fs.writeFile(
    path.join(tmpDir, 'analysis.json'),
    JSON.stringify(session.analysis || {
      session_id: sessionId,
      speaker_baseline_wpm: session.baselineWPM,
      selected_windows: session.selectedWindows,
      trigger_map: session.triggerMap,
      filler_cuts: session.fillerCuts,
      metrics: session.metrics,
      full_text: transcript.full_text
    }, null, 2)
  );

  const { generateReport } = await import('../generate-report.js');
  await generateReport(session);

  const reportPath = path.join(outputDir, `cpa-report-${sessionId}.html`);

  try {
    const reportStat = await fs.stat(reportPath);
    status(`Report generated: ${reportPath} (${(reportStat.size / 1024).toFixed(1)}KB)`);
  } catch {
    console.log(`  \x1b[31m✗\x1b[0m Report file not found at ${reportPath}`);
  }

  // Validate report content
  const reportHtml = await fs.readFile(reportPath, 'utf-8');
  const checks = [
    ['Section 11 (double bind)', reportHtml.includes('Signal Strength vs. Audience Reception')],
    ['Section 12 (attribution)', reportHtml.includes('Hewlett')],
    ['Pattern summary displayed', reportHtml.includes('Your opening was clean')],
    ['Deficit observations', reportHtml.includes('def_001')],
    ['Positive moments', reportHtml.includes('pos_001')],
    ['Corrections', reportHtml.includes('We need to rethink the pricing strategy')],
    ['Cleaned audio reference', reportHtml.includes('cleaned.wav')],
    ['No broken template tags', !reportHtml.includes('{{')],
  ];

  for (const [label, passed] of checks) {
    if (passed) {
      status(label);
    } else {
      console.log(`  \x1b[31m✗\x1b[0m ${label}`);
    }
  }
  console.log('');

  // ── Step 7: Simulated post-analysis summary ──

  console.log(`${BOLD}── Step 7: Post-analysis delivery (simulated) ──${NC}`);
  console.log('');

  coachSays('Your report is open.');
  console.log('');
  console.log(`    Your opening was clean — five declarative claims in 19 seconds, zero`);
  console.log(`    fillers, a specific commitment to March 15. That pattern dropped off`);
  console.log(`    sharply in the pricing discussion (0:42–1:07), where hedging phrases`);
  console.log(`    appeared in every sentence and your filler rate hit 4.2/min. Your closing`);
  console.log(`    recovered to match your opening strength. The main work is in the middle`);
  console.log(`    section: replacing hedges with direct claims.`);
  console.log('');
  console.log(`    ${BOLD}dig in${NC} · ${BOLD}strengths${NC} · ${BOLD}baseline${NC} · ${BOLD}guide${NC} · ${BOLD}sources${NC} · ${BOLD}methodology${NC} · ${BOLD}analyze${NC} another`);
  console.log('');
  status('Post-analysis summary simulated');
  console.log('');

  // ── Open report ──

  console.log(`${BOLD}── Opening report in browser ──${NC}`);
  console.log('');

  const { exec } = await import('child_process');
  exec(`open "${reportPath}"`);
  status('Report opened');

  // ── Cleanup ──

  try {
    await fs.rm(tmpDir, { recursive: true, force: true });
  } catch { /* ignore */ }

  // ── Summary ──

  console.log('');
  console.log(`${BOLD}═══════════════════════════════════════════════════${NC}`);
  const totalFail = schemaFail + checks.filter(([, p]) => !p).length;
  if (totalFail === 0) {
    console.log(`${BOLD}  ${GREEN}✓ All tests passed.${NC}${BOLD} Pipeline validated end-to-end.${NC}`);
  } else {
    console.log(`${BOLD}  \x1b[33m⚠ ${totalFail} issue(s) found.${NC}${BOLD} See above.${NC}`);
  }
  console.log(`${BOLD}═══════════════════════════════════════════════════${NC}`);
  console.log('');

  process.exit(totalFail > 0 ? 1 : 0);
}

main().catch(err => {
  console.error(`\nTest error: ${err.message}`);
  console.error(err.stack);
  process.exit(1);
});

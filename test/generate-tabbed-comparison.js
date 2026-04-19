#!/usr/bin/env node

/**
 * Generate both scroll and tabbed layouts from the same test data
 * for side-by-side comparison. Opens both in the browser.
 */

import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { exec } from 'child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');

// Load test data
const transcript = JSON.parse(await fs.readFile(path.join(__dirname, 'sample-transcript.json'), 'utf-8'));
const sampleFindings = JSON.parse(await fs.readFile(path.join(__dirname, 'sample-findings.json'), 'utf-8'));

// Build a session
const sessionId = 'test-session-001';
const tmpDir = `/tmp/ep-${sessionId}`;
const outputDir = path.join(PROJECT_ROOT, 'reports');
const assetsDir = path.join(outputDir, 'assets', sessionId);

await fs.mkdir(path.join(tmpDir, 'frames'), { recursive: true });
await fs.mkdir(path.join(assetsDir, 'frames'), { recursive: true });

// Copy frames
const sampleFrames = await fs.readdir(path.join(__dirname, 'sample-frames'));
for (const f of sampleFrames) {
  await fs.copyFile(path.join(__dirname, 'sample-frames', f), path.join(tmpDir, 'frames', f));
  await fs.copyFile(path.join(__dirname, 'sample-frames', f), path.join(assetsDir, 'frames', f));
}
await fs.writeFile(path.join(assetsDir, `${sessionId}-cleaned.wav`), '');

// Run signal analysis
const { computeSignalDensity } = await import('../lib/pass-one/signal-density.js');
const { scanPositiveSignals } = await import('../lib/pass-one/positive-signal-scan.js');
const { selectMoments } = await import('../lib/pass-two/select-moments.js');
const { computeMetrics } = await import('../lib/pass-two/compute-metrics.js');

const session = {
  sessionId, tmpDir, outputDir,
  videoPath: '/fake/video.mp4',
  single: true, context: 'quarterly product roadmap review',
  verbose: false, tts: false, cleanVideo: false, noClips: true,
  saveBaseline: false, baseline: null, receptionNotes: true,
  audioDuration: 324.0, videoDuration: 324.0,
  diarization: [{ speaker: 'SPEAKER_A', start: 0, end: 324.0 }],
  targetSpeaker: 'SPEAKER_A',
  transcript, budget: 900,
  baselineWPM: null, densityMap: null, positiveSignals: null,
  selectedWindows: null, triggerMap: null, fillerCuts: null,
  metrics: null, analysis: null, findings: sampleFindings,
  observationCounter: 0,
};

await computeSignalDensity(session);
await scanPositiveSignals(session);
await selectMoments(session);
await computeMetrics(session);

// Write analysis.json
await fs.writeFile(path.join(tmpDir, 'findings.json'), JSON.stringify(sampleFindings, null, 2));
await fs.writeFile(path.join(tmpDir, 'analysis.json'), JSON.stringify({
  session_id: sessionId, speaker_baseline_wpm: session.baselineWPM,
  selected_windows: session.selectedWindows, trigger_map: session.triggerMap,
  filler_cuts: session.fillerCuts, metrics: session.metrics, full_text: transcript.full_text
}, null, 2));

// Generate scroll layout (current default)
const { generateReport } = await import('../generate-report.js');
await generateReport(session);
const scrollPath = path.join(outputDir, `cpa-report-${sessionId}.html`);

// Generate tabbed layout
const tabbedTemplatePath = path.join(PROJECT_ROOT, 'templates', 'report-tabbed.html');
const tabbedTemplate = await fs.readFile(tabbedTemplatePath, 'utf-8');

// Re-read the scroll report to extract the replacements, or just run generateReport with tabbed template
// Simpler: temporarily swap template, generate, swap back
const origTemplate = path.join(PROJECT_ROOT, 'templates', 'report.html');
const origContent = await fs.readFile(origTemplate, 'utf-8');
const tabbedContent = await fs.readFile(tabbedTemplatePath, 'utf-8');

// Swap to tabbed
await fs.writeFile(origTemplate, tabbedContent);
session.sessionId = 'test-session-001-tabbed';
await fs.mkdir(path.join(outputDir, 'assets', session.sessionId, 'frames'), { recursive: true });
for (const f of sampleFrames) {
  await fs.copyFile(path.join(__dirname, 'sample-frames', f), path.join(outputDir, 'assets', session.sessionId, 'frames', f));
}
await fs.writeFile(path.join(outputDir, 'assets', session.sessionId, `${session.sessionId}-cleaned.wav`), '');
await generateReport(session);
const tabbedPath = path.join(outputDir, `cpa-report-${session.sessionId}.html`);

// Restore original
await fs.writeFile(origTemplate, origContent);

// Cleanup
await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});

console.log(`\nScroll layout: ${scrollPath}`);
console.log(`Tabbed layout: ${tabbedPath}`);
console.log('\nOpening both...\n');

exec(`open "${scrollPath}"`);
setTimeout(() => exec(`open "${tabbedPath}"`), 1000);

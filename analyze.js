#!/usr/bin/env node

import 'dotenv/config';
import { program } from 'commander';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs/promises';
import path from 'path';

import { findPython } from './lib/python.js';
import { Progress, selectWhisperModel, isAppleSilicon } from './lib/progress.js';
import { extractAudio } from './lib/pass-one/extract-audio.js';
import { diarize } from './lib/pass-one/diarize.js';
import { identifySpeaker } from './lib/pass-one/identify-speaker.js';
import { getContext } from './lib/pass-one/get-context.js';
import { transcribeAudio, mergeTranscript } from './lib/pass-one/transcribe.js';
import { computeSignalDensity } from './lib/pass-one/signal-density.js';
import { scanPositiveSignals } from './lib/pass-one/positive-signal-scan.js';
import { selectMoments } from './lib/pass-two/select-moments.js';
import { computeMetrics } from './lib/pass-two/compute-metrics.js';
import { extractFrames } from './lib/pass-two/extract-frames.js';
import { analyzeVisual } from './lib/pass-two/analyze-visual.js';
import { analyzeVocal } from './lib/pass-two/analyze-vocal.js';
import { synthesize } from './lib/pass-two/synthesize.js';
import { generateCorrections } from './lib/pass-two/generate-corrections.js';
import { extractClips } from './lib/pass-two/extract-clips.js';
import { cleanAudio } from './lib/pass-two/clean-audio.js';
import { cleanVideo } from './lib/pass-two/clean-video.js';
import { generateTTS } from './lib/pass-two/tts-reference.js';
import { generateReport } from './generate-report.js';

program
  .name('executive-presence-analyzer')
  .description('Communication pattern analysis for recorded video')
  .option('--video <path>', 'Path to video file')
  .option('--reference <path>', 'Voice reference clip for automatic speaker matching')
  .option('--speaker <label>', 'Speaker label (A, B, C) — skip diarization prompt')
  .option('--single', 'Solo video — skip diarization entirely')
  .option('--context <string>', 'Audience context for recommendation framing')
  .option('--model <name>', 'Whisper model (auto | tiny.en | base.en | small.en | large-v3-turbo)', 'auto')
  .option('--output <dir>', 'Output directory for reports', './reports')
  .option('--budget <minutes>', 'Analysis budget in minutes (3–45)', parseFloat, 15)
  .option('--clean-video', 'Generate cleaned video (default: audio only)')
  .option('--tts', 'Generate TTS reference audio')
  .option('--no-clips', 'Skip evidence clip extraction')
  .option('--no-reception-notes', 'Omit per-finding reception context notes (Section 11 still included)')
  .option('--keep-temp', 'Don\'t delete temp files after report')
  .option('--verbose', 'Show pipeline progress')
  .option('--save-baseline', 'Save this session as your personal baseline')
  .option('--third-party', 'Mark report as analyzing someone other than the user')
  .option('--exemplar', 'Exemplar mode — run full pipeline, save to exemplar library, skip HTML report')
  .option('--dry-run', 'Validate all dependencies without processing video')
  .option('--test', 'Run end-to-end test with simulated data (no API calls, no real video)')
  .parse();

const opts = program.opts();

// ── Time estimation ──

function estimateTime(durationSeconds, isSingle, hasCleanVideo, hasTTS) {
  const minutes = durationSeconds / 60;
  // Base: audio extraction + transcription scale with duration
  let est = 20 + (minutes * 6);  // ~6s per minute of video for extraction+whisper
  // Diarization adds time for multi-speaker
  if (!isSingle) est += 30 + (minutes * 3);
  // Analysis + metrics: fast, mostly constant
  est += 10;
  // Frame extraction: scales mildly
  est += 10 + (minutes * 1);
  // Claude API: 6 passes, ~15s each
  est += 90;
  // Clips: scales with findings count
  est += 15;
  // Clean audio
  est += 10;
  if (hasCleanVideo) est += 30 + (minutes * 2);
  if (hasTTS) est += 20;
  // Report generation
  est += 5;

  return Math.round(est);
}

function formatEst(seconds) {
  if (seconds < 90) return `~${Math.round(seconds)}s`;
  const m = Math.round(seconds / 60);
  return `~${m} minute${m > 1 ? 's' : ''}`;
}

// ── Pipeline steps with weights (for progress bar) ──

function buildSteps(session) {
  const steps = [
    { name: 'extract-audio',    label: 'Extracting audio',                weight: 5  },
  ];

  if (session.single) {
    steps.push({ name: 'transcribe', label: 'Converting speech to text', weight: 25 });
  } else {
    // Parallel: diarize + transcribe shown as one step
    steps.push({ name: 'speech',     label: 'Identifying speakers & transcribing', weight: 30 });
    steps.push({ name: 'speaker-id', label: 'Confirming target speaker', weight: 2  });
  }

  steps.push(
    { name: 'context',          label: 'Setting context',                  weight: 1  },
    { name: 'merge',            label: 'Building transcript',              weight: 3  },
    { name: 'signal-density',   label: 'Analyzing speech patterns',        weight: 8  },
    { name: 'positive-scan',    label: 'Scanning for strengths',           weight: 5  },
    { name: 'select-moments',   label: 'Selecting key moments',            weight: 2  },
    { name: 'compute-metrics',  label: 'Computing metrics',                weight: 3  },
    { name: 'extract-frames',   label: 'Pulling video frames',             weight: 5  },
    { name: 'visual-analysis',  label: 'Analyzing body language',          weight: 12 },
    { name: 'vocal-analysis',   label: 'Analyzing vocal delivery',         weight: 10 },
    { name: 'synthesize',       label: 'Scoring & ranking findings',       weight: 8  },
    { name: 'corrections',      label: 'Writing corrections',              weight: 6  },
  );

  if (!session.noClips) {
    steps.push({ name: 'clips',   label: 'Cutting evidence clips',        weight: 5  });
  }
  steps.push({ name: 'clean-audio', label: 'Removing filler words',       weight: 4  });
  if (session.cleanVideo) {
    steps.push({ name: 'clean-video', label: 'Building cleaned video',    weight: 6  });
  }
  if (session.tts) {
    steps.push({ name: 'tts',       label: 'Generating reference audio',  weight: 5  });
  }
  steps.push({ name: 'report',      label: 'Assembling report',           weight: 2  });

  return steps;
}

// ── Dry run ──

async function dryRun() {
  const { execFile } = await import('child_process');
  const { promisify } = await import('util');
  const execFileAsync = promisify(execFile);

  let pass = 0;
  let fail = 0;

  function ok(name, detail) {
    console.log(`  \x1b[32m✓\x1b[0m ${name}${detail ? ` — ${detail}` : ''}`);
    pass++;
  }
  function bad(name, detail) {
    console.log(`  \x1b[31m✗\x1b[0m ${name}${detail ? ` — ${detail}` : ''}`);
    fail++;
  }
  function warn(name, detail) {
    console.log(`  \x1b[33m⚠\x1b[0m ${name}${detail ? ` — ${detail}` : ''}`);
  }

  console.log('\nDependency check\n');

  console.log('System tools:');

  try {
    const { stdout } = await execFileAsync('ffmpeg', ['-version']);
    const ver = stdout.split('\n')[0].match(/version\s+(\S+)/)?.[1] || 'unknown';
    ok('ffmpeg', `v${ver}`);
  } catch { bad('ffmpeg', 'not found — brew install ffmpeg'); }

  try {
    await execFileAsync('ffprobe', ['-version']);
    ok('ffprobe', 'available');
  } catch { bad('ffprobe', 'not found — ships with ffmpeg'); }

  // Apple Silicon detection
  const appleSilicon = await isAppleSilicon();
  const defaultModel = await selectWhisperModel('auto');
  ok('Architecture', appleSilicon ? `Apple Silicon — default model: ${defaultModel}` : `Intel — default model: ${defaultModel}`);

  let pythonOk = false;
  const pythonCmd = await findPython();

  try {
    const { stdout } = await execFileAsync(pythonCmd, ['--version']);
    const verStr = stdout.trim();
    const verMatch = verStr.match(/(\d+)\.(\d+)/);
    const major = parseInt(verMatch?.[1] || '0');
    const minor = parseInt(verMatch?.[2] || '0');

    if (major >= 3 && minor >= 10) {
      ok('Python', `${verStr}${pythonCmd.includes('.venv') ? ' (venv)' : ''}`);
      pythonOk = true;
    } else {
      bad('Python', `${verStr} — Python 3.10+ required`);
    }
  } catch { bad('Python', 'not found — brew install python@3.11'); }

  if (pythonCmd.includes('.venv')) {
    ok('.venv', 'virtual environment active');
  } else {
    warn('.venv', 'no virtual environment found — run ./install.sh');
  }

  if (pythonOk) {
    try {
      const { stdout } = await execFileAsync(pythonCmd, ['-c',
        'import importlib.metadata; print(importlib.metadata.version("onnxruntime-gpu"))'
      ]);
      warn('onnxruntime-gpu', `v${stdout.trim()} installed — causes errors on macOS. Uninstall: pip uninstall onnxruntime-gpu`);
    } catch { /* good */ }
  }

  console.log('\nPython packages:');

  if (pythonOk) {
    try {
      const { stdout } = await execFileAsync(pythonCmd, ['-c', 'import pyannote.audio; print(pyannote.audio.__version__)']);
      ok('pyannote.audio', `v${stdout.trim()}`);
    } catch { bad('pyannote.audio', 'not installed — run ./install.sh'); }

    try { await execFileAsync(pythonCmd, ['-c', 'import scipy']); ok('scipy', 'installed'); }
    catch { bad('scipy', 'not installed'); }

    try {
      const { stdout } = await execFileAsync(pythonCmd, ['-c', 'import torch; print(torch.__version__)']);
      ok('torch', `v${stdout.trim()}`);
    } catch { bad('torch', 'not installed'); }

    try { await execFileAsync(pythonCmd, ['-c', 'import kokoro_onnx']); ok('kokoro-onnx', 'installed'); }
    catch { warn('kokoro-onnx', 'not installed — needed only for --tts'); }

    try { await execFileAsync(pythonCmd, ['-c', 'import soundfile']); ok('soundfile', 'installed'); }
    catch { warn('soundfile', 'not installed — needed only for --tts'); }
  } else {
    bad('pyannote.audio', 'skipped — Python 3.10+ not available');
    bad('scipy', 'skipped');
  }

  console.log('\nNode.js packages:');

  try { await import('nodejs-whisper'); ok('nodejs-whisper', 'installed'); }
  catch { bad('nodejs-whisper', 'not found — run npm install'); }

  try { await import('@anthropic-ai/sdk'); ok('@anthropic-ai/sdk', 'installed'); }
  catch { bad('@anthropic-ai/sdk', 'not found — run npm install'); }

  console.log('\nEnvironment:');

  if (process.env.ANTHROPIC_API_KEY) {
    const key = process.env.ANTHROPIC_API_KEY;
    ok('ANTHROPIC_API_KEY', `${key.substring(0, 7)}...${key.substring(key.length - 4)}`);
    try {
      const Anthropic = (await import('@anthropic-ai/sdk')).default;
      const client = new Anthropic();
      await client.messages.create({ model: 'claude-sonnet-4-20250514', max_tokens: 10, messages: [{ role: 'user', content: 'Say OK' }] });
      ok('Anthropic API', 'reachable');
    } catch (err) {
      bad('Anthropic API', err.status === 401 ? 'invalid API key' : err.status === 429 ? 'rate limited' : err.message);
    }
  } else {
    bad('ANTHROPIC_API_KEY', 'not set — add to .env');
  }

  if (process.env.HUGGINGFACE_TOKEN) {
    const tok = process.env.HUGGINGFACE_TOKEN;
    ok('HUGGINGFACE_TOKEN', `${tok.substring(0, 5)}...${tok.substring(tok.length - 4)}`);
  } else {
    warn('HUGGINGFACE_TOKEN', 'not set — needed for multi-speaker diarization');
  }

  console.log('\nInput:');
  if (opts.video) {
    try {
      await fs.access(opts.video);
      const { stdout } = await execFileAsync('ffprobe', ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', path.resolve(opts.video)]);
      const probe = JSON.parse(stdout);
      const dur = parseFloat(probe.format.duration);
      const hasAudio = probe.streams?.some(s => s.codec_type === 'audio');
      ok('Video file', `${path.basename(opts.video)} — ${(dur / 60).toFixed(1)} min`);
      if (hasAudio) ok('Audio stream', 'present'); else bad('Audio stream', 'not found');

      const est = estimateTime(dur, true, false, false);
      ok('Estimated time', formatEst(est));
    } catch {
      bad('Video file', `not found: ${opts.video}`);
    }
  } else {
    warn('Video file', 'none specified (optional for dry-run)');
  }

  console.log(`\n${pass} passed, ${fail} failed${fail === 0 ? ' — ready to analyze!' : ' — fix issues above.'}\n`);
  process.exit(fail > 0 ? 1 : 0);
}

// ── Main pipeline ──

async function main() {
  if (opts.dryRun) return dryRun();

  if (opts.test) {
    // Delegate to test runner — no .env or video needed
    const { execFile: ef2 } = await import('child_process');
    const { promisify: p2 } = await import('util');
    const child = ef2('node', [path.join(import.meta.dirname || '.', 'test', 'run-test.js')], {
      stdio: 'inherit',
      cwd: import.meta.dirname || process.cwd()
    });
    child.on('exit', (code) => process.exit(code || 0));
    return;
  }

  if (!opts.video) {
    console.error('Error: --video <path> is required. Use --dry-run to check dependencies.');
    process.exit(1);
  }

  const sessionId = uuidv4();
  const tmpDir = `/tmp/ep-${sessionId}`;

  try { await fs.access(opts.video); }
  catch { console.error(`Error: Video file not found: ${opts.video}`); process.exit(1); }

  if (opts.budget < 3 || opts.budget > 45) {
    console.error('Error: Budget must be between 3 and 45 minutes.'); process.exit(1);
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('Error: ANTHROPIC_API_KEY not set. Add it to .env'); process.exit(1);
  }

  // Auto-select Whisper model
  const whisperModel = await selectWhisperModel(opts.model);

  const session = {
    sessionId,
    videoPath: path.resolve(opts.video),
    reference: opts.reference ? path.resolve(opts.reference) : null,
    speaker: opts.speaker || null,
    single: opts.single || false,
    context: opts.context || null,
    model: whisperModel,
    outputDir: path.resolve(opts.output),
    budget: opts.budget * 60,
    cleanVideo: opts.cleanVideo || false,
    tts: opts.tts || false,
    noClips: opts.clips === false,
    receptionNotes: opts.receptionNotes !== false,  // default true, --no-reception-notes sets false
    keepTemp: opts.keepTemp || false,
    verbose: opts.verbose || false,
    saveBaseline: opts.saveBaseline || false,
    exemplar: opts.exemplar || false,
    thirdParty: opts.thirdParty || false,
    subjectIsUser: !opts.thirdParty && !opts.exemplar,
    tmpDir,
    audioPath: null,
    videoDuration: null,
    diarization: null,
    targetSpeaker: null,
    rawWords: null,
    transcript: null,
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

  try {
    // Create directories
    await fs.mkdir(path.join(tmpDir, 'audio'), { recursive: true });
    await fs.mkdir(path.join(tmpDir, 'frames'), { recursive: true });
    await fs.mkdir(path.join(tmpDir, 'clips'), { recursive: true });
    await fs.mkdir(path.join(session.outputDir, 'assets', sessionId), { recursive: true });

    // Probe video duration
    const { execFile: ef } = await import('child_process');
    const { promisify: p } = await import('util');
    const execFileAsync = p(ef);
    const probe = await execFileAsync('ffprobe', [
      '-v', 'quiet', '-print_format', 'json', '-show_format', session.videoPath
    ]);
    session.videoDuration = parseFloat(JSON.parse(probe.stdout).format.duration);

    if (session.videoDuration < 180) {
      console.warn('Warning: Video is under 3 minutes. Results may be limited.');
    }
    if (session.videoDuration > 2700) {
      console.warn('Warning: Video exceeds 45 minutes. Consider segmenting for best results.');
    }

    // Upfront time estimate
    const est = estimateTime(session.videoDuration, session.single, session.cleanVideo, session.tts);
    const durMin = (session.videoDuration / 60).toFixed(1);
    console.log(`\nVideo: ${path.basename(session.videoPath)} (${durMin} min)`);
    console.log(`Model: ${whisperModel}${opts.model === 'auto' ? ' (auto-detected)' : ''}`);
    console.log(`Estimated time: ${formatEst(est)}\n`);

    // Build progress tracker
    const steps = buildSteps(session);
    const progress = new Progress(steps, session.verbose);

    // ── Pass One ──────────────────────────────────────────────

    progress.begin('extract-audio');
    await extractAudio(session);
    progress.complete('extract-audio');

    if (session.single) {
      // Single speaker: just transcribe (diarize sets SPEAKER_A)
      progress.begin('transcribe');
      await diarize(session);  // sets targetSpeaker = SPEAKER_A immediately
      await transcribeAudio(session);
      progress.complete('transcribe');
    } else {
      // Multi-speaker: run diarization and transcription IN PARALLEL
      progress.begin('speech');
      const [diarizeResult, transcribeResult] = await Promise.allSettled([
        diarize(session),
        transcribeAudio(session)
      ]);
      // Check for errors
      if (diarizeResult.status === 'rejected') throw diarizeResult.reason;
      if (transcribeResult.status === 'rejected') throw transcribeResult.reason;
      progress.complete('speech');

      progress.begin('speaker-id');
      await identifySpeaker(session);
      progress.complete('speaker-id');
    }

    progress.begin('context');
    await getContext(session);
    progress.complete('context');

    // Merge transcription with diarization speaker labels
    progress.begin('merge');
    await mergeTranscript(session);
    progress.complete('merge');

    progress.begin('signal-density');
    await computeSignalDensity(session);
    progress.complete('signal-density');

    progress.begin('positive-scan');
    await scanPositiveSignals(session);
    progress.complete('positive-scan');

    progress.begin('select-moments');
    await selectMoments(session);
    progress.complete('select-moments');

    progress.begin('compute-metrics');
    await computeMetrics(session);
    progress.complete('compute-metrics');

    // ── Pass Two ──────────────────────────────────────────────

    progress.begin('extract-frames');
    await extractFrames(session);
    progress.complete('extract-frames');

    progress.begin('visual-analysis');
    await analyzeVisual(session);
    progress.complete('visual-analysis');

    progress.begin('vocal-analysis');
    await analyzeVocal(session);
    progress.complete('vocal-analysis');

    progress.begin('synthesize');
    await synthesize(session);
    progress.complete('synthesize');

    progress.begin('corrections');
    await generateCorrections(session);
    progress.complete('corrections');

    if (!session.noClips) {
      progress.begin('clips');
      await extractClips(session);
      progress.complete('clips');
    }

    progress.begin('clean-audio');
    await cleanAudio(session);
    progress.complete('clean-audio');

    if (session.cleanVideo) {
      progress.begin('clean-video');
      await cleanVideo(session);
      progress.complete('clean-video');
    }

    if (session.tts) {
      progress.begin('tts');
      await generateTTS(session);
      progress.complete('tts');
    }

    // ── Report ────────────────────────────────────────────────

    // Load personal baseline if it exists
    const baselinePath = path.join(session.outputDir, 'personal-baseline.json');
    try {
      const baselineData = JSON.parse(await fs.readFile(baselinePath, 'utf-8'));
      session.baseline = baselineData;
    } catch { session.baseline = null; }

    progress.begin('report');

    if (session.exemplar) {
      // Exemplar mode: save to library, skip HTML report
      await fs.mkdir('./data/exemplars', { recursive: true });
      await fs.writeFile(
        `./data/exemplars/${sessionId}.json`,
        JSON.stringify(session.findings, null, 2)
      );
      progress.complete('report');
      progress.finish();
      console.log(`\nExemplar saved: ./data/exemplars/${sessionId}.json`);
    } else {
      await generateReport(session);
      const reportPath = path.join(session.outputDir, `cpa-report-${sessionId}.html`);
      progress.complete('report');
      progress.finish();
      console.log(`\nReport: ${reportPath}`);

      // Auto-open in default browser
      const { exec } = await import('child_process');
      exec(`open "${reportPath}"`);
    }

    // Save personal baseline if requested (only when analyzing own video)
    if (session.saveBaseline && session.subjectIsUser) {
      const baseline = {
        session_id: sessionId,
        date: new Date().toISOString().split('T')[0],
        video: path.basename(session.videoPath),
        metrics: {
          filler_rate_per_min: session.metrics?.cat1_disfluency?.filler_rate_per_min,
          hedge_rate_per_min: session.metrics?.cat2_authority?.hedge_rate_per_min,
          baseline_wpm: session.metrics?.cat1_disfluency?.baseline_wpm,
          conviction_language_ratio: session.metrics?.cat2_authority?.conviction_language_ratio,
          strategic_pause_count: session.metrics?.cat3_structural?.strategic_pause_count,
          passive_voice_ratio: session.metrics?.cat2_authority?.passive_voice_ratio
        }
      };
      await fs.writeFile(baselinePath, JSON.stringify(baseline, null, 2));
      console.log(`Baseline saved: ${baselinePath}`);
    }

  } catch (err) {
    console.error(`\nPipeline error: ${err.message}`);
    if (session.verbose) console.error(err.stack);
    process.exit(1);
  } finally {
    if (!session.keepTemp) {
      try { await fs.rm(tmpDir, { recursive: true, force: true }); }
      catch { /* ignore */ }
    } else if (session.verbose) {
      console.log(`Temp files preserved at: ${tmpDir}`);
    }
  }
}

main();

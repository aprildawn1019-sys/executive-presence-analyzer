import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';

const execFileAsync = promisify(execFile);

export async function cleanAudio(session) {
  const fillerCuts = session.fillerCuts || [];
  const assetsDir = path.join(session.outputDir, 'assets', session.sessionId);
  const outputPath = path.join(assetsDir, `${session.sessionId}-cleaned.wav`);

  if (fillerCuts.length === 0) {
    // No fillers to remove — copy original
    await fs.copyFile(session.audioPath, outputPath);
    if (session.verbose) console.log('[EP] No filler cuts needed — audio unchanged.');
    return;
  }

  // Sort cuts by start time
  const cuts = [...fillerCuts].sort((a, b) => a.start - b.start);

  // Log short cuts (< 200ms)
  const shortCuts = cuts.filter(c => c.end - c.start < 0.2);
  if (shortCuts.length > 0 && session.verbose) {
    console.log(`[EP] Warning: ${shortCuts.length} filler cuts are < 200ms — may not cut cleanly.`);
  }

  // Build segment list: keep regions between cuts
  const audioDuration = session.audioDuration;
  const segments = [];
  let lastEnd = 0;

  for (const cut of cuts) {
    if (cut.start > lastEnd) {
      segments.push({ start: lastEnd, end: cut.start });
    }
    lastEnd = Math.max(lastEnd, cut.end);
  }
  // Trailing segment
  if (lastEnd < audioDuration) {
    segments.push({ start: lastEnd, end: audioDuration });
  }

  if (segments.length === 0) {
    await fs.copyFile(session.audioPath, outputPath);
    return;
  }

  // Build ffmpeg filter_complex with atrim + acrossfade
  // Strategy: trim each segment, then concat them with crossfade
  const filterParts = [];
  const inputLabels = [];

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    filterParts.push(`[0:a]atrim=start=${seg.start}:end=${seg.end},asetpts=PTS-STARTPTS[s${i}]`);
    inputLabels.push(`[s${i}]`);
  }

  if (segments.length === 1) {
    // Single segment — no crossfade needed
    const filter = filterParts[0].replace(`[s0]`, '[out]');
    await execFileAsync('ffmpeg', [
      '-i', session.audioPath,
      '-filter_complex', filter,
      '-map', '[out]',
      '-c:a', 'pcm_s16le',
      '-y',
      outputPath
    ], { timeout: 120000 });
  } else if (segments.length <= 50) {
    // Use acrossfade chain for reasonable number of segments
    let currentLabel = inputLabels[0];
    const crossfadeParts = [...filterParts];

    for (let i = 1; i < segments.length; i++) {
      const outLabel = i === segments.length - 1 ? '[out]' : `[cf${i}]`;
      crossfadeParts.push(
        `${currentLabel}${inputLabels[i]}acrossfade=d=0.02:c1=tri:c2=tri${outLabel}`
      );
      currentLabel = outLabel;
    }

    await execFileAsync('ffmpeg', [
      '-i', session.audioPath,
      '-filter_complex', crossfadeParts.join(';'),
      '-map', '[out]',
      '-c:a', 'pcm_s16le',
      '-y',
      outputPath
    ], { timeout: 120000 });
  } else {
    // Too many segments for acrossfade chain — use concat filter instead
    const concatFilter = filterParts.join(';') + ';' +
      inputLabels.join('') + `concat=n=${segments.length}:v=0:a=1[out]`;

    await execFileAsync('ffmpeg', [
      '-i', session.audioPath,
      '-filter_complex', concatFilter,
      '-map', '[out]',
      '-c:a', 'pcm_s16le',
      '-y',
      outputPath
    ], { timeout: 120000 });
  }

  // Validate duration
  try {
    const probe = await execFileAsync('ffprobe', [
      '-v', 'quiet', '-print_format', 'json', '-show_format', outputPath
    ]);
    const cleanedDuration = parseFloat(JSON.parse(probe.stdout).format.duration);
    const expectedReduction = cuts.reduce((sum, c) => sum + (c.end - c.start), 0);
    const actualReduction = audioDuration - cleanedDuration;
    const tolerance = 0.2;

    if (Math.abs(actualReduction - expectedReduction) > tolerance) {
      console.warn(`[EP] Warning: Cleaned audio duration mismatch. Expected ~${expectedReduction.toFixed(1)}s reduction, got ${actualReduction.toFixed(1)}s.`);
    }

    if (session.verbose) {
      console.log(`[EP] Cleaned audio: ${cleanedDuration.toFixed(1)}s (removed ${actualReduction.toFixed(1)}s from ${cuts.length} fillers)`);
    }
  } catch {
    // Validation failure is non-fatal
  }

  // Optional pace adjustment: check if any 30s window exceeds 180 WPM
  const densityMap = session.densityMap || [];
  const highPaceWindows = densityMap.filter(w => w.wpm > 180);
  if (highPaceWindows.length > 0) {
    const pacedPath = path.join(assetsDir, `${session.sessionId}-cleaned-paced.wav`);
    try {
      await execFileAsync('ffmpeg', [
        '-i', outputPath,
        '-filter:a', 'atempo=0.85',
        '-c:a', 'pcm_s16le',
        '-y',
        pacedPath
      ], { timeout: 60000 });
      if (session.verbose) {
        console.log(`[EP] Pace-adjusted audio generated (0.85x for ${highPaceWindows.length} high-pace windows).`);
      }
    } catch {
      // Pace adjustment failure is non-fatal
    }
  }
}

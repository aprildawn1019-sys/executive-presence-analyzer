import { execFile } from 'child_process';
import { promisify } from 'util';
import path from 'path';

const execFileAsync = promisify(execFile);

export async function cleanVideo(session) {
  const fillerCuts = session.fillerCuts || [];
  const assetsDir = path.join(session.outputDir, 'assets', session.sessionId);
  const outputPath = path.join(assetsDir, `${session.sessionId}-cleaned.mp4`);

  if (fillerCuts.length === 0) {
    if (session.verbose) console.log('[EP] No filler cuts — skipping cleaned video.');
    return;
  }

  const cuts = [...fillerCuts].sort((a, b) => a.start - b.start);
  const audioDuration = session.audioDuration;

  // Build segment list
  const segments = [];
  let lastEnd = 0;
  for (const cut of cuts) {
    if (cut.start > lastEnd) {
      segments.push({ start: lastEnd, end: cut.start });
    }
    lastEnd = Math.max(lastEnd, cut.end);
  }
  if (lastEnd < audioDuration) {
    segments.push({ start: lastEnd, end: audioDuration });
  }

  if (segments.length === 0) return;

  // Build filter_complex for both video and audio tracks
  const filterParts = [];
  const videoLabels = [];
  const audioLabels = [];

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    filterParts.push(
      `[0:v]trim=start=${seg.start}:end=${seg.end},setpts=PTS-STARTPTS[v${i}]`
    );
    filterParts.push(
      `[0:a]atrim=start=${seg.start}:end=${seg.end},asetpts=PTS-STARTPTS[a${i}]`
    );
    videoLabels.push(`[v${i}]`);
    audioLabels.push(`[a${i}]`);
  }

  // Concat all segments
  filterParts.push(
    `${videoLabels.join('')}${audioLabels.join('')}concat=n=${segments.length}:v=1:a=1[outv][outa]`
  );

  try {
    await execFileAsync('ffmpeg', [
      '-i', session.videoPath,
      '-filter_complex', filterParts.join(';'),
      '-map', '[outv]',
      '-map', '[outa]',
      '-c:v', 'libx264', '-crf', '23',
      '-c:a', 'aac',
      '-y',
      outputPath
    ], { timeout: 300000 }); // 5 min timeout for video processing

    if (session.verbose) {
      console.log(`[EP] Cleaned video generated: ${outputPath}`);
    }
  } catch (err) {
    console.warn(`[EP] Warning: Cleaned video generation failed: ${err.message}`);
  }
}

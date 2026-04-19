import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';

const execFileAsync = promisify(execFile);

export async function extractClips(session) {
  const findings = session.findings;
  if (!findings) return;

  const clipsDir = path.join(session.tmpDir, 'clips');
  const assetsDir = path.join(session.outputDir, 'assets', session.sessionId);

  const observations = [
    ...(findings.deficit_findings || []).map(f => ({ ...f, polarity: 'deficit' })),
    ...(findings.positive_findings || []).map(f => ({ ...f, polarity: 'positive' }))
  ];

  let extracted = 0;

  for (const obs of observations) {
    if (!obs.timestamp_start || !obs.timestamp_end) continue;

    const obsId = obs.observation_id;
    const polarity = obs.polarity;
    const mediaType = obs.media_type || 'video';

    try {
      if (mediaType === 'video' || mediaType === 'both') {
        // Video clip: 2s pre-roll, 15s max
        const start = Math.max(0, obs.timestamp_start - 2);
        const duration = Math.min(15, obs.timestamp_end - start + 2);

        const clipPath = path.join(assetsDir, `${obsId}_${polarity}.mp4`);
        await execFileAsync('ffmpeg', [
          '-ss', String(start),
          '-i', session.videoPath,
          '-t', String(duration),
          '-c:v', 'libx264', '-crf', '23',
          '-c:a', 'aac',
          '-y',
          clipPath
        ], { timeout: 30000 });
        extracted++;
      }

      if (mediaType === 'audio' || mediaType === 'both') {
        // Audio clip: 1s pre-roll, 20s max
        const start = Math.max(0, obs.timestamp_start - 1);
        const duration = Math.min(20, obs.timestamp_end - start + 1);

        const clipPath = path.join(assetsDir, `${obsId}_${polarity}.wav`);
        await execFileAsync('ffmpeg', [
          '-ss', String(start),
          '-i', session.audioPath,
          '-t', String(duration),
          '-c:a', 'pcm_s16le',
          '-y',
          clipPath
        ], { timeout: 15000 });
        extracted++;
      }
    } catch (err) {
      if (session.verbose) {
        console.warn(`[EP] Warning: Failed to extract clip for ${obsId}: ${err.message}`);
      }
    }
  }

  if (session.verbose) {
    console.log(`[EP] Evidence clips extracted: ${extracted}/${observations.length}`);
  }
}

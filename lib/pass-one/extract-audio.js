import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';

const execFileAsync = promisify(execFile);

export async function extractAudio(session) {
  const outputPath = path.join(session.tmpDir, 'audio', 'audio.wav');

  // Check available disk space (warn if < 500MB)
  try {
    const stats = await fs.statfs(path.dirname(outputPath));
    const freeBytes = stats.bavail * stats.bsize;
    if (freeBytes < 500 * 1024 * 1024) {
      console.warn(`Warning: Low disk space (${(freeBytes / 1024 / 1024).toFixed(0)}MB free). Extraction may fail.`);
    }
  } catch { /* statfs not available on all platforms */ }

  try {
    await execFileAsync('ffmpeg', [
      '-i', session.videoPath,
      '-ar', '16000',
      '-ac', '1',
      '-c:a', 'pcm_s16le',
      '-y',
      outputPath
    ]);
  } catch (err) {
    const stderr = err.stderr || '';
    if (stderr.includes('does not contain any stream') || stderr.includes('No such file')) {
      throw new Error('No audio stream found in video file.');
    }
    // Retry with -vn to strip video
    try {
      await execFileAsync('ffmpeg', [
        '-i', session.videoPath,
        '-vn',
        '-ar', '16000',
        '-ac', '1',
        '-c:a', 'pcm_s16le',
        '-y',
        outputPath
      ]);
    } catch (retryErr) {
      throw new Error(`Audio extraction failed: ${retryErr.message}`);
    }
  }

  // Validate output exists
  try {
    await fs.access(outputPath);
  } catch {
    throw new Error('Audio extraction produced no output file.');
  }

  // Validate format with ffprobe
  const probe = await execFileAsync('ffprobe', [
    '-v', 'quiet',
    '-print_format', 'json',
    '-show_streams',
    '-show_format',
    outputPath
  ]);
  const probeData = JSON.parse(probe.stdout);
  const audioStream = probeData.streams?.find(s => s.codec_type === 'audio');

  if (!audioStream) {
    throw new Error('Extracted audio file has no audio stream.');
  }

  if (parseInt(audioStream.sample_rate) !== 16000) {
    throw new Error(`Audio sample rate is ${audioStream.sample_rate}Hz, expected 16000Hz.`);
  }

  // Validate duration matches source (within 0.5s tolerance)
  const audioDuration = parseFloat(probeData.format.duration);
  if (Math.abs(audioDuration - session.videoDuration) > 0.5) {
    console.warn(`Warning: Audio duration (${audioDuration.toFixed(1)}s) differs from video (${session.videoDuration.toFixed(1)}s).`);
  }

  session.audioPath = outputPath;
  session.audioDuration = audioDuration;

  if (session.verbose) {
    const sizeBytes = (await fs.stat(outputPath)).size;
    console.log(`[EP] Audio extracted: ${(sizeBytes / 1024 / 1024).toFixed(1)}MB, ${audioDuration.toFixed(1)}s`);
  }
}

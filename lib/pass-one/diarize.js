import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';
import { findPython, PROJECT_ROOT } from '../python.js';

const execFileAsync = promisify(execFile);

export async function diarize(session) {
  const outputPath = path.join(session.tmpDir, 'diarization.json');

  // Skip diarization for single-speaker videos
  if (session.single) {
    const segments = [{
      speaker: 'SPEAKER_A',
      start: 0.0,
      end: session.audioDuration
    }];
    await fs.writeFile(outputPath, JSON.stringify(segments, null, 2));
    session.diarization = segments;
    session.targetSpeaker = 'SPEAKER_A';
    if (session.verbose) console.log('[EP] Single speaker mode — diarization skipped.');
    return;
  }

  const hfToken = process.env.HUGGINGFACE_TOKEN;
  if (!hfToken) {
    throw new Error('HUGGINGFACE_TOKEN not set in .env — required for speaker diarization. Use --single for solo videos.');
  }

  try {
    const python = await findPython();
    const { stderr } = await execFileAsync(python, [
      path.join(PROJECT_ROOT, 'scripts', 'diarize.py'),
      session.audioPath,
      outputPath,
      hfToken
    ], { timeout: 600000 }); // 10 min timeout

    if (session.verbose && stderr) console.log(`[EP] ${stderr.trim()}`);
  } catch (err) {
    const stderr = err.stderr || '';
    if (stderr.includes('Invalid Hugging Face token') || stderr.includes('401')) {
      throw new Error('Invalid Hugging Face token. Check HUGGINGFACE_TOKEN in .env');
    }
    throw new Error(`Diarization failed: ${stderr || err.message}`);
  }

  const raw = await fs.readFile(outputPath, 'utf-8');
  session.diarization = JSON.parse(raw);

  if (session.diarization.length === 0) {
    throw new Error('Diarization detected no speech segments.');
  }

  if (session.verbose) {
    const speakers = new Set(session.diarization.map(s => s.speaker));
    console.log(`[EP] Detected ${speakers.size} speaker(s), ${session.diarization.length} segments.`);
  }
}

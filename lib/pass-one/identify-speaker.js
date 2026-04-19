import { execFile } from 'child_process';
import { promisify } from 'util';
import readline from 'readline';
import path from 'path';
import { findPython, PROJECT_ROOT } from '../python.js';

const execFileAsync = promisify(execFile);

export async function identifySpeaker(session) {
  // Already identified (single mode sets it in diarize)
  if (session.targetSpeaker) return;

  // Method 3: --speaker flag
  if (session.speaker) {
    session.targetSpeaker = `SPEAKER_${session.speaker.toUpperCase()}`;
    if (session.verbose) console.log(`[EP] Target speaker set to ${session.targetSpeaker} via --speaker flag.`);
    return;
  }

  // Compute per-speaker stats
  const speakerStats = {};
  for (const seg of session.diarization) {
    if (!speakerStats[seg.speaker]) {
      speakerStats[seg.speaker] = { turnCount: 0, totalSeconds: 0 };
    }
    speakerStats[seg.speaker].turnCount++;
    speakerStats[seg.speaker].totalSeconds += seg.end - seg.start;
  }

  // Method 2: --reference voice matching
  if (session.reference) {
    try {
      const diarizationPath = path.join(session.tmpDir, 'diarization.json');
      const python = await findPython();
      const { stdout } = await execFileAsync(python, [
        path.join(PROJECT_ROOT, 'scripts', 'match-speaker.py'),
        session.reference,
        diarizationPath,
        session.audioPath,
        process.env.HUGGINGFACE_TOKEN || ''
      ], { timeout: 120000 });

      const result = JSON.parse(stdout.trim());
      if (result.matched_speaker) {
        session.targetSpeaker = result.matched_speaker;
        if (session.verbose) {
          console.log(`[EP] Voice match: ${result.matched_speaker} (confidence: ${result.confidence})`);
        }
        return;
      }
      console.log('Voice reference match uncertain — falling back to manual selection.');
    } catch (err) {
      console.warn(`Voice matching failed: ${err.message}. Falling back to manual selection.`);
    }
  }

  // Method 1: Interactive CLI prompt
  const speakers = Object.keys(speakerStats).sort();
  console.log(`\nDetected ${speakers.length} speakers in this video:`);
  for (const spk of speakers) {
    const stats = speakerStats[spk];
    const label = spk.replace('SPEAKER_', '');
    const mins = Math.floor(stats.totalSeconds / 60);
    const secs = Math.floor(stats.totalSeconds % 60);
    console.log(`  ${label}: ${stats.turnCount} turns, ${mins}m ${secs}s total`);
  }

  // Try to play audio clips for each speaker
  for (const spk of speakers) {
    const firstSeg = session.diarization.find(s => s.speaker === spk);
    if (firstSeg) {
      const label = spk.replace('SPEAKER_', '');
      const startTime = firstSeg.start.toFixed(1);
      const endTime = Math.min(firstSeg.start + 8, firstSeg.end).toFixed(1);
      console.log(`  Tip: Listen to ${label} at ${startTime}s–${endTime}s in your video.`);
    }
  }

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  const labels = speakers.map(s => s.replace('SPEAKER_', ''));
  const answer = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      rl.close();
      reject(new Error('Speaker identification timed out (60s). Re-run with --speaker flag.'));
    }, 60000);

    rl.question(`\nWhich speaker are you? Enter ${labels.join(', ')}: `, (ans) => {
      clearTimeout(timeout);
      rl.close();
      resolve(ans.trim().toUpperCase());
    });
  });

  if (!labels.includes(answer)) {
    throw new Error(`Invalid speaker label: "${answer}". Expected one of: ${labels.join(', ')}`);
  }

  session.targetSpeaker = `SPEAKER_${answer}`;
  if (session.verbose) console.log(`[EP] Target speaker set to ${session.targetSpeaker}`);
}

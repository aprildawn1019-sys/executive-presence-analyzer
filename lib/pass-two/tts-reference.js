import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';
import { findPython, PROJECT_ROOT } from '../python.js';

const execFileAsync = promisify(execFile);

export async function generateTTS(session) {
  const findings = session.findings;
  if (!findings || !findings.assembled_corrections_text) {
    if (session.verbose) console.log('[EP] No corrections text available — skipping TTS.');
    return;
  }

  const assetsDir = path.join(session.outputDir, 'assets', session.sessionId);
  const textPath = path.join(session.tmpDir, 'corrections-text.txt');
  const outputPath = path.join(assetsDir, `${session.sessionId}-tts-reference.wav`);

  // Write corrections text to temp file
  await fs.writeFile(textPath, findings.assembled_corrections_text);

  try {
    const python = await findPython();
    await execFileAsync(python, [
      path.join(PROJECT_ROOT, 'scripts', 'tts.py'),
      textPath,
      outputPath
    ], { timeout: 300000 }); // 5 min timeout

    if (session.verbose) {
      console.log(`[EP] TTS reference audio generated: ${outputPath}`);
    }
  } catch (err) {
    console.warn(`[EP] Warning: TTS generation failed: ${err.message}`);
    if (err.stderr?.includes('kokoro')) {
      console.warn('[EP] Ensure kokoro-onnx is installed: pip install kokoro-onnx soundfile');
    }
  }
}

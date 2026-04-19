import { execFile } from 'child_process';
import { promisify } from 'util';
import path from 'path';

const execFileAsync = promisify(execFile);

export async function extractFrames(session) {
  const framesDir = path.join(session.tmpDir, 'frames');
  const selectedWindows = session.selectedWindows;
  const triggerMap = session.triggerMap || [];
  const concurrency = 5;

  const tasks = [];

  // Baseline frames for deficit windows (1 frame per 5 seconds)
  for (const win of selectedWindows.deficit) {
    for (let t = win.start; t < win.end; t += 5) {
      const tsMs = Math.round(t * 1000);
      const filename = `${String(tsMs).padStart(6, '0')}_baseline.jpg`;
      tasks.push({ timestamp: t, filename, type: 'baseline' });
    }
  }

  // Baseline frames for positive windows
  for (const win of selectedWindows.positive) {
    for (let t = win.start; t < win.end; t += 5) {
      const tsMs = Math.round(t * 1000);
      const filename = `${String(tsMs).padStart(6, '0')}_baseline-positive.jpg`;
      tasks.push({ timestamp: t, filename, type: 'baseline-positive' });
    }
  }

  // Trigger-point frames
  for (const trigger of triggerMap) {
    const tsMs = Math.round(trigger.timestamp * 1000);
    const filename = `${String(tsMs).padStart(6, '0')}_${trigger.type}.jpg`;
    tasks.push({ timestamp: trigger.timestamp, filename, type: trigger.type });
  }

  // Deduplicate by filename
  const seen = new Set();
  const uniqueTasks = tasks.filter(t => {
    if (seen.has(t.filename)) return false;
    seen.add(t.filename);
    return true;
  });

  // Extract frames with concurrency limit
  let completed = 0;
  const typeCounts = {};

  for (let i = 0; i < uniqueTasks.length; i += concurrency) {
    const batch = uniqueTasks.slice(i, i + concurrency);
    await Promise.all(batch.map(async (task) => {
      const outputPath = path.join(framesDir, task.filename);
      try {
        await execFileAsync('ffmpeg', [
          '-ss', String(task.timestamp),
          '-i', session.videoPath,
          '-vframes', '1',
          '-q:v', '5',
          '-y',
          outputPath
        ], { timeout: 10000 });
        completed++;
        typeCounts[task.type] = (typeCounts[task.type] || 0) + 1;
      } catch {
        // Frame extraction failure is non-fatal
        if (session.verbose) {
          console.warn(`[EP] Warning: Failed to extract frame at ${task.timestamp}s (${task.type})`);
        }
      }
    }));
  }

  // Warn about trigger types with 0 frames
  const expectedTypes = ['baseline', 'filler', 'hedge', 'qa-transition', 'recovery',
    'baseline-positive', 'declarative-cluster', 'strategic-pause-claim'];
  for (const type of expectedTypes) {
    if (triggerMap.some(t => t.type === type) && !typeCounts[type]) {
      console.warn(`[EP] Warning: No frames extracted for trigger type "${type}" — possible timestamp parsing error.`);
    }
  }

  if (session.verbose) {
    console.log(`[EP] Frames extracted: ${completed}/${uniqueTasks.length}`);
    for (const [type, count] of Object.entries(typeCounts).sort()) {
      console.log(`[EP]   ${type}: ${count}`);
    }
  }
}

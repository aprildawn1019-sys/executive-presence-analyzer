import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

/**
 * Pipeline progress tracker with real-time display and ETA.
 */
export class Progress {
  constructor(steps, verbose = false) {
    this.steps = steps;              // [{name, label, weight}]
    this.totalWeight = steps.reduce((s, step) => s + step.weight, 0);
    this.currentIndex = -1;
    this.startTime = Date.now();
    this.stepStartTime = null;
    this.completedWeight = 0;
    this.verbose = verbose;
  }

  begin(stepName) {
    const step = this.steps.find(s => s.name === stepName);
    if (!step) return;
    this.currentIndex = this.steps.indexOf(step);
    this.stepStartTime = Date.now();
    this.render(step.label);
  }

  complete(stepName) {
    const step = this.steps.find(s => s.name === stepName);
    if (!step) return;
    this.completedWeight += step.weight;
    const elapsed = ((Date.now() - this.stepStartTime) / 1000).toFixed(1);
    if (this.verbose) {
      this.clearLine();
      console.log(`[EP] ${step.label} (${elapsed}s)`);
    }
  }

  render(label) {
    const pct = Math.round((this.completedWeight / this.totalWeight) * 100);
    const bar = this.buildBar(pct);
    const eta = this.estimateRemaining();
    const stepNum = this.currentIndex + 1;
    const totalSteps = this.steps.length;

    this.clearLine();
    if (this.verbose) {
      process.stdout.write(`[EP] [${bar}] ${pct}% — ${label} (${stepNum}/${totalSteps})${eta}`);
    } else {
      process.stdout.write(`[${bar}] ${pct}% — ${label}${eta}`);
    }
  }

  estimateRemaining() {
    if (this.completedWeight === 0) return '';
    const elapsed = (Date.now() - this.startTime) / 1000;
    const rate = elapsed / this.completedWeight;
    const remaining = rate * (this.totalWeight - this.completedWeight);

    if (remaining < 60) return ` — ~${Math.round(remaining)}s left`;
    return ` — ~${Math.round(remaining / 60)}m left`;
  }

  buildBar(pct) {
    const width = 20;
    const filled = Math.round((pct / 100) * width);
    return '█'.repeat(filled) + '░'.repeat(width - filled);
  }

  clearLine() {
    process.stdout.write('\r\x1b[K');
  }

  finish() {
    const totalTime = ((Date.now() - this.startTime) / 1000).toFixed(1);
    this.clearLine();
    const msg = `Done in ${totalTime}s`;
    if (this.verbose) {
      console.log(`[EP] [${this.buildBar(100)}] 100% — ${msg}`);
    } else {
      console.log(`[${this.buildBar(100)}] 100% — ${msg}`);
    }
  }
}

/**
 * Detect if running on Apple Silicon.
 */
export async function isAppleSilicon() {
  try {
    const { stdout } = await execFileAsync('sysctl', ['-n', 'machdep.cpu.brand_string']);
    return stdout.toLowerCase().includes('apple');
  } catch {
    // Fallback: check architecture
    try {
      const { stdout } = await execFileAsync('uname', ['-m']);
      return stdout.trim() === 'arm64';
    } catch {
      return false;
    }
  }
}

/**
 * Select the best Whisper model for this hardware.
 * Apple Silicon: large-v3-turbo (fast enough with Neural Engine)
 * Intel Mac / other: base.en (safe default)
 */
export async function selectWhisperModel(userOverride) {
  // User explicitly chose a model — respect it
  if (userOverride && userOverride !== 'auto') {
    return userOverride;
  }

  if (await isAppleSilicon()) {
    return 'large-v3-turbo';
  }
  return 'base.en';
}

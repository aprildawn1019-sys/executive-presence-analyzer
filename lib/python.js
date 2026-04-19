import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');

/** Absolute path to project root — use instead of process.cwd() */
export const PROJECT_ROOT = projectRoot;

/**
 * Returns the path to the best available Python 3.10+ interpreter.
 * Checks: .venv in project root, .venv in cwd, activated venv (VIRTUAL_ENV), system python3.
 */
export async function findPython() {
  // 1. Project root .venv
  const projectVenv = path.join(projectRoot, '.venv', 'bin', 'python3');
  try {
    await fs.access(projectVenv);
    return projectVenv;
  } catch { /* continue */ }

  // 2. CWD .venv
  const cwdVenv = path.join(process.cwd(), '.venv', 'bin', 'python3');
  try {
    await fs.access(cwdVenv);
    return cwdVenv;
  } catch { /* continue */ }

  // 3. Activated virtualenv
  if (process.env.VIRTUAL_ENV) {
    const envPython = path.join(process.env.VIRTUAL_ENV, 'bin', 'python3');
    try {
      await fs.access(envPython);
      return envPython;
    } catch { /* continue */ }
  }

  // 4. System python3
  return 'python3';
}

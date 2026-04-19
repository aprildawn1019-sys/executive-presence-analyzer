#!/usr/bin/env node

/**
 * Layer 2 — Pattern Consistency Test
 *
 * Runs the same transcript through Claude API analysis 3 times.
 *
 * Two tiers:
 *
 * Tier 1 — Deterministic-backed dimensions (GATE):
 *   hedging_language, filler_words, conviction_language (deficit)
 *   declarative_cluster, conviction_spike (positive)
 *   These are backed by explicit token detection in the algorithmic layer.
 *   Claude MUST identify these in all 3 runs. A miss is a real failure.
 *
 * Tier 2 — Judgment-only dimensions (INFORMATIONAL):
 *   clarity_structure, vocal_pace, vocal_variety, composure_signals, etc.
 *   filler_free_transition, strong_qa, strong_recovery, etc.
 *   These rely on Claude's judgment without deterministic token backing.
 *   Appearance rate is documented but not gated.
 *
 * Gate condition: all Tier 1 dimensions in all 3 runs.
 *
 * Requires: ANTHROPIC_API_KEY in .env
 * Cost: ~6 API calls (3 runs × 2 passes: deficit + positive)
 */

import 'dotenv/config';
import Anthropic from '@anthropic-ai/sdk';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '../..');
const RESULTS_PATH = path.join(__dirname, 'pattern-consistency-results.json');
const RUNS = 3;
const MODEL = 'claude-sonnet-4-20250514';

const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const BOLD = '\x1b[1m';
const DIM = '\x1b[2m';
const NC = '\x1b[0m';

// Tier 1: deterministic-backed — gated
const TIER1_DEFICIT = ['hedging_language', 'filler_words', 'conviction_language'];
const TIER1_POSITIVE = ['declarative_cluster', 'conviction_spike'];

async function main() {
  console.log('');
  console.log(`${BOLD}═══════════════════════════════════════════════════${NC}`);
  console.log(`${BOLD}  Layer 2 — Pattern Consistency Test${NC}`);
  console.log(`${BOLD}═══════════════════════════════════════════════════${NC}`);
  console.log('');
  console.log(`${DIM}  Runs Claude analysis ${RUNS} times on the same transcript.${NC}`);
  console.log(`${DIM}  Tier 1: deterministic-backed dimensions — must appear in all runs (gate).${NC}`);
  console.log(`${DIM}  Tier 2: judgment-only dimensions — documented, not gated.${NC}`);
  console.log('');

  if (!process.env.ANTHROPIC_API_KEY) {
    console.error(`${RED}Error: ANTHROPIC_API_KEY not set${NC}`);
    process.exit(1);
  }

  const transcript = JSON.parse(
    await fs.readFile(path.join(__dirname, '..', 'sample-transcript.json'), 'utf-8')
  );

  const systemPrompt = (await fs.readFile(
    path.join(PROJECT_ROOT, 'prompts', 'system.txt'), 'utf-8'
  )).replace('{{CONTEXT}}', 'quarterly product roadmap review');

  const deficitTemplate = await fs.readFile(path.join(PROJECT_ROOT, 'prompts', 'vocal-deficit.txt'), 'utf-8');
  const positiveTemplate = await fs.readFile(path.join(PROJECT_ROOT, 'prompts', 'vocal-positive.txt'), 'utf-8');

  const client = new Anthropic();
  const runs = [];

  for (let i = 0; i < RUNS; i++) {
    const runNum = i + 1;
    console.log(`${BOLD}  Run ${runNum}/${RUNS}${NC}`);

    process.stdout.write('    Deficit patterns...');
    const deficitPrompt = deficitTemplate
      .replace('{{BASELINE_WPM}}', '148')
      .replace('{{FILLER_LIST}}', 'um at 42.4s, uh at 46.2s, um at 49.2s, uh at 62.4s, um at 204.4s, um at 208.3s')
      .replace('{{HEDGE_LIST}}', 'I think at 42.9s, maybe at 44.2s, sort of at 44.6s, I feel like at 48.1s, I guess at 52.5s, hopefully at 52.8s, I think at 204.8s');
    const deficitFindings = await callAPI(client, systemPrompt, `TRANSCRIPT:\n${transcript.full_text}\n\n${deficitPrompt}`);
    console.log(` ${deficitFindings.length} findings`);

    process.stdout.write('    Positive patterns...');
    const positiveFindings = await callAPI(client, systemPrompt, `TRANSCRIPT:\n${transcript.full_text}\n\n${positiveTemplate}`);
    console.log(` ${positiveFindings.length} findings`);

    runs.push({
      run: runNum,
      deficit_dimensions: [...new Set(deficitFindings.map(f => f.dimension).filter(Boolean))],
      positive_signal_types: [...new Set(positiveFindings.map(f => f.signal_type).filter(Boolean))],
      positive_timestamps: positiveFindings.map(f => f.timestamp_start || f.timestamp).filter(t => t != null).sort((a, b) => a - b),
      deficit_count: deficitFindings.length,
      positive_count: positiveFindings.length
    });

    if (i < RUNS - 1) await sleep(2000);
  }

  // ══════════════════════════════════════════════════
  // Tier 1: Deterministic-backed dimensions (GATE)
  // ══════════════════════════════════════════════════

  console.log('');
  console.log(`${BOLD}── Tier 1: Deterministic-Backed Dimensions (gate) ──${NC}`);
  console.log(`${DIM}  Backed by token detection. Must appear in all ${RUNS} runs.${NC}`);
  console.log('');

  let gatePass = 0;
  let gateFail = 0;

  console.log(`  ${BOLD}Deficit (gated):${NC}`);
  for (const dim of TIER1_DEFICIT) {
    const present = runs.filter(r => r.deficit_dimensions.includes(dim)).length;
    const ok = present === RUNS;
    if (ok) gatePass++; else gateFail++;
    const icon = ok ? `${GREEN}✓${NC}` : `${RED}✗${NC}`;
    console.log(`  ${icon} ${dim.padEnd(25)} ${present}/${RUNS}`);
  }

  console.log('');
  console.log(`  ${BOLD}Positive (gated):${NC}`);
  for (const sig of TIER1_POSITIVE) {
    const present = runs.filter(r => r.positive_signal_types.includes(sig)).length;
    const ok = present === RUNS;
    if (ok) gatePass++; else gateFail++;
    const icon = ok ? `${GREEN}✓${NC}` : `${RED}✗${NC}`;
    console.log(`  ${icon} ${sig.padEnd(25)} ${present}/${RUNS}`);
  }

  const tier1Passed = gateFail === 0;

  console.log('');
  if (tier1Passed) {
    console.log(`  ${GREEN}✓ Tier 1: all ${gatePass} deterministic-backed dimensions consistent.${NC}`);
  } else {
    console.log(`  ${RED}✗ Tier 1: ${gateFail} deterministic-backed dimensions inconsistent.${NC}`);
  }

  // ══════════════════════════════════════════════════
  // Tier 2: Judgment-only dimensions (INFORMATIONAL)
  // ══════════════════════════════════════════════════

  console.log('');
  console.log(`${BOLD}── Tier 2: Judgment-Only Dimensions (informational) ──${NC}`);
  console.log(`${DIM}  Not backed by token detection. Variability expected.${NC}`);
  console.log('');

  // Collect all non-Tier-1 dimensions
  const allDeficitDims = new Set(runs.flatMap(r => r.deficit_dimensions));
  const allPosSigs = new Set(runs.flatMap(r => r.positive_signal_types));
  const tier2Deficit = [...allDeficitDims].filter(d => !TIER1_DEFICIT.includes(d)).sort();
  const tier2Positive = [...allPosSigs].filter(s => !TIER1_POSITIVE.includes(s)).sort();

  let tier2Info = [];

  if (tier2Deficit.length > 0) {
    console.log(`  ${BOLD}Deficit (informational):${NC}`);
    for (const dim of tier2Deficit) {
      const present = runs.filter(r => r.deficit_dimensions.includes(dim)).length;
      const label = present === RUNS ? 'stable' : `variable (${present}/${RUNS})`;
      const icon = present === RUNS ? `${GREEN}✓${NC}` : `${YELLOW}⚠${NC}`;
      console.log(`  ${icon} ${dim.padEnd(25)} ${label}`);
      tier2Info.push({ type: dim, channel: 'deficit', appeared_in: present, of: RUNS, stable: present === RUNS });
    }
  }

  if (tier2Positive.length > 0) {
    console.log('');
    console.log(`  ${BOLD}Positive (informational):${NC}`);
    for (const sig of tier2Positive) {
      const present = runs.filter(r => r.positive_signal_types.includes(sig)).length;
      const label = present === RUNS ? 'stable' : `variable (${present}/${RUNS})`;
      const icon = present === RUNS ? `${GREEN}✓${NC}` : `${YELLOW}⚠${NC}`;
      console.log(`  ${icon} ${sig.padEnd(25)} ${label}`);
      tier2Info.push({ type: sig, channel: 'positive', appeared_in: present, of: RUNS, stable: present === RUNS });
    }
  }

  // Timestamp variability
  console.log('');
  console.log(`  Positive timestamps per run:`);
  for (const run of runs) {
    const tsStr = run.positive_timestamps.map(t => formatTs(t)).join(', ');
    console.log(`    Run ${run.run}: ${tsStr}`);
  }

  // Finding counts
  console.log('');
  console.log(`${BOLD}── Finding Counts ──${NC}`);
  const defCounts = runs.map(r => r.deficit_count);
  const posCounts = runs.map(r => r.positive_count);
  console.log(`  Deficit: ${defCounts.join(', ')} (range: ${Math.max(...defCounts) - Math.min(...defCounts)})`);
  console.log(`  Positive: ${posCounts.join(', ')} (range: ${Math.max(...posCounts) - Math.min(...posCounts)})`);

  // ── Save results ──

  const results = {
    test_date: new Date().toISOString(),
    model: MODEL,
    runs: RUNS,
    tier1: {
      description: 'Deterministic-backed dimensions — must appear in all runs (gate)',
      deficit: TIER1_DEFICIT.map(d => ({
        dimension: d,
        appeared_in: runs.filter(r => r.deficit_dimensions.includes(d)).length,
        of: RUNS,
        passed: runs.filter(r => r.deficit_dimensions.includes(d)).length === RUNS
      })),
      positive: TIER1_POSITIVE.map(s => ({
        signal_type: s,
        appeared_in: runs.filter(r => r.positive_signal_types.includes(s)).length,
        of: RUNS,
        passed: runs.filter(r => r.positive_signal_types.includes(s)).length === RUNS
      })),
      gate_passed: gatePass,
      gate_failed: gateFail,
      passed: tier1Passed
    },
    tier2: {
      description: 'Judgment-only dimensions — informational, not gated',
      dimensions: tier2Info,
      timestamp_variability: runs.map(r => ({ run: r.run, positive_timestamps: r.positive_timestamps }))
    },
    finding_counts: { deficit: defCounts, positive: posCounts },
    per_run: runs,
    summary: { all_passed: tier1Passed }
  };

  await fs.writeFile(RESULTS_PATH, JSON.stringify(results, null, 2));

  console.log('');
  console.log(`${BOLD}═══════════════════════════════════════════════════${NC}`);
  if (tier1Passed) {
    console.log(`${BOLD}  ${GREEN}✓ Tier 1 passed — all deterministic-backed dimensions consistent.${NC}`);
    const variableCount = tier2Info.filter(t => !t.stable).length;
    if (variableCount > 0) {
      console.log(`${BOLD}  ${YELLOW}  Tier 2: ${variableCount} judgment-only dimensions variable (expected).${NC}`);
    }
  } else {
    console.log(`${BOLD}  ${RED}✗ Tier 1 failed — ${gateFail} deterministic-backed dimensions missing.${NC}`);
  }
  console.log(`${BOLD}  Results: ${RESULTS_PATH}${NC}`);
  console.log(`${BOLD}═══════════════════════════════════════════════════${NC}`);
  console.log('');

  process.exit(tier1Passed ? 0 : 1);
}

// ── Helpers ──

function formatTs(ts) {
  const m = Math.floor(ts / 60);
  const s = Math.floor(ts % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

async function callAPI(client, systemPrompt, content) {
  const delays = [2000, 4000, 8000];
  for (let attempt = 0; attempt <= 3; attempt++) {
    try {
      const response = await client.messages.create({
        model: MODEL,
        max_tokens: 4096,
        system: systemPrompt,
        messages: [{ role: 'user', content }]
      });
      return parseJson(response.content[0].text);
    } catch (err) {
      if (err.status === 429 && attempt < 3) { await sleep(delays[attempt]); continue; }
      console.error(` API error: ${err.message}`);
      return [];
    }
  }
  return [];
}

function parseJson(text) {
  const t = text.trim();
  try { const p = JSON.parse(t); return Array.isArray(p) ? p : [p]; } catch {}
  const cb = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (cb) try { const p = JSON.parse(cb[1].trim()); return Array.isArray(p) ? p : [p]; } catch {}
  const am = t.match(/\[[\s\S]*\]/);
  if (am) try { return JSON.parse(am[0]); } catch {}
  return [];
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

main().catch(err => { console.error(err); process.exit(1); });

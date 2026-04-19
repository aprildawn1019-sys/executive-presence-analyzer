#!/usr/bin/env node

/**
 * V2 PLANNING — NOT USED IN V1
 * Derives benchmark profiles from exemplar records.
 * Reads all JSON files from ./data/exemplars/
 * Writes ./data/exemplar-benchmarks.json
 */

import fs from 'fs/promises';
import path from 'path';

const EXEMPLARS_DIR = './data/exemplars';
const OUTPUT_PATH = './data/exemplar-benchmarks.json';

async function main() {
  let files;
  try {
    files = (await fs.readdir(EXEMPLARS_DIR)).filter(f => f.endsWith('.json'));
  } catch {
    console.error('No exemplar directory found at ./data/exemplars/');
    process.exit(1);
  }

  if (files.length === 0) {
    console.error('No exemplar records found.');
    process.exit(1);
  }

  const exemplars = [];
  for (const file of files) {
    const data = JSON.parse(await fs.readFile(path.join(EXEMPLARS_DIR, file), 'utf-8'));
    exemplars.push(data);
  }

  // Group by video_context
  const contexts = {};
  for (const ex of exemplars) {
    const ctx = ex.video_context || 'unknown';
    if (!contexts[ctx]) contexts[ctx] = [];
    contexts[ctx].push(ex);
  }

  const profiles = {};
  for (const [ctx, exList] of Object.entries(contexts)) {
    if (exList.length < 1) continue;

    if (exList.length < 2) {
      console.warn(`Warning: Context "${ctx}" has only ${exList.length} exemplar(s) — benchmarks may not be representative.`);
    }

    profiles[ctx] = {
      n_exemplars: exList.length,
      dimension_ranges: buildDimensionRanges(exList),
      metric_ranges: buildMetricRanges(exList)
    };
  }

  const benchmarks = {
    profiles,
    last_updated: new Date().toISOString().split('T')[0],
    total_exemplars: exemplars.length
  };

  await fs.writeFile(OUTPUT_PATH, JSON.stringify(benchmarks, null, 2));
  console.log(`Benchmarks written: ${OUTPUT_PATH}`);
  console.log(`Total exemplars: ${exemplars.length}`);
  for (const [ctx, profile] of Object.entries(profiles)) {
    console.log(`  ${ctx}: ${profile.n_exemplars} exemplars`);
  }
}

function buildDimensionRanges(exemplars) {
  const dimensions = [
    'conviction_language', 'hedging_language', 'filler_words',
    'vocal_pace', 'eye_contact', 'posture_dominance'
  ];

  const ranges = {};
  for (const dim of dimensions) {
    const scores = exemplars
      .map(ex => ex.dimension_scores?.[dim] || ex.pillar_scores?.[dim])
      .filter(s => s != null);

    if (scores.length > 0) {
      ranges[dim] = {
        low: Math.min(...scores),
        high: Math.max(...scores),
        median: median(scores)
      };
    }
  }
  return ranges;
}

function buildMetricRanges(exemplars) {
  const metricKeys = ['filler_rate_per_min', 'hedge_rate_per_min', 'baseline_wpm'];
  const ranges = {};

  for (const key of metricKeys) {
    const values = exemplars
      .map(ex => ex.metrics?.[key])
      .filter(v => v != null);

    if (values.length > 0) {
      ranges[key] = {
        low: Math.min(...values),
        high: Math.max(...values)
      };
    }
  }
  return ranges;
}

function median(arr) {
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

main().catch(err => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});

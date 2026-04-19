import fs from 'fs/promises';
import path from 'path';
import { FILLER_TOKENS, HEDGE_PHRASES, PASSIVE_PATTERNS, OWNING_PATTERNS, DISTANCING_PATTERNS, UPTALK_PATTERNS } from '../pass-one/signal-density.js';

export async function computeMetrics(session) {
  const transcript = session.transcript;
  const words = [];
  for (const seg of transcript.segments) {
    for (const w of seg.words) words.push(w);
  }

  const text = transcript.full_text.toLowerCase();
  const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 0);
  const totalSentences = sentences.length;
  const activeSeconds = transcript.target_speaker_active_seconds;
  const activeMinutes = activeSeconds / 60;
  const baselineWPM = session.baselineWPM || 150;
  const densityMap = session.densityMap || [];
  const silences = transcript.silences;
  const fillerCuts = session.fillerCuts || [];

  // ── Category 1 Metrics ──

  // Filler breakdown
  const fillerBreakdown = {};
  for (const cut of fillerCuts) {
    fillerBreakdown[cut.token] = (fillerBreakdown[cut.token] || 0) + 1;
  }
  const totalFillers = fillerCuts.length;

  // WPM stats
  const windowWPMs = densityMap.filter(w => w.wpm > 0).map(w => w.wpm);

  const unstrategicPauses = silences.filter(s => s.type === 'unstrategic');

  const cat1 = {
    filler_rate_per_min: round2(totalFillers / activeMinutes),
    filler_breakdown: fillerBreakdown,
    baseline_wpm: round2(baselineWPM),
    peak_wpm: windowWPMs.length > 0 ? round2(Math.max(...windowWPMs)) : null,
    stall_wpm: windowWPMs.length > 0 && Math.min(...windowWPMs) <= 100
      ? round2(Math.min(...windowWPMs)) : null,
    pace_variance: round2(stdDev(windowWPMs)),
    unstrategic_pause_count: unstrategicPauses.length,
    unstrategic_pause_avg_duration: unstrategicPauses.length > 0
      ? round2(unstrategicPauses.reduce((s, p) => s + p.duration, 0) / unstrategicPauses.length) : 0
  };

  // ��─ Category 2 Metrics ──

  // Hedge breakdown
  const hedgeBreakdown = {};
  let totalHedges = 0;
  for (const phrase of HEDGE_PHRASES) {
    if (phrase === 'just') continue; // handled separately
    const regex = new RegExp(`\\b${escapeRegex(phrase)}\\b`, 'gi');
    const matches = text.match(regex);
    if (matches) {
      hedgeBreakdown[phrase] = matches.length;
      totalHedges += matches.length;
    }
  }

  // Passive voice
  let passiveCount = 0;
  for (const p of PASSIVE_PATTERNS) {
    const matches = text.match(new RegExp(p.source, p.flags));
    passiveCount += matches ? matches.length : 0;
  }

  // Uptalk
  let uptalkCount = 0;
  for (const p of UPTALK_PATTERNS) {
    const matches = text.match(new RegExp(p.source, p.flags));
    uptalkCount += matches ? matches.length : 0;
  }

  // Over-qualification (simplified: sentences with 3+ subordinating conjunctions before main verb)
  const subordinators = ['although', 'because', 'since', 'while', 'whereas', 'if', 'unless', 'that', 'which', 'who'];
  let overQualifiedCount = 0;
  for (const sent of sentences) {
    const subCount = subordinators.filter(s => sent.includes(` ${s} `)).length;
    if (subCount >= 3) overQualifiedCount++;
  }

  // Conviction language
  let owningCount = 0;
  for (const p of OWNING_PATTERNS) {
    const matches = text.match(new RegExp(p.source, p.flags));
    owningCount += matches ? matches.length : 0;
  }
  let distancingCount = 0;
  for (const p of DISTANCING_PATTERNS) {
    const matches = text.match(new RegExp(p.source, p.flags));
    distancingCount += matches ? matches.length : 0;
  }

  const cat2 = {
    hedge_rate_per_min: round2(totalHedges / activeMinutes),
    hedge_breakdown: hedgeBreakdown,
    passive_voice_ratio: totalSentences > 0 ? round2(passiveCount / totalSentences) : 0,
    uptalk_ratio: totalSentences > 0 ? round2(uptalkCount / totalSentences) : 0,
    overqualification_ratio: totalSentences > 0 ? round2(overQualifiedCount / totalSentences) : 0,
    conviction_language_ratio: round2(owningCount / (owningCount + distancingCount + 1))
  };

  // ── Category 3 Metrics ──

  // Topic transitions (count windows with Jaccard distance triggers)
  const topicTransitions = densityMap.filter(w =>
    w.triggers.some(t => t.type === 'qa-transition')
  ).length;

  const strategicPauses = silences.filter(s => s.type === 'strategic');

  const cat3 = {
    topic_transition_count: topicTransitions,
    qa_transition_count: densityMap.filter(w => w.floor_rule_applied === 'qa_transition').length,
    recovery_moment_count: densityMap.filter(w => w.floor_rule_applied === 'recovery').length,
    strategic_pause_count: strategicPauses.length,
    strategic_pause_avg_duration: strategicPauses.length > 0
      ? round2(strategicPauses.reduce((s, p) => s + p.duration, 0) / strategicPauses.length) : 0,
    strategic_to_unstrategic_ratio: round2(
      strategicPauses.length / (strategicPauses.length + unstrategicPauses.length + 1)
    )
  };

  // ── Positive Signal Metrics ──

  const positiveSignals = session.positiveSignals || [];

  // Longest filler-free stretch
  let longestFillerFree = 0;
  let currentStretch = 0;
  let lastFillerEnd = words.length > 0 ? words[0].start : 0;
  const fillerStarts = new Set(fillerCuts.map(f => f.start));
  for (const w of words) {
    if (fillerStarts.has(w.start)) {
      const stretch = w.start - lastFillerEnd;
      longestFillerFree = Math.max(longestFillerFree, stretch);
      lastFillerEnd = w.end;
    }
  }
  // Check trailing stretch
  if (words.length > 0) {
    longestFillerFree = Math.max(longestFillerFree, words[words.length - 1].end - lastFillerEnd);
  }

  // Longest hedge-free stretch (simplified)
  let longestHedgeFree = activeSeconds; // default to full duration if no hedges

  const posMetrics = {
    declarative_ownership_rate: round2(owningCount / activeMinutes),
    longest_filler_free_stretch_seconds: round2(longestFillerFree),
    longest_hedge_free_stretch_seconds: round2(longestHedgeFree),
    conviction_spike_count: positiveSignals.filter(s => s.signal_type === 'conviction_spike').length,
    filler_free_transition_count: positiveSignals.filter(s => s.signal_type === 'filler_free_transition').length,
    strategic_pause_claim_combos: positiveSignals.filter(s => s.signal_type === 'strategic_pause_claim').length,
    strong_opening_detected: positiveSignals.some(s => s.signal_type === 'strong_opening'),
    strong_opening_timestamp: positiveSignals.find(s => s.signal_type === 'strong_opening')?.start || null,
    strong_qa_response_count: positiveSignals.filter(s => s.signal_type === 'strong_qa_response').length,
    strong_recovery_count: positiveSignals.filter(s => s.signal_type === 'strong_recovery').length
  };

  // ── Density Distribution ──

  const histogram = new Array(10).fill(0);
  for (const win of densityMap) {
    const bucket = Math.min(Math.floor(win.composite_score * 10), 9);
    histogram[bucket]++;
  }

  const density = {
    window_score_histogram: histogram,
    selected_window_signal_drivers: {}
  };
  // Populate signal drivers for selected windows
  const selectedDeficit = session.selectedWindows?.deficit || [];
  for (const sel of selectedDeficit) {
    const key = `${sel.start}-${sel.end}`;
    density.selected_window_signal_drivers[key] = sel.signal_breakdown;
  }

  // ── Assemble metrics ──

  session.metrics = {
    cat1_disfluency: cat1,
    cat2_authority: cat2,
    cat3_structural: cat3,
    positive_signals: posMetrics,
    visual_placeholders: {},
    density_distribution: density
  };

  // Write analysis.json
  const analysisPath = path.join(session.tmpDir, 'analysis.json');
  const analysis = {
    session_id: session.sessionId,
    speaker_baseline_wpm: baselineWPM,
    selected_windows: session.selectedWindows,
    trigger_map: session.triggerMap,
    filler_cuts: session.fillerCuts,
    metrics: session.metrics,
    full_text: transcript.full_text
  };

  await fs.writeFile(analysisPath, JSON.stringify(analysis, null, 2));
  session.analysis = analysis;

  if (session.verbose) {
    console.log(`[EP] Metrics computed. Fillers: ${totalFillers} (${cat1.filler_rate_per_min}/min), Hedges: ${totalHedges} (${cat2.hedge_rate_per_min}/min)`);
    console.log(`[EP] Conviction ratio: ${cat2.conviction_language_ratio}, Strategic pauses: ${cat3.strategic_pause_count}`);
    console.log(`[EP] Analysis written to: ${analysisPath}`);
  }
}

function stdDev(arr) {
  if (arr.length === 0) return 0;
  const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
  const variance = arr.reduce((sum, x) => sum + (x - mean) ** 2, 0) / arr.length;
  return Math.sqrt(variance);
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

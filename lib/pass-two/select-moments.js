import fs from 'fs/promises';
import path from 'path';

export async function selectMoments(session) {
  const windows = session.densityMap;
  const budget = session.budget; // seconds
  const totalDuration = session.transcript.target_speaker_active_seconds;

  const selected = [];

  // 1. Lock opening 90s
  const openingEnd = Math.min(90, totalDuration);
  selected.push({
    start: 0,
    end: openingEnd,
    composite_score: 0,
    signal_breakdown: {},
    selection_rationale: 'Opening segment — always analyzed',
    floor_rule_applied: null,
    reason: 'opening_lock'
  });

  // 2. Lock closing 90s
  const closingStart = Math.max(totalDuration - 90, openingEnd);
  if (closingStart > openingEnd) {
    selected.push({
      start: closingStart,
      end: totalDuration,
      composite_score: 0,
      signal_breakdown: {},
      selection_rationale: 'Closing segment — always analyzed',
      floor_rule_applied: null,
      reason: 'closing_lock'
    });
  }

  // 3. Lock Q&A transitions and recovery moments
  for (const win of windows) {
    if (win.floor_rule_applied === 'qa_transition' || win.floor_rule_applied === 'recovery') {
      if (!overlaps(selected, win)) {
        selected.push({
          ...pickWindowFields(win),
          reason: 'structural_floor'
        });
      }
    }
  }

  // 4. Lock hedge rate floor rule windows
  for (const win of windows) {
    if (win.floor_rule_applied === 'hedge_rate') {
      if (!overlaps(selected, win)) {
        selected.push({
          ...pickWindowFields(win),
          reason: 'hedge_floor'
        });
      }
    }
  }

  // 5. Fill remaining budget from highest composite score
  const remaining = windows
    .filter(w => !overlaps(selected, w))
    .sort((a, b) => b.composite_score - a.composite_score);

  for (const win of remaining) {
    if (totalSelectedDuration(selected) >= budget) break;

    // Spacing rule: minimum 60s gap between selected windows
    if (hasAdjacentSelection(selected, win, 60)) continue;

    selected.push({
      ...pickWindowFields(win),
      reason: 'score_ranked'
    });
  }

  // 6. Diversity check: at least one from each top-quartile category
  ensureCategoryDiversity(selected, windows);

  // Build positive windows from positive signals
  const positiveWindows = (session.positiveSignals || []).map(ps => ({
    start: ps.start,
    end: ps.end,
    positive_composite_score: ps.positive_composite_score || ps.score,
    signal_breakdown: { category: ps.category, signal_type: ps.signal_type },
    selection_rationale: ps.rationale
  }));

  // Build locked array
  const locked = selected.filter(s => s.reason && s.reason.includes('lock')).map(s => ({
    start: s.start,
    end: s.end,
    reason: s.reason
  }));

  // Build deficit array (non-locked)
  const deficit = selected.filter(s => !s.reason?.includes('lock')).map(s => ({
    start: s.start,
    end: s.end,
    composite_score: s.composite_score,
    signal_breakdown: s.signal_breakdown,
    selection_rationale: s.selection_rationale,
    floor_rule_applied: s.floor_rule_applied
  }));

  // Add locked windows to deficit too (they need analysis)
  for (const l of locked) {
    const matchingWin = windows.find(w => w.start >= l.start && w.end <= l.end + 30);
    if (matchingWin) {
      deficit.push({
        start: l.start,
        end: l.end,
        composite_score: matchingWin.composite_score,
        signal_breakdown: matchingWin.signal_breakdown,
        selection_rationale: `Locked: ${l.reason}`,
        floor_rule_applied: matchingWin.floor_rule_applied
      });
    }
  }

  session.selectedWindows = {
    deficit,
    positive: positiveWindows,
    locked
  };

  // Filter trigger map to only include triggers within selected windows
  const allSelectedRanges = [...deficit, ...positiveWindows, ...locked];
  session.triggerMap = (session.triggerMap || []).filter(t => {
    return allSelectedRanges.some(r => t.timestamp >= r.start && t.timestamp <= r.end);
  });

  // Add positive signal triggers
  for (const ps of session.positiveSignals || []) {
    for (const t of ps.triggers || []) {
      session.triggerMap.push(t);
    }
  }

  // Sort trigger map by timestamp
  session.triggerMap.sort((a, b) => a.timestamp - b.timestamp);

  if (session.verbose) {
    console.log(`[EP] Selected: ${deficit.length} deficit, ${positiveWindows.length} positive, ${locked.length} locked`);
    console.log(`[EP] Total selected duration: ${(totalSelectedDuration(selected) / 60).toFixed(1)} min (budget: ${(budget / 60).toFixed(0)} min)`);
    console.log(`[EP] Trigger map entries: ${session.triggerMap.length}`);
  }
}

function pickWindowFields(win) {
  return {
    start: win.start,
    end: win.end,
    composite_score: win.composite_score,
    signal_breakdown: win.signal_breakdown,
    selection_rationale: buildRationale(win),
    floor_rule_applied: win.floor_rule_applied
  };
}

function buildRationale(win) {
  const parts = [];
  if (win.hedgeRate > 2.0) parts.push(`High hedge density (${win.hedgeRate.toFixed(1)}/min)`);
  if (win.fillerRate > 3.0) parts.push(`High filler rate (${win.fillerRate.toFixed(1)}/min)`);
  if (win.floor_rule_applied === 'qa_transition') parts.push('Q&A transition');
  if (win.floor_rule_applied === 'recovery') parts.push('Recovery moment');
  if (parts.length === 0) parts.push(`Composite score: ${win.composite_score.toFixed(2)}`);
  return parts.join('; ');
}

function overlaps(selected, candidate) {
  return selected.some(s => candidate.start < s.end && candidate.end > s.start);
}

function totalSelectedDuration(selected) {
  return selected.reduce((sum, s) => sum + (s.end - s.start), 0);
}

function hasAdjacentSelection(selected, candidate, minGap) {
  return selected.some(s => {
    const gap = Math.min(Math.abs(candidate.start - s.end), Math.abs(s.start - candidate.end));
    return gap < minGap;
  });
}

function ensureCategoryDiversity(selected, windows) {
  // Check that at least one window from each category's top quartile is present
  const categories = ['cat1_disfluency', 'cat2_authority', 'cat3_structural'];

  for (const cat of categories) {
    const sorted = [...windows].sort((a, b) => b[cat] - a[cat]);
    const topQuartile = sorted.slice(0, Math.max(1, Math.floor(sorted.length / 4)));
    const hasRepresentative = topQuartile.some(tq =>
      selected.some(s => s.start === tq.start && s.end === tq.end)
    );

    if (!hasRepresentative && topQuartile.length > 0) {
      const candidate = topQuartile.find(tq => !overlaps(selected, tq));
      if (candidate) {
        selected.push({
          ...pickWindowFields(candidate),
          reason: `diversity_${cat}`
        });
      }
    }
  }
}

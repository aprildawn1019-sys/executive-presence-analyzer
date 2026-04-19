import { FILLER_TOKENS, HEDGE_PHRASES, OWNING_PATTERNS, PASSIVE_PATTERNS } from './signal-density.js';

export async function scanPositiveSignals(session) {
  const transcript = session.transcript;
  const words = [];
  for (const seg of transcript.segments) {
    for (const w of seg.words) words.push(w);
  }

  const text = transcript.full_text.toLowerCase();
  const sentences = splitIntoSentences(words);
  const baselineWPM = session.baselineWPM || 150;

  const positiveWindows = [];

  // ── Category A: Verbal Authority (45%) ──

  // Declarative ownership clusters (3+ consecutive owning sentences with zero hedges/passives)
  const clusters = detectDeclarativeClusters(sentences);
  for (const cluster of clusters) {
    positiveWindows.push({
      start: cluster.start,
      end: cluster.end,
      category: 'A',
      signal_type: 'declarative_cluster',
      score: cluster.score,
      rationale: `${cluster.length} consecutive declarative sentences with ownership language`,
      triggers: [{ timestamp: round3(cluster.start), type: 'declarative-cluster', token: null }]
    });
  }

  // Conviction spikes (top 5 highest-conviction single sentences)
  const spikes = detectConvictionSpikes(sentences);
  for (const spike of spikes.slice(0, 5)) {
    // Don't duplicate if already in a cluster
    const inCluster = clusters.some(c => spike.start >= c.start && spike.end <= c.end);
    if (!inCluster) {
      positiveWindows.push({
        start: spike.start,
        end: spike.end,
        category: 'A',
        signal_type: 'conviction_spike',
        score: spike.score,
        rationale: 'Declarative + first-person ownership + specific claim',
        triggers: []
      });
    }
  }

  // Filler-free transitions
  const transitions = detectFillerFreeTransitions(words, sentences);
  for (const t of transitions) {
    positiveWindows.push({
      start: t.start,
      end: t.end,
      category: 'A',
      signal_type: 'filler_free_transition',
      score: t.score,
      rationale: 'Topic transition with zero fillers in following 3 sentences',
      triggers: []
    });
  }

  // ── Category B: Vocal and Physical Delivery (35%) ──

  // Controlled pace windows
  const controlledPace = detectControlledPaceWindows(words, baselineWPM);
  for (const cp of controlledPace) {
    positiveWindows.push({
      start: cp.start,
      end: cp.end,
      category: 'B',
      signal_type: 'controlled_pace',
      score: cp.score,
      rationale: `WPM within 10% of baseline (${baselineWPM.toFixed(0)}) with zero fillers`,
      triggers: []
    });
  }

  // Strategic pause + claim combinations
  const pauseClaims = detectPauseClaimCombos(words, transcript.silences);
  for (const pc of pauseClaims) {
    positiveWindows.push({
      start: pc.start,
      end: pc.end,
      category: 'B',
      signal_type: 'strategic_pause_claim',
      score: 0.8,
      rationale: 'Strategic pause followed by ownership claim',
      triggers: [{ timestamp: round3(pc.start), type: 'strategic-pause-claim', token: null }]
    });
  }

  // Pace-for-emphasis moments
  const paceEmphasis = detectPaceForEmphasis(words, sentences, baselineWPM);
  for (const pe of paceEmphasis) {
    positiveWindows.push({
      start: pe.start,
      end: pe.end,
      category: 'B',
      signal_type: 'pace_for_emphasis',
      score: 0.7,
      rationale: '15-20% WPM drop on ownership claim sentence',
      triggers: []
    });
  }

  // ── Category C: Structural Strength (20%) ──

  // Strong openings
  const strongOpenings = detectStrongOpenings(sentences);
  for (const so of strongOpenings) {
    positiveWindows.push({
      start: so.start,
      end: so.end,
      category: 'C',
      signal_type: 'strong_opening',
      score: 0.9,
      rationale: 'Opening with zero fillers, zero hedges, and ownership language',
      triggers: []
    });
  }

  // Strong Q&A responses
  const strongQA = detectStrongQAResponses(words, transcript.silences);
  for (const qa of strongQA) {
    positiveWindows.push({
      start: qa.start,
      end: qa.end,
      category: 'C',
      signal_type: 'strong_qa_response',
      score: 0.85,
      rationale: 'Q&A response: quick start, declarative, filler-free',
      triggers: []
    });
  }

  // Strong recoveries
  const strongRecoveries = detectStrongRecoveries(words, transcript.silences);
  for (const sr of strongRecoveries) {
    positiveWindows.push({
      start: sr.start,
      end: sr.end,
      category: 'C',
      signal_type: 'strong_recovery',
      score: 0.8,
      rationale: 'Recovery from >3s pause: no filler, no hedge, declarative',
      triggers: []
    });
  }

  // ── Composite scoring and selection ──

  for (const win of positiveWindows) {
    const catWeights = { A: 0.45, B: 0.35, C: 0.20 };
    win.positive_composite_score = round3(win.score * (catWeights[win.category] || 0.33));
  }

  // Sort by composite score, select top 5 with diversity
  const selected = selectPositiveWindows(positiveWindows, session.densityMap || []);

  session.positiveSignals = selected;

  if (session.verbose) {
    console.log(`[EP] Positive signals: ${positiveWindows.length} candidates, ${selected.length} selected`);
    const cats = new Set(selected.map(s => s.category));
    console.log(`[EP] Categories represented: ${[...cats].join(', ')}`);
  }
}

// ── Detection Functions ────────────────────────────────────

function detectDeclarativeClusters(sentences) {
  const clusters = [];
  let streak = [];

  for (const sent of sentences) {
    const hasOwning = matchesAnyPattern(sent.text, OWNING_PATTERNS);
    const hasHedge = HEDGE_PHRASES.some(h => sent.text.toLowerCase().includes(h));
    const hasPassive = matchesAnyPattern(sent.text, PASSIVE_PATTERNS);

    if (hasOwning && !hasHedge && !hasPassive) {
      streak.push(sent);
    } else {
      if (streak.length >= 3) {
        const convictionDensity = streak.length / (streak[streak.length - 1].end - streak[0].start);
        clusters.push({
          start: streak[0].start,
          end: streak[streak.length - 1].end,
          length: streak.length,
          score: Math.min(streak.length * convictionDensity * 0.5, 1.0)
        });
      }
      streak = [];
    }
  }
  // Check trailing streak
  if (streak.length >= 3) {
    const convictionDensity = streak.length / Math.max(streak[streak.length - 1].end - streak[0].start, 1);
    clusters.push({
      start: streak[0].start,
      end: streak[streak.length - 1].end,
      length: streak.length,
      score: Math.min(streak.length * convictionDensity * 0.5, 1.0)
    });
  }

  return clusters;
}

function detectConvictionSpikes(sentences) {
  const spikes = [];
  for (const sent of sentences) {
    const hasOwning = matchesAnyPattern(sent.text, OWNING_PATTERNS);
    const hasFirstPerson = /\b(i|we|my|our)\b/i.test(sent.text);
    const isDeclarative = !sent.text.trim().endsWith('?');

    if (hasOwning && hasFirstPerson && isDeclarative) {
      // Score based on number of owning patterns matched
      let matchCount = 0;
      for (const p of OWNING_PATTERNS) {
        if (new RegExp(p.source, p.flags).test(sent.text)) matchCount++;
      }
      spikes.push({
        start: sent.start,
        end: sent.end,
        score: Math.min(matchCount * 0.3 + 0.4, 1.0),
        text: sent.text
      });
    }
  }
  return spikes.sort((a, b) => b.score - a.score);
}

function detectFillerFreeTransitions(words, sentences) {
  const results = [];
  // Simplified topic transition: look for sentence starts after longer pauses
  for (let i = 1; i < sentences.length - 2; i++) {
    const gap = sentences[i].start - sentences[i - 1].end;
    if (gap > 1.5) {
      // Check next 3 sentences for fillers
      const nextThree = sentences.slice(i, i + 3);
      const hasFillers = nextThree.some(s => {
        return FILLER_TOKENS.some(f => {
          const lower = s.text.toLowerCase();
          return lower.includes(` ${f} `) || lower.startsWith(`${f} `) || lower.endsWith(` ${f}`);
        });
      });
      if (!hasFillers) {
        results.push({
          start: sentences[i].start,
          end: nextThree[nextThree.length - 1].end,
          score: 0.75
        });
      }
    }
  }
  return results;
}

function detectControlledPaceWindows(words, baselineWPM) {
  const results = [];
  const windowSize = 30; // seconds
  const step = 15;

  if (words.length === 0) return results;

  const startTime = words[0].start;
  const endTime = words[words.length - 1].end;

  for (let winStart = startTime; winStart < endTime - 10; winStart += step) {
    const winEnd = winStart + windowSize;
    const winWords = words.filter(w => w.start >= winStart && w.end <= winEnd);
    if (winWords.length < 10) continue;

    const duration = (winEnd - winStart) / 60;
    const wpm = winWords.length / duration;
    const deviation = Math.abs(wpm - baselineWPM) / baselineWPM;

    if (deviation <= 0.10) {
      // Check for zero fillers
      const hasFillers = winWords.some(w => {
        const token = w.word.toLowerCase().replace(/[.,!?]/g, '');
        return ['um', 'uh'].includes(token);
      });
      if (!hasFillers) {
        results.push({
          start: winStart,
          end: winEnd,
          score: Math.min((winEnd - winStart) / 30, 1.0)
        });
      }
    }
  }
  return results;
}

function detectPauseClaimCombos(words, silences) {
  const results = [];
  const strategicPauses = silences.filter(s => s.type === 'strategic' && s.duration > 1.5);

  for (const pause of strategicPauses) {
    // Find words immediately after the pause
    const afterWords = words.filter(w => w.start >= pause.end && w.start < pause.end + 10);
    if (afterWords.length === 0) continue;

    // Get first sentence after pause
    const sentenceEnd = afterWords.findIndex(w => /[.!?]$/.test(w.word));
    const sentWords = sentenceEnd >= 0 ? afterWords.slice(0, sentenceEnd + 1) : afterWords.slice(0, 15);
    const sentText = sentWords.map(w => w.word).join(' ');

    if (matchesAnyPattern(sentText, OWNING_PATTERNS)) {
      results.push({
        start: pause.start,
        end: sentWords[sentWords.length - 1].end
      });
    }
  }
  return results;
}

function detectPaceForEmphasis(words, sentences, baselineWPM) {
  const results = [];
  for (const sent of sentences) {
    if (!matchesAnyPattern(sent.text, OWNING_PATTERNS)) continue;

    const sentWords = sent.words;
    if (sentWords.length < 5) continue;

    const duration = (sent.end - sent.start) / 60;
    if (duration <= 0) continue;
    const sentWPM = sentWords.length / duration;
    const dropPct = (baselineWPM - sentWPM) / baselineWPM;

    if (dropPct >= 0.15 && dropPct <= 0.25) {
      results.push({ start: sent.start, end: sent.end });
    }
  }
  return results;
}

function detectStrongOpenings(sentences) {
  const results = [];
  if (sentences.length < 3) return results;

  const first3 = sentences.slice(0, 3);
  const hasFillers = first3.some(s =>
    FILLER_TOKENS.some(f => s.text.toLowerCase().includes(f))
  );
  const hasHedges = first3.some(s =>
    HEDGE_PHRASES.some(h => s.text.toLowerCase().includes(h))
  );
  const hasOwning = first3.some(s => matchesAnyPattern(s.text, OWNING_PATTERNS));

  if (!hasFillers && !hasHedges && hasOwning) {
    results.push({
      start: first3[0].start,
      end: first3[first3.length - 1].end
    });
  }

  return results;
}

function detectStrongQAResponses(words, silences) {
  const results = [];
  // Q&A: silence > 2s from between turns, then response
  const qaSilences = silences.filter(s => s.duration > 2.0 && s.context === 'between_target_turns');

  for (const pause of qaSilences) {
    const responseWords = words.filter(w => w.start >= pause.end && w.start < pause.end + 20);
    if (responseWords.length === 0) continue;

    // Response within 2s
    if (responseWords[0].start - pause.end > 2.0) continue;

    // First sentence is declarative
    const sentEnd = responseWords.findIndex(w => /[.!?]$/.test(w.word));
    const firstSent = sentEnd >= 0 ? responseWords.slice(0, sentEnd + 1) : responseWords.slice(0, 10);
    const sentText = firstSent.map(w => w.word).join(' ');

    if (sentText.endsWith('?')) continue; // Not declarative

    // Zero fillers in first 30 words
    const first30 = responseWords.slice(0, 30);
    const hasFillers = first30.some(w => {
      const token = w.word.toLowerCase().replace(/[.,!?]/g, '');
      return ['um', 'uh'].includes(token);
    });

    if (!hasFillers) {
      results.push({
        start: responseWords[0].start,
        end: first30[first30.length - 1].end
      });
    }
  }
  return results;
}

function detectStrongRecoveries(words, silences) {
  const results = [];
  const longPauses = silences.filter(s => s.duration > 3.0);

  for (const pause of longPauses) {
    const resumptionWords = words.filter(w => w.start >= pause.end && w.start < pause.end + 10);
    if (resumptionWords.length === 0) continue;

    const sentEnd = resumptionWords.findIndex(w => /[.!?]$/.test(w.word));
    const firstSent = sentEnd >= 0 ? resumptionWords.slice(0, sentEnd + 1) : resumptionWords.slice(0, 10);
    const sentText = firstSent.map(w => w.word).join(' ');

    const hasFiller = FILLER_TOKENS.some(f => sentText.toLowerCase().includes(f));
    const hasHedge = HEDGE_PHRASES.some(h => sentText.toLowerCase().includes(h));
    const isDeclarative = !sentText.trim().endsWith('?');

    if (!hasFiller && !hasHedge && isDeclarative) {
      results.push({
        start: resumptionWords[0].start,
        end: firstSent[firstSent.length - 1].end
      });
    }
  }
  return results;
}

// ── Selection ──────────────────────────────────────────────

function selectPositiveWindows(candidates, deficitWindows) {
  // Remove candidates overlapping deficit windows
  const deficitRanges = deficitWindows
    .filter(w => w.composite_score > 0.5) // top deficit windows
    .map(w => ({ start: w.start, end: w.end }));

  let filtered = candidates.filter(c => {
    return !deficitRanges.some(d => c.start < d.end && c.end > d.start);
  });

  // Sort by score descending
  filtered.sort((a, b) => b.positive_composite_score - a.positive_composite_score);

  const selected = [];
  const usedCategories = new Set();

  for (const candidate of filtered) {
    if (selected.length >= 5) break;

    // Check overlap with already selected
    const overlaps = selected.some(s => candidate.start < s.end && candidate.end > s.start);
    if (overlaps) continue;

    selected.push(candidate);
    usedCategories.add(candidate.category);
  }

  // Diversity check: need at least 2 categories
  if (usedCategories.size < 2 && filtered.length > selected.length) {
    const missingCats = ['A', 'B', 'C'].filter(c => !usedCategories.has(c));
    for (const cat of missingCats) {
      if (selected.length >= 5) break;
      const catCandidate = filtered.find(c =>
        c.category === cat && !selected.some(s => c.start < s.end && c.end > s.start)
      );
      if (catCandidate) {
        selected.push(catCandidate);
        usedCategories.add(cat);
      }
    }
  }

  return selected;
}

// ── Utility ────────────────────────────────────────────────

function splitIntoSentences(words) {
  const sentences = [];
  let current = [];

  for (const word of words) {
    current.push(word);
    if (/[.!?]$/.test(word.word) && current.length > 0) {
      sentences.push({
        text: current.map(w => w.word).join(' '),
        words: current,
        start: current[0].start,
        end: current[current.length - 1].end
      });
      current = [];
    }
  }
  // Trailing words without sentence ender
  if (current.length > 0) {
    sentences.push({
      text: current.map(w => w.word).join(' '),
      words: current,
      start: current[0].start,
      end: current[current.length - 1].end
    });
  }

  return sentences;
}

function matchesAnyPattern(text, patterns) {
  for (const p of patterns) {
    if (new RegExp(p.source, p.flags).test(text)) return true;
  }
  return false;
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

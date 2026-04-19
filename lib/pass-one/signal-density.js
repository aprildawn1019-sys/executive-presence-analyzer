export async function computeSignalDensity(session) {
  const transcript = session.transcript;
  const words = [];
  for (const seg of transcript.segments) {
    for (const w of seg.words) {
      words.push(w);
    }
  }

  // Build 30s sliding windows with 15s step over target speaker active time
  const windows = buildWindows(words, transcript.silences);

  // First pass: score all windows (baseline WPM not yet known, use placeholder)
  for (const win of windows) {
    scoreWindowPass1(win, transcript.silences);
  }

  // Topic opening detection: Jaccard trigram distance between adjacent windows
  computeTopicOpenings(windows);

  // Compute baseline WPM from low-density windows
  const baselineWPM = computeBaselineWPM(windows);
  session.baselineWPM = baselineWPM;

  // Second pass: rescore with real baseline (and recalc cat3 with topic openings)
  for (const win of windows) {
    rescoreWithBaseline(win, baselineWPM);
  }

  // Build filler_cuts from FULL transcript (not just windows)
  const fillerCuts = buildFillerCuts(words);

  // Build trigger map from all windows
  const triggerMap = [];
  for (const win of windows) {
    for (const trigger of win.triggers) {
      triggerMap.push(trigger);
    }
  }

  session.densityMap = windows;
  session.fillerCuts = fillerCuts;
  session.triggerMap = triggerMap;
  session.baselineWPM = baselineWPM;

  if (session.verbose) {
    const scores = windows.map(w => w.composite_score);
    console.log(`[EP] Density map: ${windows.length} windows`);
    console.log(`[EP] Composite scores: min=${Math.min(...scores).toFixed(2)}, max=${Math.max(...scores).toFixed(2)}, mean=${(scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(2)}`);
    console.log(`[EP] Baseline WPM: ${baselineWPM.toFixed(1)}`);
    console.log(`[EP] Filler cuts: ${fillerCuts.length}`);

    // Flat distribution warning
    const range = Math.max(...scores) - Math.min(...scores);
    if (range < 0.1 && windows.length > 3) {
      console.warn('[EP] Warning: Abnormally flat score distribution — all windows within 0.1 of each other.');
    }
  }
}

// ── Token Lists ────────────────────────────────────────────

const FILLER_TOKENS = ['um', 'uh', 'like', 'so', 'you know', 'right', 'basically', 'literally', 'actually'];

const HEDGE_PHRASES = [
  'i think', 'i believe', "i'm not sure", 'maybe', 'perhaps',
  'sort of', 'kind of', 'a little bit', 'just',
  'i was just going to say', 'if that makes sense', 'does that make sense',
  'hopefully', 'i guess', 'probably', 'it might be',
  'i would say', 'i feel like', 'i mean'
];

const PASSIVE_PATTERNS = [
  /\b(was|were|is|are|been|being)\s+\w+ed\b/gi,
  /\bit was decided\b/gi,
  /\bit has been\b/gi,
  /\bhas been\b/gi
];

const OWNING_PATTERNS = [
  /\bi decided\b/gi, /\bwe (will|need|should)\b/gi,
  /\bthe answer is\b/gi, /\bmy recommendation is\b/gi,
  /\bhere's what i('d| would)\b/gi, /\bi'm confident\b/gi,
  /\bwe're going to\b/gi, /\bthe data shows\b/gi
];

const DISTANCING_PATTERNS = [
  /\bone could argue\b/gi, /\bthere's a case to be made\b/gi,
  /\bsome might say\b/gi, /\bit could be argued\b/gi,
  /\bsome would say\b/gi
];

const UPTALK_PATTERNS = [
  /\bright\?/gi, /\bokay\?/gi, /\byou know\?/gi,
  /\bdoes that make sense\?/gi, /\bwould that work\?/gi
];

const QA_MARKERS = [
  /\bgreat question\b/gi, /\bthat's a good (point|question)\b/gi,
  /\bso you're asking\b/gi, /\bto answer (that|your question)\b/gi,
  /\bthe (short|honest|real) answer is\b/gi
];

// Export for reuse by positive-signal-scan
export { FILLER_TOKENS, HEDGE_PHRASES, PASSIVE_PATTERNS, OWNING_PATTERNS, DISTANCING_PATTERNS, UPTALK_PATTERNS, QA_MARKERS };

// ── Topic Opening Detection ────────────────────────────────

function computeTopicOpenings(windows) {
  // Jaccard trigram distance between adjacent windows
  // Distance > 0.6 = topic transition; first 3 sentences after = topic opening
  for (let i = 1; i < windows.length; i++) {
    const prevTrigrams = extractTrigrams(windows[i - 1].text);
    const currTrigrams = extractTrigrams(windows[i].text);
    const distance = jaccardDistance(prevTrigrams, currTrigrams);
    if (distance > 0.6) {
      windows[i].topicOpeningScore = 1.0;
    }
  }
}

function extractTrigrams(text) {
  const words = text.toLowerCase().replace(/[^a-z\s]/g, '').split(/\s+/).filter(Boolean);
  const trigrams = new Set();
  for (let i = 0; i < words.length - 2; i++) {
    trigrams.add(`${words[i]} ${words[i + 1]} ${words[i + 2]}`);
  }
  return trigrams;
}

function jaccardDistance(setA, setB) {
  if (setA.size === 0 && setB.size === 0) return 0;
  const union = new Set([...setA, ...setB]);
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection++;
  }
  return 1 - (intersection / union.size);
}

// ── Window Construction ────────────────────────────────────

function buildWindows(words, silences) {
  if (words.length === 0) return [];

  const startTime = words[0].start;
  const endTime = words[words.length - 1].end;
  const windows = [];

  for (let winStart = startTime; winStart < endTime - 10; winStart += 15) {
    const winEnd = winStart + 30;
    const winWords = words.filter(w => w.start >= winStart && w.end <= winEnd);

    if (winWords.length < 10) continue;

    const winSilences = silences.filter(s => s.start >= winStart && s.end <= winEnd);

    windows.push({
      start: round3(winStart),
      end: round3(Math.min(winEnd, endTime)),
      words: winWords,
      silences: winSilences,
      text: winWords.map(w => w.word).join(' '),
      triggers: [],
      floor_rule_applied: null,
      // Scores filled by scoring passes
      cat1_disfluency: 0,
      cat2_authority: 0,
      cat3_structural: 0,
      composite_score: 0,
      signal_breakdown: {},
      wpm: 0
    });
  }

  return windows;
}

// ── Scoring Pass 1 (no baseline yet) ──────────────────────

function scoreWindowPass1(win, allSilences) {
  const text = win.text.toLowerCase();
  const sentences = splitSentences(text);
  const activeSpeakingSeconds = computeActiveSpeaking(win);
  const minutesActive = activeSpeakingSeconds / 60;

  // ── Category 1: Verbal Disfluency ──

  // Filler detection
  const fillerResults = detectFillers(win.words);
  const fillerCount = fillerResults.length;
  const fillerRate = minutesActive > 0 ? fillerCount / minutesActive : 0;
  const fillerScore = Math.min(fillerRate / 5, 1.0); // 5/min = max score

  for (const f of fillerResults) {
    win.triggers.push({ timestamp: round3(f.start), type: 'filler', token: f.token });
  }

  // WPM (baseline comparison deferred to pass 2)
  const wpm = minutesActive > 0 ? win.words.length / minutesActive : 0;
  win.wpm = wpm;

  // Unstrategic pauses
  const unstrategicPauses = win.silences.filter(s => s.type === 'unstrategic');
  const unstrategicPauseScore = Math.min(unstrategicPauses.length / 5, 1.0);

  win.fillerCount = fillerCount;
  win.fillerRate = fillerRate;
  win.fillerScore = fillerScore;
  win.unstrategicPauseScore = unstrategicPauseScore;

  // ── Category 2: Verbal Authority ──

  // Hedge detection
  const hedgeResults = detectHedges(text, win.words);
  const hedgeCount = hedgeResults.length;
  const hedgeRate = minutesActive > 0 ? hedgeCount / minutesActive : 0;
  const hedgeScore = Math.min(hedgeRate / 4, 1.0); // 4/min = max

  for (const h of hedgeResults) {
    win.triggers.push({ timestamp: round3(h.start), type: 'hedge', token: h.token });
  }

  // Floor rule: hedge rate > 2.0/min
  if (hedgeRate > 2.0) {
    win.floor_rule_applied = 'hedge_rate';
  }

  // Passive voice
  let passiveCount = 0;
  for (const pattern of PASSIVE_PATTERNS) {
    const matches = text.match(new RegExp(pattern.source, pattern.flags));
    passiveCount += matches ? matches.length : 0;
  }
  const passiveScore = sentences.length > 0 ? Math.min(passiveCount / sentences.length, 1.0) : 0;

  // Uptalk
  let uptalkCount = 0;
  for (const pattern of UPTALK_PATTERNS) {
    const matches = text.match(new RegExp(pattern.source, pattern.flags));
    uptalkCount += matches ? matches.length : 0;
  }
  // Also count question-ending sentences
  uptalkCount += sentences.filter(s => s.trim().endsWith('?')).length;
  const uptalkScore = sentences.length > 0 ? Math.min(uptalkCount / sentences.length, 1.0) : 0;

  // Conviction language
  let owningCount = 0;
  for (const pattern of OWNING_PATTERNS) {
    const matches = text.match(new RegExp(pattern.source, pattern.flags));
    owningCount += matches ? matches.length : 0;
  }
  let distancingCount = 0;
  for (const pattern of DISTANCING_PATTERNS) {
    const matches = text.match(new RegExp(pattern.source, pattern.flags));
    distancingCount += matches ? matches.length : 0;
  }
  const convictionAbsenceScore = distancingCount / (owningCount + distancingCount + 1);

  // Cat2 composite (uptalk contributes to passive bucket per spec)
  const combinedPassiveScore = (passiveScore + uptalkScore) / 2;
  const cat2 = (hedgeScore * 0.40) + (combinedPassiveScore * 0.35) + (convictionAbsenceScore * 0.25);

  win.hedgeCount = hedgeCount;
  win.hedgeRate = hedgeRate;
  win.cat2_authority = cat2;

  // ── Category 3: Structural Importance ──

  // Q&A transition
  let qaDetected = false;
  for (const pattern of QA_MARKERS) {
    if (new RegExp(pattern.source, pattern.flags).test(text)) {
      qaDetected = true;
      break;
    }
  }
  // Also check for >2s silence before speech resumption
  const preSilence = allSilences.find(s =>
    s.duration > 2.0 && s.end >= win.start && s.end <= win.end && s.context === 'between_target_turns'
  );
  if (preSilence) qaDetected = true;

  if (qaDetected) {
    win.floor_rule_applied = win.floor_rule_applied || 'qa_transition';
    const qaWord = win.words.find(w => w.start >= (preSilence?.end || win.start));
    if (qaWord) {
      win.triggers.push({ timestamp: round3(qaWord.start), type: 'qa-transition', token: null });
    }
  }

  const qaScore = qaDetected ? 1.0 : 0.0;

  // Recovery moment (silence > 3s followed by speech)
  const recoveries = allSilences.filter(s =>
    s.duration > 3.0 && s.end >= win.start && s.end <= win.end
  );
  const recoveryDetected = recoveries.length > 0;
  if (recoveryDetected) {
    win.floor_rule_applied = win.floor_rule_applied || 'recovery';
    for (const rec of recoveries) {
      win.triggers.push({ timestamp: round3(rec.end), type: 'recovery', token: null });
    }
  }
  const recoveryScore = recoveryDetected ? 1.0 : 0.0;

  // Strategic pauses
  const strategicPauses = win.silences.filter(s => s.type === 'strategic');
  const strategicPauseScore = Math.min(strategicPauses.length / 5, 1.0);

  // Topic opening: scored by computeTopicOpenings() between adjacent windows
  // Initialized to 0, updated after all windows are scored
  win.topicOpeningScore = 0;

  const cat3 = (win.topicOpeningScore * 0.30) + (qaScore * 0.35) +
               (recoveryScore * 0.20) + (strategicPauseScore * 0.15);

  win.cat3_structural = cat3;
  win.qaScore = qaScore;
  win.recoveryScore = recoveryScore;
  win.strategicPauseScore = strategicPauseScore;

  // Composite (pace score deferred to pass 2)
  win.cat1_disfluency = (fillerScore * 0.40) + (0 * 0.35) + (unstrategicPauseScore * 0.25);

  win.signal_breakdown = {
    cat1_disfluency: round3(win.cat1_disfluency),
    cat2_authority: round3(win.cat2_authority),
    cat3_structural: round3(win.cat3_structural)
  };
}

function rescoreWithBaseline(win, baselineWPM) {
  // Recompute cat3 with topic opening score (set by computeTopicOpenings)
  win.cat3_structural = (win.topicOpeningScore * 0.30) + (win.qaScore * 0.35) +
                        (win.recoveryScore * 0.20) + (win.strategicPauseScore * 0.15);
  win.signal_breakdown.cat3_structural = round3(win.cat3_structural);

  if (baselineWPM <= 0) {
    win.composite_score = (win.cat1_disfluency * 0.35) + (win.cat2_authority * 0.40) + (win.cat3_structural * 0.25);
    return;
  }

  const deviation = Math.abs(win.wpm - baselineWPM) / baselineWPM;
  const paceScore = Math.min(deviation / 0.30, 1.0);

  // Recompute cat1 with pace score
  win.cat1_disfluency = (win.fillerScore * 0.40) + (paceScore * 0.35) + (win.unstrategicPauseScore * 0.25);
  win.signal_breakdown.cat1_disfluency = round3(win.cat1_disfluency);

  win.composite_score = round3(
    (win.cat1_disfluency * 0.35) + (win.cat2_authority * 0.40) + (win.cat3_structural * 0.25)
  );
}

function computeBaselineWPM(windows) {
  // First pass baseline: use a rough composite (without pace component)
  const roughScores = windows.map(w => {
    const roughCat1 = (w.fillerScore * 0.40) + (w.unstrategicPauseScore * 0.25);
    return (roughCat1 * 0.35) + (w.cat2_authority * 0.40) + (w.cat3_structural * 0.25);
  });

  // Low-density windows: rough composite < 0.4
  const lowDensityWPMs = [];
  for (let i = 0; i < windows.length; i++) {
    if (roughScores[i] < 0.4 && windows[i].wpm > 0) {
      lowDensityWPMs.push(windows[i].wpm);
    }
  }

  if (lowDensityWPMs.length === 0) {
    // Fallback: median of all windows
    const allWPMs = windows.filter(w => w.wpm > 0).map(w => w.wpm);
    return median(allWPMs) || 150;
  }

  return median(lowDensityWPMs);
}

// ── Detection Helpers ──────────────────────────────────────

function detectFillers(words) {
  const results = [];
  const wordTexts = words.map(w => w.word.toLowerCase().replace(/[.,!?]/g, ''));

  for (let i = 0; i < words.length; i++) {
    const token = wordTexts[i];

    // Single-word fillers
    if (['um', 'uh'].includes(token)) {
      results.push({ start: words[i].start, end: words[i].end, token });
      continue;
    }

    // "like" as filler: not preceded by verbs "look", "feel", "sound"
    if (token === 'like' && i > 0) {
      const prev = wordTexts[i - 1];
      if (!['look', 'looks', 'looked', 'feel', 'feels', 'felt', 'sound', 'sounds'].includes(prev)) {
        results.push({ start: words[i].start, end: words[i].end, token });
      }
      continue;
    }

    if (['basically', 'literally'].includes(token)) {
      results.push({ start: words[i].start, end: words[i].end, token });
      continue;
    }

    // "actually" as filler: at sentence start or before hedge
    if (token === 'actually') {
      const isStart = i === 0 || /[.!?]$/.test(words[i - 1].word);
      if (isStart) {
        results.push({ start: words[i].start, end: words[i].end, token });
      }
      continue;
    }

    // "so" as filler: at sentence start
    if (token === 'so') {
      const isStart = i === 0 || /[.!?]$/.test(words[i - 1].word);
      if (isStart) {
        results.push({ start: words[i].start, end: words[i].end, token });
      }
      continue;
    }

    // "right" as filler: at sentence end or standalone
    if (token === 'right' && i < words.length - 1) {
      const next = wordTexts[i + 1];
      if (/^[.!?,]/.test(words[i + 1]?.word || '') || ['so', 'and', 'but', 'um', 'uh'].includes(next)) {
        results.push({ start: words[i].start, end: words[i].end, token });
      }
      continue;
    }

    // Multi-word: "you know"
    if (token === 'you' && i < words.length - 1 && wordTexts[i + 1] === 'know') {
      results.push({ start: words[i].start, end: words[i + 1].end, token: 'you know' });
    }
  }

  return results;
}

function detectHedges(text, words) {
  const results = [];
  const lower = text.toLowerCase();

  for (const phrase of HEDGE_PHRASES) {
    if (phrase === 'just') {
      // Disambiguate: "just" as hedge only before present/infinitive verb
      for (let i = 0; i < words.length; i++) {
        if (words[i].word.toLowerCase().replace(/[.,!?]/g, '') === 'just' && i < words.length - 1) {
          const next = words[i + 1].word.toLowerCase();
          // Skip temporal: "just arrived", "just finished" (past tense)
          if (/ed$/.test(next) || ['arrived', 'got', 'came', 'went', 'saw', 'did'].includes(next)) {
            continue;
          }
          results.push({ start: words[i].start, end: words[i].end, token: 'just' });
        }
      }
      continue;
    }

    // Multi-word phrase matching
    let searchStart = 0;
    while (true) {
      const idx = lower.indexOf(phrase, searchStart);
      if (idx === -1) break;
      searchStart = idx + 1;

      // Find the word closest to this text position
      const textBefore = lower.substring(0, idx);
      const wordIndex = textBefore.split(/\s+/).length - 1;
      if (wordIndex >= 0 && wordIndex < words.length) {
        results.push({ start: words[wordIndex].start, end: words[Math.min(wordIndex + phrase.split(/\s+/).length - 1, words.length - 1)].end, token: phrase });
      }
    }
  }

  return results;
}

function buildFillerCuts(words) {
  const cuts = [];
  const fillers = detectFillers(words);
  for (const f of fillers) {
    cuts.push({
      start: round3(f.start),
      end: round3(f.end),
      token: f.token
    });
  }
  return cuts.sort((a, b) => a.start - b.start);
}

// ── Utility ────────────────────────────────────────────────

function splitSentences(text) {
  return text.split(/[.!?]+/).filter(s => s.trim().length > 0);
}

function computeActiveSpeaking(win) {
  let silenceInWindow = 0;
  for (const s of win.silences) {
    silenceInWindow += s.duration;
  }
  return (win.end - win.start) - silenceInWindow;
}

function median(arr) {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

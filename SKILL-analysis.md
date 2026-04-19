# SKILL-analysis.md — Signal Analysis
## Communication Pattern Analyzer

---

## CONTEXT ANCHOR

**Skill role:** All computational analysis of the transcript. No external APIs. Produces the intelligence that drives moment selection, frame extraction, and metric computation. The most algorithmic skill — errors here produce wrong moment selection and wrong metrics.

**Inputs:**
| Input | Format | Source |
|---|---|---|
| Transcript JSON | ./tmp/[session-id]/transcript.json | SKILL-speech.md |
| Session config | {context, budget, session_id} | CLI flags / orchestrator |

**Output — Analysis Package JSON (exact schema):**
```json
{
  "session_id": "string",
  "speaker_baseline_wpm": 148.3,
  "selected_windows": {
    "deficit": [
      {
        "start": 42.0,
        "end": 72.0,
        "composite_score": 0.78,
        "signal_breakdown": {
          "cat1_disfluency": 0.82,
          "cat2_authority": 0.74,
          "cat3_structural": 0.65
        },
        "selection_rationale": "High hedge density (3.2/min); Q&A transition",
        "floor_rule_applied": "hedge_rate"
      }
    ],
    "positive": [
      {
        "start": 89.0,
        "end": 119.0,
        "positive_composite_score": 0.71,
        "signal_breakdown": {...},
        "selection_rationale": "Declarative ownership cluster + strategic pause-claim"
      }
    ],
    "locked": [
      {"start": 0.0, "end": 90.0, "reason": "opening_lock"},
      {"start": 395.2, "end": 485.2, "reason": "closing_lock"}
    ]
  },
  "trigger_map": [
    {"timestamp": 44.21, "type": "hedge", "token": "I think"},
    {"timestamp": 45.88, "type": "filler", "token": "um"},
    {"timestamp": 89.14, "type": "declarative-cluster", "token": null},
    {"timestamp": 92.40, "type": "strategic-pause-claim", "token": null}
  ],
  "filler_cuts": [
    {"start": 45.820, "end": 45.960, "token": "um"},
    {"start": 67.140, "end": 67.290, "token": "uh"}
  ],
  "metrics": {
    "cat1_disfluency": {...},
    "cat2_authority": {...},
    "cat3_structural": {...},
    "positive_signals": {...},
    "visual_placeholders": {}
  },
  "full_text": "string — full target speaker transcript for Claude analysis"
}
```

**Key invariants — verify before building:**
1. Baseline WPM computed from low-density windows only (not all windows)
2. Positive and deficit windows must NOT overlap
3. trigger_map timestamps must fall within selected windows
4. filler_cuts list includes ALL filler instances in full transcript (not just selected windows) — used for cleaned audio
5. metrics computed from full transcript, not just selected windows

---

## CONTEXT CHECK PROMPTS

**At skill start:**
> Before writing any analysis code, state:
> (1) The exact structure of the Analysis Package JSON you will produce
> (2) How you compute speaker baseline WPM (which windows are excluded)
> (3) Confirm the output schema matches what SKILL-claude-api.md and SKILL-media.md expect

**Before signal density mapping:**
> Confirm transcript.json has loaded correctly:
> (1) Print target_speaker_active_seconds
> (2) Print total word count
> (3) Print detected speaker count
> Abort if active_seconds < 60 — insufficient sample

**Mid-skill checkpoint (after density map, before moment selection):**
> Before proceeding to moment selection:
> (1) Print the distribution of composite scores across all windows (min, max, mean, p75)
> (2) Confirm at least one window per category scored in top quartile
> (3) Confirm floor rules have been evaluated (list windows triggering floor rules)
> If score distribution is abnormally flat (all scores within 0.1 of each other), log a warning

**At skill completion:**
> Before passing to SKILL-claude-api.md and SKILL-media.md:
> (1) Confirm deficit and positive windows have zero overlap
> (2) Confirm trigger_map entries fall within selected windows
> (3) Print total selected duration — confirm within budget
> (4) Confirm filler_cuts list is populated (even if empty)

---

## Step 4: Signal Density Mapping

**Purpose:** Score each 30-second window of target speaker audio across three categories to build a deficit signal map.

**Window construction:**
- Window size: 30 seconds
- Step size: 15 seconds (50% overlap — each timestamp belongs to two windows)
- Windows containing < 10 words of target speaker speech are skipped
- Windows are built from target speaker active time, not wall clock time

### Category 1: Verbal Disfluency (35% of composite)

**Filler word detection:**
Scan words array for exact token matches. Case-insensitive.

Token list:
```javascript
const FILLER_TOKENS = [
  "um", "uh", "like", "so", "you know", "right",
  "basically", "literally", "actually"  // only when used as filler
];
```

**"Actually" as filler disambiguation:** Flag "actually" as filler only when:
- It appears at sentence start OR
- It precedes a hedge phrase OR
- It is not followed by a factual correction (heuristic: following clause does not contradict prior clause)

**Filler rate:** `count / (window_duration_seconds / 60)` = count per minute

**Pace calculation:**
- WPM per window: `word_count / (window_active_speaking_seconds / 60)`
- Exclude silence gaps from speaking time
- Baseline WPM: median WPM across all windows scoring < 0.4 composite (low-density = natural pace)

**Pace deviation score:**
```javascript
const deviation = Math.abs(windowWPM - baselineWPM) / baselineWPM;
// Normalize: deviation of 0 → score 0; deviation of 0.30+ → score 1.0
const paceScore = Math.min(deviation / 0.30, 1.0);
```

**Unstrategic pause detection:**
- Find all silences > 1.5s in window
- Classify as unstrategic if `silence.type === "unstrategic"` (from transcript)
- Score: `count / 5` normalized to 0–1 (5 unstrategic pauses = max score)

**Category 1 composite:**
```javascript
const cat1 = (fillerScore * 0.40) + (paceScore * 0.35) + (unstrategicPauseScore * 0.25);
```

### Category 2: Verbal Authority Signals (40% of composite)

**Hedge phrase detection:**
```javascript
const HEDGE_PHRASES = [
  "i think", "i believe", "i'm not sure", "maybe", "perhaps",
  "sort of", "kind of", "a little bit",
  "just",          // as minimizer — must precede verb or adj, not "just" as temporal
  "i was just going to say",
  "if that makes sense", "does that make sense",
  "hopefully", "i guess", "probably", "it might be",
  "i would say", "i feel like", "i mean"
];
```

**"Just" disambiguation:** Flag "just" as hedge only when:
- Immediately precedes a verb ("just wanted", "just thought") OR
- Immediately precedes an adjective ("just a small") OR
- Does NOT appear in temporal context ("I just arrived")

Heuristic: `just` followed by past tense verb → temporal (skip). `just` followed by present/infinitive → hedge (flag).

**Hedge rate:** count per minute (same formula as filler rate)

**FLOOR RULE:** If hedge rate > 2.0/min, window is automatically eligible for selection. Store this flag separately from composite score.

**Passive voice detection:**
Regex patterns for common passive constructions:
```javascript
const PASSIVE_PATTERNS = [
  /\b(was|were|is|are|been|being)\s+\w+ed\b/gi,
  /\bit was decided\b/gi,
  /\bit has been\b/gi,
  /\bhas been\b/gi
];
```
Score: passive_sentence_count / total_sentence_count

**Interrogative endings / uptalk:**
```javascript
const UPTALK_PATTERNS = [
  /\bright\?/gi, /\bokay\?/gi, /\byou know\?/gi,
  /\bdoes that make sense\?/gi, /\bwould that work\?/gi
];
```
Plus sentences ending in "?" in transcript.
Score: uptalk_count / total_sentence_count

**Over-qualification:**
Sentences with 3+ modifying clauses before the main verb.
Heuristic: count subordinating conjunctions and relative pronouns before the main verb.
Score: over_qualified_count / total_sentence_count

**Conviction language detection:**
```javascript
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
```
Score: distancing_count / (owning_count + distancing_count + 1)
(+1 prevents division by zero; high owning rate → low score → good)

**Category 2 composite:**
```javascript
const cat2 = (hedgeScore * 0.40) + (passiveScore * 0.35) + (convictionAbsenceScore * 0.25);
// Note: uptalk and over-qualification contribute to passiveScore bucket
```

### Category 3: Structural Importance (25% of composite)

**Topic opening detection:**
Vocabulary shift heuristic: compare trigram vocabulary of current window to prior window.
Jaccard distance > 0.6 between windows → topic transition detected.
First 3 sentences after transition = topic opening.
Score: binary (1 if window contains topic opening)

**Q&A transition detection:**
```javascript
// Detect preceding silence from target speaker > 2s followed by speech resumption
const QA_MARKERS = [
  /\bgreat question\b/gi, /\bthat's a good (point|question)\b/gi,
  /\bso you're asking\b/gi, /\bto answer (that|your question)\b/gi,
  /\bthe (short|honest|real) answer is\b/gi
];
```
Score: binary (1 if Q&A transition detected)

**AUTOMATIC LOCK:** Windows containing Q&A transitions are always selected for deficit analysis, regardless of composite score.

**Recovery moment detection:**
Silence > 3s (from silences array) followed by target speaker speech.
Score: binary (1 if recovery detected)

**AUTOMATIC LOCK:** Windows containing recovery moments are always selected.

**Strategic pause detection:**
Silences > 1.5s where `silence.type === "strategic"` (at sentence boundary).
Score: count per window, normalized: `Math.min(count / 5, 1.0)`

**Category 3 composite:**
```javascript
const cat3 = (topicOpeningScore * 0.30) + (qaTransitionScore * 0.35) +
             (recoveryScore * 0.20) + (strategicPauseScore * 0.15);
```

### Composite Scoring

```javascript
const composite = (cat1 * 0.35) + (cat2 * 0.40) + (cat3 * 0.25);
```

All signals normalized to 0–1 before weighting. Log per-signal breakdown for every window.

---

## Step 5: Dynamic Moment Selection

**Purpose:** Select the highest-value windows for Pass Two analysis within the time budget.

**Algorithm:**

```javascript
function selectMoments(windows, budget_seconds = 900) {
  const selected = [];
  
  // 1. Always lock: first 90s of target speaker content
  selected.push({...openingWindow, reason: "opening_lock"});
  
  // 2. Always lock: last 90s of target speaker content
  selected.push({...closingWindow, reason: "closing_lock"});
  
  // 3. Always lock: Q&A transitions and recovery moments
  windows
    .filter(w => w.floor_rule_applied === "qa_transition" || 
                 w.floor_rule_applied === "recovery")
    .forEach(w => selected.push({...w, reason: "structural_floor"}));
  
  // 4. Always lock: hedge rate floor rule windows
  windows
    .filter(w => w.floor_rule_applied === "hedge_rate")
    .forEach(w => {
      if (!overlaps(selected, w)) selected.push({...w, reason: "hedge_floor"});
    });
  
  // 5. Fill remaining budget from highest composite score
  const remaining = windows
    .filter(w => !overlaps(selected, w))
    .sort((a, b) => b.composite_score - a.composite_score);
  
  for (const window of remaining) {
    if (totalDuration(selected) >= budget_seconds) break;
    
    // Spacing rule: minimum 60s gap between selected windows
    if (hasAdjacentSelection(selected, window, 60)) continue;
    
    selected.push(window);
  }
  
  // 6. Diversity check: ensure at least one window from each top-quartile category
  ensureCategoryDiversity(selected, windows);
  
  return selected;
}
```

---

## Step 5b: Positive Signal Scan

**Purpose:** Independent scan across the FULL transcript for strength moments. Must not share logic with the deficit density map.

**Runs on full transcript** — not just selected windows.

### Positive Category A: Verbal Authority (45% of positive composite)

**Declarative ownership cluster detection:**
Scan for 3+ consecutive sentences where ALL of:
- Contains at least one OWNING_PATTERN match
- Zero HEDGE_PHRASE matches
- No passive voice pattern

Score: `cluster_length × conviction_density`
Minimum qualifying: 3 consecutive clean declarative sentences.

**Conviction spikes:**
Single sentences combining: declarative structure + first-person ownership + specific claim.
Flag top 5 highest-conviction sentences for Claude review.

**Filler-free transitions:**
Topic transition (detected same as Category 3) where the 3 sentences following the transition contain zero filler tokens.
Score: binary per transition.

### Positive Category B: Vocal and Physical Delivery (35% of positive composite)

**Controlled pace windows:**
30-second windows where:
- WPM within 10% of baseline AND
- Filler count = 0
Score: duration of sustained controlled delivery (in seconds, normalized)

**Strategic pause + claim combinations:**
Silence > 1.5s at sentence boundary (strategic) immediately followed by OWNING_PATTERN sentence.
Score: binary per detected combination.

**Pace-for-emphasis moments:**
WPM drops 15–20% from baseline for a sentence containing an OWNING_PATTERN.
Score: binary per detected deceleration-on-claim.

*(Visual signals — sustained dominance posture, composure-stillness-on-claim, trust signal clusters — computed in SKILL-claude-api.md from frames, not here)*

### Positive Category C: Structural Strength (20% of positive composite)

**Strong openings:**
First 3 sentences of recording OR after topic transition:
- Zero fillers
- Zero hedges
- At least one OWNING_PATTERN
Score: binary.

**Strong Q&A responses:**
At Q&A transition: response begins within 2s, first sentence is declarative, zero fillers in first 30 words.
Score: binary per qualifying response.

**Strong recoveries:**
At recovery moment (>3s pause): resumption contains no filler, no hedge, declarative structure.
Score: binary per qualifying recovery.

### Positive Composite and Selection

```javascript
const positiveComposite = (catA * 0.45) + (catB * 0.35) + (catC * 0.20);
```

**Selection rules:**
- Select top 3–5 highest-scoring positive windows
- Must come from at least 2 different positive categories
- Must NOT overlap with any deficit-selected windows
- Hard cap: 5 moments maximum
- If fewer than 3 qualify: report notes this honestly — threshold not lowered

---

## Step 8: Compute Quantified Metrics

**Purpose:** Compute all metrics for the report dashboard from the full transcript.

**All metrics computed from full transcript, not just selected windows.**

### Category 1 Metrics
```javascript
{
  filler_rate_per_min: totalFillers / (targetActiveSecs / 60),
  filler_breakdown: {um: 12, uh: 8, like: 15, ...},
  baseline_wpm: medianWPM(lowDensityWindows),
  peak_wpm: maxWPM(allWindows),
  stall_wpm: minWPM(allWindows),  // null if all windows > 100 WPM
  pace_variance: stdDev(allWindowWPMs),
  unstrategic_pause_count: totalUnstrategicPauses,
  unstrategic_pause_avg_duration: meanDuration(unstrategicPauses)
}
```

### Category 2 Metrics
```javascript
{
  hedge_rate_per_min: totalHedges / (targetActiveSecs / 60),
  hedge_breakdown: {"i think": 8, "maybe": 3, ...},
  passive_voice_ratio: passiveSentences / totalSentences,
  uptalk_ratio: uptalkInstances / totalSentences,
  overqualification_ratio: overQualifiedSentences / totalSentences,
  conviction_language_ratio: owningCount / (owningCount + distancingCount + 1)
}
```

### Category 3 Metrics
```javascript
{
  topic_transition_count: totalTopicTransitions,
  qa_transition_count: totalQATransitions,
  recovery_moment_count: totalRecoveries,
  strategic_pause_count: totalStrategicPauses,
  strategic_pause_avg_duration: meanDuration(strategicPauses),
  strategic_to_unstrategic_ratio: strategic / (strategic + unstrategic + 1)
}
```

### Positive Signal Metrics
```javascript
{
  declarative_ownership_rate: owningCount / (targetActiveSecs / 60),
  longest_filler_free_stretch_seconds: maxFillerFreeStretch,
  longest_hedge_free_stretch_seconds: maxHedgeFreeStretch,
  conviction_spike_count: convictionSpikes.length,
  filler_free_transition_count: fillerFreeTransitions.length,
  strategic_pause_claim_combos: pauseClaimCombos.length,
  strong_opening_detected: hasStrongOpening,
  strong_opening_timestamp: strongOpeningStart,
  strong_qa_response_count: strongQAResponses.length,
  strong_recovery_count: strongRecoveries.length
}
```

### Density Distribution
```javascript
{
  window_score_histogram: [...],  // 10 buckets 0.0–1.0
  selected_window_signal_drivers: {
    // for each selected window: which signals drove its score
  }
}
```

### Visual Metrics Placeholder
Visual metrics (posture, eye contact, gesture) are populated by SKILL-claude-api.md after frame analysis. Initialize as empty object here.

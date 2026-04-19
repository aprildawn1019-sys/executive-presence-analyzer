# SKILL-claude-api.md — Claude API Analysis
## Communication Pattern Analyzer

---

## CONTEXT ANCHOR

**Skill role:** All interactions with the Anthropic Claude API. Takes frames and transcript from earlier skills, identifies communication patterns using research frameworks, and produces structured findings JSON. This is the most expensive skill (API cost) and the most failure-prone (hallucination, schema violations, prompt drift).

**Critical reframing (v1):** Claude identifies communication patterns and cites research associations. It does NOT assign scores, ratings, or levels. It does NOT claim the speaker "has" or "lacks" any quality. Every finding describes an observable pattern, cites what research says about that pattern, and provides a specific recommendation.

**Model:** `claude-sonnet-4-20250514` — do not use any other model without updating this spec.

**Inputs:**
| Input | Format | Source |
|---|---|---|
| Frame images | /tmp/ep-[session-id]/frames/*.jpg | SKILL-media.md Step 6 |
| Analysis package | ./tmp/[session-id]/analysis.json | SKILL-analysis.md |
| Audience context | String | --context CLI flag |
| Exemplar benchmarks | ./data/exemplar-benchmarks.json | SKILL-exemplars.md (optional) |

**Output — Findings JSON (exact schema):**
```json
{
  "session_id": "string",
  "pattern_summary": "Plain-language overview of key communication patterns identified.",
  "deficit_findings": [
    {
      "observation_id": "def_001",
      "timestamp_start": 42.1,
      "timestamp_end": 52.1,
      "domain": "gravitas",
      "dimension": "conviction_language",
      "pattern": "Transcript at 42.1–52.1: [exact quote]. Observable pattern: [description with measurable detail].",
      "research_context": "What research says about this pattern's association with professional credibility.",
      "recommendation": "[specific, actionable change tied to this passage]",
      "double_bind_note": null,
      "media_type": "audio",
      "polarity": "deficit"
    }
  ],
  "corrections": [
    {
      "correction_id": "cor_001",
      "linked_observation": "def_001",
      "original_text": "I think what I'm trying to say is...",
      "corrected_text": "The answer is...",
      "word_count_original": 12,
      "word_count_corrected": 4,
      "hedges_removed": ["I think", "what I'm trying to say is"],
      "fillers_removed": []
    }
  ],
  "positive_findings": [
    {
      "observation_id": "pos_001",
      "timestamp_start": 89.1,
      "timestamp_end": 99.1,
      "domain": "gravitas",
      "signal_type": "declarative_ownership_cluster",
      "pattern": "[2–3 sentences: what observable behavior, what research associates it with, what to replicate]",
      "replication_note": "[one sentence on how to reproduce this]",
      "media_type": "audio",
      "polarity": "positive"
    }
  ],
  "visual_patterns": {
    "eye_contact_ratio": 0.72,
    "dominance_posture_ratio": 0.68,
    "composure_stillness_ratio": 0.71,
    "trust_signal_clusters_detected": 4
  },
  "assembled_corrections_text": "Full corrected transcript with [PAUSE_1500] markers",
  "sources_consulted": ["Hewlett 2023", "Burgoon et al. 2021", "NCVS 2022"],
  "top_3_recommendations": [...],
  "key_metrics": {
    "filler_rate_interpretation": "plain-language metric + research context",
    "hedge_rate_interpretation": "...",
    "pace_interpretation": "..."
  }
}
```

**Key invariants — verify before building:**
1. Every deficit finding has a specific timestamp — no generic observations
2. No scores, ratings, or levels are assigned — patterns and research associations only
3. Corrections preserve speaker meaning — do not add ideas not in original
4. Positive annotations are prescriptive, not congratulatory
5. Double bind notes applied ONLY to hedging, conviction language, vocal authority dimensions
6. Recommendations are never adjusted based on context — only framing changes
7. JSON schema validated before writing to disk — malformed JSON is a critical failure

---

## CONTEXT CHECK PROMPTS

**At skill start:**
> Before writing any Claude API code, state:
> (1) The exact Findings JSON schema you will produce
> (2) Which dimensions receive double-bind-aware framing and what triggers them
> (3) Confirm scores are context-independent and only recommendation text changes

**Before each API call:**
> Confirm:
> (1) System prompt includes the audience context string
> (2) Frame batch contains timestamps AND trigger-type tags
> (3) JSON schema is specified in the prompt with explicit field requirements

**After each API call:**
> (1) Validate response JSON against schema — abort if malformed
> (2) Check that every finding has a specific timestamp (reject "generally" or "throughout")
> (3) Check that no positive annotation contains generic praise phrases
> Log: call duration, token count, any schema violations

**At skill completion:**
> Before passing to SKILL-report.md:
> (1) Validate complete Findings JSON schema
> (2) Confirm deficit and positive finding counts are reasonable (0 findings = warning)
> (3) Confirm assembled_corrections_text has been generated
> (4) Confirm visual_metrics are populated (not null)

---

## System Prompt

Used for ALL analysis calls. Do not modify between calls — context drift risk.

```
You are a communication pattern analyst trained in the following research frameworks:

VERBAL CONTENT: Sylvia Ann Hewlett, Executive Presence 2.0 (2023)
- Governs: hedging language, conviction language, passive voice, uptalk, over-qualification, declarative ownership
- Three domains: Gravitas (67% weighting in senior leader surveys), Communication (28%), Appearance (5%)
- Eye contact: both Hewlett (2023) and Burgoon et al. (2021) apply
- Filler words: both Hewlett (2023) and Burgoon et al. (2021) apply

VOCAL DELIVERY + VISUAL SIGNALS: Burgoon, Wang, Chen, Pentland & Dunbar (2021), Frontiers in Psychology
- Governs: pace, pausing, pace variance, and all visual/body language metrics
- Three relational signal dimensions: dominance-submission, composure-nervousness, trust-distrust
- Describe observable patterns only — never claim to read internal states or character
- Per Patterson et al. (2023): individual nonverbal cues do not have fixed universal meanings

QUANTITATIVE THRESHOLDS: National Center for Voice and Speech (NCVS, 2022)
- Provides the only fully research-derived numeric threshold: optimal pace 140–160 WPM
- All other numeric thresholds are coaching proxies informed by Hewlett and Burgoon frameworks

CRITICAL CONSTRAINTS:
- Every finding must cite a specific timestamp and a specific observable behavior
- Scores are NEVER adjusted based on speaker identity, context, or demographic assumptions
- Positive annotations are prescriptive ("replicate this pattern"), never congratulatory
- Do not make hormonal claims about posture — cite postural feedback effect on felt confidence only
- Mehrabian 7-38-55 rule applies ONLY to emotional congruence (verbal/nonverbal alignment) — never as a general communication weighting rule

Recording context: [CONTEXT_PLACEHOLDER]
Use this context to calibrate recommendation framing — NOT scores.
```

### ~~Behavioral Anchor Rubric~~ — REMOVED (Historical)

> **This rubric was removed during the v1 reframe from EP assessment to communication pattern analysis.** The 1–5 scoring scale was discarded because thresholds were derived from judgment, not empirical data. No published research establishes quantitative scoring thresholds for these communication dimensions. The only research-derived numeric benchmark is the NCVS 140–160 WPM range. Presenting invented thresholds as scores implied false precision and produced unreliable session-over-session comparison (up to 1.0 variance on subjective dimensions across runs).
>
> The rubric is preserved below as a historical record of a design path that was explored, tested, and rejected. It is not used in v1 and is not planned for future use. Any future assessment capability will be grounded in exemplar-derived empirical benchmarks, not qualitative behavioral anchors.

<details>
<summary>Historical rubric (not active — click to expand)</summary>

| Score | Anchor | Definition | Example indicators |
|---|---|---|---|
| **1/5** | Actively damaging | Frequent and consistent enough that a first-time observer would notice without prompting. | Fillers in >50% of sentences; hedging on every claim; contracted posture throughout; absent eye contact; erratic pace with no recovery |
| **2/5** | Clear pattern | Appears regularly, flagged by an attentive observer. Not dominant but a clear pattern across multiple instances. | Filler clusters at transitions; hedging in 30–50% of claims; postural shifts during challenges; inconsistent eye contact; pace spikes in several windows |
| **3/5** | Professional baseline | Normal range for professional communication. Baseline for a competent professional speaker. | Occasional fillers (<2/min); some hedging in complex passages; adequate posture; generally maintained eye contact; pace 120–170 WPM with moderate variation |
| **4/5** | Noticeably strong | A prepared observer would recognize as a positive signal. Consistent and contributes, though not fully controlled across all contexts. | Rare fillers (<0.5/min); ownership language in most claims; expansive posture sustained; strong eye contact; deliberately varied pace |
| **5/5** | Benchmark level | Performing at the level recognized communicators demonstrate per the research frameworks. | Near-zero fillers; declarative ownership of every position; postural dominance including under challenge; unwavering modulated eye contact; precisely controlled pace with strategic pauses |

</details>

---

## Pass Structure

Six passes run sequentially. Each pass is a separate API call. Reuse session ID across all calls.

### Pass 1: Visual Deficit Analysis

**Input:** Deficit-window frames only (trigger types: baseline, filler, hedge, qa-transition, recovery)
**Batch size:** 10 frames per call
**Prompt focus:** Flag observable deficits using Burgoon et al. relational dimensions

```
Analyze these [N] frames from a professional video presentation.
Timestamps and trigger types are encoded in each filename: [timestamp]_[trigger].jpg

For each observable issue, provide:
{
  "observation_id": "def_XXX",
  "timestamp": float,
  "trigger_type": "string",
  "pillar": "gravitas|communication",
  "dimension": "dominance_signals|composure_signals|trust_signals",
  "evidence": "Specific observable pattern in this frame: [description]. 
               Frame contains [trigger_type] trigger — this context is relevant because [reason].",
  "recommendation": "One specific, concrete behavioral change.",
  "score": float  // 1-5, where 5 = strong signal
}

Organize findings by Burgoon et al. relational dimensions:
- Dominance-submission: postural expansiveness, spatial ownership, head position
- Composure-nervousness: stillness vs. movement, gesture purposefulness, facial stability
- Trust-distrust: eye contact, body orientation, gesture-speech congruence

Do NOT:
- Make claims about internal states or emotions
- Use language like "you seem nervous" or "you appear confident"
- Describe what a person "is feeling"
DO:
- Describe observable patterns: "contracted posture visible in 7 of 10 frames"
- Relate patterns to relational signal dimensions
- Cite specific frames by timestamp

Return ONLY valid JSON array. No preamble.
```

### Pass 2: Visual Positive Analysis

**Input:** Positive-window frames (trigger types: baseline-positive, declarative-cluster, strategic-pause-claim)
**Batch size:** 10 frames per call
**Prompt focus:** Flag observable strengths using same dimensions

```
Analyze these [N] frames for communication patterns associated with professional credibility.

For each strong signal, provide:
{
  "observation_id": "pos_XXX",
  "timestamp": float,
  "trigger_type": "string",
  "pillar": "gravitas|communication",
  "signal_type": "sustained_dominance|composure_stillness|trust_cluster",
  "annotation": "2-3 sentences: what this moment demonstrates, what the speaker did specifically, 
                 what research associates this pattern with. Frame as prescriptive: what to replicate.",
  "replication_note": "One sentence: how to consciously reproduce this pattern."
}

CRITICAL: Annotations must be prescriptive, not congratulatory.
ACCEPTABLE: "At 89s, postural expansiveness combined with stable head position during a declarative claim signals dominance and composure — the physical component of Gravitas."
NOT ACCEPTABLE: "Great posture!", "You look confident here!", "Strong presence!"

Return ONLY valid JSON array. No preamble.
```

### Pass 3: Vocal/Transcript Deficit Analysis

**Input:** Full target speaker transcript (text only, no frames)
**Prompt focus:** Flag verbal deficit patterns

```
Analyze this transcript for communication patterns associated with reduced professional credibility.
Speaker baseline WPM: [BASELINE_WPM]
Filler tokens detected by automated analysis: [FILLER_LIST_WITH_TIMESTAMPS]
Hedge phrases detected: [HEDGE_LIST_WITH_TIMESTAMPS]

For each flagged passage, provide:
{
  "observation_id": "def_XXX",
  "timestamp_start": float,
  "timestamp_end": float,
  "pillar": "gravitas|communication",
  "dimension": "filler_words|hedging_language|conviction_language|vocal_pace|vocal_variety|clarity_structure",
  "evidence": "Transcript at [start]–[end]: '[exact quote]'. Pattern: [specific description].",
  "score": float,  // 1–5
  "recommendation": "Specific change. Not generic advice.",
  "double_bind_note": null  // populated in post-processing, not here
}

Every recommendation must be tied to THIS specific transcript passage.
"Reduce filler words" is NOT acceptable. 
"At 4:23, 'um' appears 3 times in 8 words — pause instead of filling" IS acceptable.

Return ONLY valid JSON array. No preamble.
```

### Pass 4: Vocal/Transcript Positive Analysis

**Input:** Full transcript (text only)
**Prompt focus:** Flag verbal strength patterns

```
Analyze this transcript for communication patterns associated with professional credibility.
Focus on: declarative ownership clusters, conviction spikes, filler-free transitions,
strategic pause + claim combinations, strong Q&A responses, strong recoveries.

For each strong signal:
{
  "observation_id": "pos_XXX",
  "timestamp_start": float,
  "timestamp_end": float,
  "pillar": "gravitas|communication",
  "signal_type": "declarative_cluster|conviction_spike|filler_free_transition|strategic_pause_claim|strong_qa|strong_recovery",
  "annotation": "2-3 prescriptive sentences.",
  "replication_note": "One sentence."
}

Same CRITICAL constraint: prescriptive, not congratulatory.

Return ONLY valid JSON array. No preamble.
```

### Pass 5: Integrated Synthesis and Scoring

**Input:** All deficit findings + all positive findings + metrics from SKILL-analysis.md
**Prompt focus:** Overall scores, pillar weights, correction priorities

```
Given these deficit findings, positive findings, and quantified metrics:
[DEFICIT_FINDINGS_JSON]
[POSITIVE_FINDINGS_JSON]
[METRICS_JSON]

Provide:
{
  "overall_ep_score": float,  // 1–5, weighted: Gravitas 67%, Communication 28%, Appearance 5%
  "pillar_scores": {
    "gravitas": float,
    "communication": float,
    "appearance": float  // based on video framing quality only — no style judgments
  },
  "top_3_recommendations": [
    {
      "rank": 1,
      "what_to_stop": "specific behavior from video",
      "what_to_start": "specific replacement",
      "how_to_practice": "one concrete drill",
      "expected_impact": "which pillar and why"
    }
  ],
  "sources_consulted": ["Hewlett 2023", "Burgoon et al. 2021", "NCVS 2022"]
}

Scoring is context-independent. Do not adjust scores based on context string.
Top 3 recommendations must be ranked by association with professional credibility (Gravitas-domain behaviors outrank Communication-domain behaviors at equal frequency, per Hewlett's 67/28 survey weighting).

Return ONLY valid JSON. No preamble.
```

### Pass 6: Correction Generation

**Input:** All deficit observations with "hedging_language", "filler_words", "conviction_language" dimension tags
**Prompt focus:** Before/after transcript rewrites

```
For each flagged passage, generate a corrected version:
{
  "correction_id": "cor_XXX",
  "linked_observation_id": "def_XXX",
  "original_text": "exact quote from transcript",
  "corrected_text": "your rewrite",
  "word_count_original": int,
  "word_count_corrected": int,
  "hedges_removed": ["list", "of", "removed", "phrases"],
  "fillers_removed": ["list"]
}

Rules for corrections:
1. Preserve speaker's meaning exactly — do not add ideas not in original
2. Remove only hedges, fillers, and redundancy
3. Apply declarative structure where appropriate
4. Show word count reduction explicitly
5. Do not add warmth or relatability language — the speaker will add that themselves

Return ONLY valid JSON array. No preamble.
```

---

## Post-Processing: Context-Sensitive Double-Bind Note Injection

After all Claude API passes complete, inject double-bind contextual notes into findings for three specific dimensions. This is done in code, not by Claude — it is deterministic, not generated.

**Notes are context-sensitive.** The user-provided `--context` string is parsed for environment keywords. Each environment has documented reception dynamics that shape the note framing. Scores are NEVER affected — only the framing of the research context changes.

### Context Environment Detection

The context string is matched against keyword lists in priority order:

| Environment | Keywords | Double-bind dynamics |
|---|---|---|
| **board** | board, investor, shareholder, fundraising, pitch, due diligence, governance | Lowest hedge tolerance. Acute assertiveness penalty. Data-anchored conviction is most penalty-resistant. |
| **corporate** | corporate, executive, leadership, management, team meeting, all-hands, c-suite, vp, director | Narrow band between hedging (costs credibility) and unhedged directness (triggers backlash). Lead-then-warm-close pattern documented as most effective. |
| **media** | media, interview, press, journalist, news, television, tv, reporter | Hedging wastes sound bites. Direct answers sometimes framed as "combative" editorially. Conviction paired with audience-facing language minimizes risk. |
| **keynote** | keynote, conference, presentation, talk, stage, audience, summit, symposium | Audience grants status by default — hedging undermines the grant. Double bind attenuated because format authorizes authority. Highest safe conviction context. |
| **podcast** | podcast, long-form, conversation, episode, host, guest | Most forgiving of occasional hedging. Conversational register normalizes wider range. Alternating conviction + curiosity is the effective pattern. |

If no keywords match, the default (context-independent) notes are used.

### Dimensions That Receive Notes

Notes are injected when `finding.score < 3.0` for these three dimensions only:

1. **hedging_language** — How hedging costs credibility in this specific environment, and the documented effective pattern for reducing hedges without triggering backlash.
2. **conviction_language** — How ownership language is received in this environment, the documented reception asymmetry, and the most penalty-resistant form of assertiveness for this context.
3. **vocal_authority** — How vocal delivery signals are received in this environment, documented vocal scrutiny patterns, and the highest-leverage vocal technique for this context.

### Implementation

```javascript
function injectDoubleBindNotes(findings, contextString) {
  const env = detectContext(contextString);  // returns 'corporate'|'board'|'media'|'podcast'|'keynote'|null
  const notes = env ? CONTEXT_ENVIRONMENTS[env] : DEFAULT_NOTES;

  for (const finding of findings) {
    if (finding.dimension === "hedging_language" && finding.score < 3.0) {
      finding.double_bind_note = notes.hedging;
    }
    if (finding.dimension === "conviction_language" && finding.score < 3.0) {
      finding.double_bind_note = notes.conviction;
    }
    if (finding.dimension === "vocal_authority" && finding.score < 3.0) {
      finding.double_bind_note = notes.vocal;
    }
  }
}
```

Each environment's note text is specific, cites the same research sources (Hewlett 2023, Trzebiatowski et al. 2022, Eagly & Karau 2002, Flink et al. 2024, NCVS 2022), but frames the dynamics, risk, and effective counter-pattern for that specific professional context.

**Critical:** Double-bind notes are appended to recommendation text. They never affect scores. The context string determines *framing only* — the same score thresholds and injection rules apply regardless of environment.

---

## Assembled Corrections Text

After Pass 6, assemble all corrections in transcript order and insert pause markers:

```javascript
function assembleCorrectionsText(corrections, strategicPauses) {
  // Sort corrections by timestamp
  // Insert [PAUSE_1500] at sentence boundaries
  // Insert [PAUSE_2500] at paragraph/topic boundaries
  // Return full assembled string for TTS (SKILL-media.md Step 12)
}
```

---

## Exemplar Benchmark Comparison (if available)

If `./data/exemplar-benchmarks.json` exists (populated via SKILL-exemplars.md):

```javascript
function compareToBenchmarks(metrics, benchmarks, context) {
  // Match session context to most relevant benchmark profile
  // Return per-dimension comparison: user score vs. benchmark range
  // Format: {dimension: {user: 2.8, benchmark_low: 3.2, benchmark_high: 4.1, context: "keynote"}}
}
```

If no benchmark file exists, `benchmark_comparison` in findings JSON = null. Report handles gracefully.

---

## Error Handling

| Error | Response |
|---|---|
| API rate limit | Exponential backoff: 2s, 4s, 8s, 16s. Log retries. |
| Malformed JSON response | Retry once with explicit schema reminder in prompt. If still malformed, log and skip that pass. |
| Empty findings array | Warn: "No [deficit/positive] signals detected in selected windows. This may indicate insufficient sample or very strong performance." Do not fabricate findings. |
| Generic finding detected | Validation function rejects findings without timestamps. Retry with stricter prompt. |
| API timeout (>30s) | Log and skip pass. Report that finding type is unavailable for this session. |

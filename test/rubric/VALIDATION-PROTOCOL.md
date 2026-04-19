# Validation Protocol — Communication Pattern Analyzer

## Gating Conditions

The exemplar library (v2) is gated on all five conditions passing:

| # | Condition | Test | Gate? |
|---|-----------|------|-------|
| 1 | Layer 1: Metric consistency | `npm run test:rubric:metrics` — algorithmic analysis 3×, all 15 computed values identical | **Yes** |
| 2 | Layer 2 Tier 1: Deterministic-backed patterns | `npm run test:rubric:patterns` — Claude analysis 3×, all 5 token-backed dimensions in all runs | **Yes** |
| 3 | Language audit | No "EP score," "EP signal," "executive presence" (as tool claim), "perceived authority" in output | **Yes** |
| 4 | Report structure | Three-section coaching document: Pattern Inventory → Priority Patterns → Replication Moments | **Yes** |
| 5 | Context categories | Five environments with keyword maps and per-dimension notes | **Yes** |

Layer 2 Tier 2 (judgment-only dimensions and timestamp variability) is **informational, not a gate**. Variability in judgment-only dimensions is expected LLM behavior and disclosed in the report as "observed pattern" vs. "detected pattern."

---

## Automated Tests

### Layer 1 — Metric Consistency (gate)

**What it tests:** Deterministic algorithmic computations — filler rate, hedge rate, WPM, pattern detection counts, window selection counts. Run 3 times on the same transcript.

**Pass criteria:** All 15 metrics identical within tolerance (rates ±0.05/min, pace ±2 WPM, counts ±0).

**Why it matters:** These values are computed by JavaScript code, not Claude. Any variance is a code bug.

**Run:** `npm run test:rubric:metrics` (no API key needed, runs in seconds)

### Layer 2 — Pattern Consistency

Two tiers within Layer 2 reflect the difference between deterministic-backed and judgment-only pattern identification.

#### Tier 1 — Deterministic-backed dimensions (GATE)

These dimensions are backed by explicit token detection in the algorithmic analysis layer. The tokens exist in the transcript — Claude must identify them.

| Channel | Dimension | Backing |
|---------|-----------|---------|
| Deficit | hedging_language | HEDGE_PHRASES token list |
| Deficit | filler_words | FILLER_TOKENS token list |
| Deficit | conviction_language | OWNING_PATTERNS + DISTANCING_PATTERNS |
| Positive | declarative_cluster | 3+ consecutive ownership sentences |
| Positive | conviction_spike | OWNING_PATTERNS in declarative structure |

**Pass criteria:** All 5 Tier 1 dimensions appear in all 3 runs. A miss is a real failure — the tokens are there.

**Failure example:** hedging_language found in runs 1 and 3 but not run 2 = gate failure.

#### Tier 2 — Judgment-only dimensions (INFORMATIONAL)

These dimensions rely on Claude's interpretive judgment without deterministic token backing:
- clarity_structure, vocal_pace, vocal_variety (deficit)
- filler_free_transition, strong_qa, strong_recovery, strategic_pause_claim (positive)

**Not gated.** Appearance rate across runs is documented. Variability is expected.

In the report, Tier 2 patterns are labeled "observed pattern" rather than "detected pattern" to signal the difference in certainty to the user.

**Not a failure:** clarity_structure found in 2 of 3 runs.
**Not a failure:** strong_qa found in 1 of 3 runs at different timestamps.

**Run:** `npm run test:rubric:patterns` (requires ANTHROPIC_API_KEY, ~6 API calls)

---

## Human Review Protocol

After automated tests pass, a human reviewer with communication coaching experience validates five real videos.

### Video Selection
1. One clearly weak communicator — frequent fillers, heavy hedging
2. One clearly strong communicator — direct language, controlled delivery
3. Three in the middle — competent professionals with mixed patterns

### Review Process (per video)

1. **Watch independently** — take notes before reading the report
2. **Read the report** — review all three sections
3. **Complete the scoring sheet below**
4. **Flag failures** per the criteria below

### Failure Criteria

| Failure | Definition |
|---------|-----------|
| Unsupported pattern | A pattern is identified with no supporting evidence in the transcript or frames |
| Contradicted pattern | Observable strong behavior is present but flagged as a development area |
| Missed pattern | An obvious pattern (visible to the reviewer) is not identified by the tool |
| Misattributed evidence | Evidence is accurate but assigned to the wrong dimension |
| Generic finding | Evidence is generic ("speaker could improve") rather than tied to a specific timestamp |
| Wrong timestamp | The cited timestamp doesn't match the described behavior |

### Scoring Sheet

Copy for each video.

**Video:** ____________________

| Dimension | Pattern Identified? (Y/N) | Evidence Accurate? (Y/N) | Recommendation Specific? (Y/N) | Research Cited? (Y/N) | Failure Type (if any) | Notes |
|-----------|--------------------------|--------------------------|-------------------------------|----------------------|----------------------|-------|
| hedging_language | | | | | | |
| conviction_language | | | | | | |
| filler_words | | | | | | |
| vocal_pace | | | | | | |
| vocal_variety | | | | | | |
| clarity_structure | | | | | | |
| dominance_signals | | | | | | |
| composure_signals | | | | | | |
| trust_signals | | | | | | |

**Replication moments identified:** _____ (count)
**Replication moments reviewer agrees with:** _____ (count)

**Reviewer summary (2–3 sentences):**

_______________________________________________

### Acceptance Criteria

1. No unsupported patterns — every identified pattern has verifiable evidence
2. No contradicted patterns — no obvious strength flagged as development area
3. Replication moment agreement ≥ 80% — reviewer agrees with at least 4 of 5 moments
4. Every research citation is traceable to a specific source in the attribution section
5. Clearly weak video has more deficit patterns than clearly strong video

---

**Reviewer:** ____________________
**Date:** ____________________
**Result:** PASS / FAIL

# SKILL-exemplars.md — Exemplar Library
## Communication Pattern Analyzer

---

## PURPOSE

This skill manages the exemplar library — a curated set of videos of recognized communicators analyzed through the tool prior to public release. The library serves two distinct functions:

1. **Calibration:** Validate that the scoring frameworks produce defensible results when applied to recognized excellent communicators. If consistent outliers appear, investigate the rubric before release.

2. **Benchmarking:** Derive context-specific benchmark score ranges that appear in user reports as reference points. Users see how their scores compare to a range derived from strong exemplars in similar contexts — not a single gold standard.

**Critical design decision:** Exemplar names are used INTERNALLY for curation and calibration. User reports display benchmark RANGES only — not individual named scores. This protects exemplars from having a single video score associated with their name permanently (off days, format effects, audio quality variation). See "Consent and Representation" section below.

---

## CONTEXT ANCHOR

**Inputs (per exemplar run):**
- Video file (public recording, URL-accessible or locally stored)
- Exemplar metadata (see schema below)
- Run through standard pipeline with `--single` flag (solo speaker)

**Output — Exemplar Record:**
```json
{
  "exemplar_id": "EX_001",
  "name": "string",
  "description": "string — role/context, not demographic",
  "video_context": "keynote|podcast|panel|media_interview|board_presentation",
  "video_url": "string",
  "video_duration_seconds": 480,
  "analysis_date": "2025-XX-XX",
  "scores": {
    "overall_ep_score": 4.2,
    "gravitas": 4.4,
    "communication": 4.0,
    "appearance": 4.1
  },
  "dimension_scores": {
    "conviction_language": 4.6,
    "hedging_language": 4.3,
    "filler_words": 4.1,
    "vocal_pace": 3.9,
    "eye_contact": 4.4,
    "posture_dominance": 4.2
  },
  "metrics": {
    "filler_rate_per_min": 0.4,
    "hedge_rate_per_min": 0.3,
    "baseline_wpm": 152,
    "strategic_pause_count": 8,
    "conviction_language_ratio": 0.82
  },
  "notes": "free-text curation notes — anomalies, context, calibration flags",
  "calibration_flags": []
}
```

**Output — Benchmark Profiles (derived from exemplar set):**
```json
{
  "profiles": {
    "keynote": {
      "n_exemplars": 4,
      "dimension_ranges": {
        "conviction_language": {"low": 3.8, "high": 4.6, "median": 4.2},
        "hedging_language": {"low": 3.5, "high": 4.8, "median": 4.1},
        "filler_words": {"low": 3.6, "high": 4.9, "median": 4.3},
        "vocal_pace": {"low": 3.4, "high": 4.5, "median": 3.9},
        "eye_contact": {"low": 3.8, "high": 4.7, "median": 4.3}
      },
      "metric_ranges": {
        "filler_rate_per_min": {"low": 0.1, "high": 0.9},
        "hedge_rate_per_min": {"low": 0.1, "high": 0.7},
        "baseline_wpm": {"low": 138, "high": 162}
      }
    },
    "podcast": {...},
    "panel": {...},
    "media_interview": {...},
    "board_presentation": {...}
  },
  "last_updated": "2025-XX-XX",
  "total_exemplars": 12
}
```

Stored at: `./data/exemplar-benchmarks.json`
Referenced by: SKILL-claude-api.md, SKILL-report.md

---

## CONSENT AND REPRESENTATION

Before adding any exemplar, evaluate:

**Consent:** These are public recordings. Using a public video for internal calibration and aggregate benchmark derivation is reasonable. Publishing a named individual's score in a user-facing report is not — without their knowledge or participation.

**Policy:**
- Exemplar names stored internally in `./data/exemplars/` (gitignored)
- User reports display benchmark ranges only — never named individual scores
- If an exemplar's analysis produces an anomalous low score, investigate before including in benchmark derivation — a single bad video should not lower the benchmark range

**Representation:** The exemplar set must be diverse in:
- Communication context (keynote, podcast, panel, media, board)
- Communication style (not all TED-polished; include natural, conversational styles)
- Cultural background (Western corporate norms dominate the research frameworks — exemplar diversity partially counteracts this)
- Industry and domain

A homogeneous exemplar set encodes a narrow definition of excellent communication. Diverse exemplars produce richer, more defensible benchmark ranges.

**Double-bind navigators — priority inclusion:** Exemplar selection should prioritize including communicators who demonstrably navigate the double bind effectively across different professional contexts. Their benchmark scores in three specific dimensions are the most instructive reference points for users facing similar dynamics:

- **Conviction language** — Exemplars who use strong ownership language ("I decided," "my recommendation is") and receive audience engagement rather than backlash demonstrate the effective range for assertiveness. Their conviction_language scores establish what successful navigation looks like.
- **Hedging language** — Exemplars who minimize hedging while maintaining audience warmth demonstrate the viable floor for hedge reduction. Their hedging_language scores show how far hedges can be reduced without triggering reception penalties.
- **Vocal authority** — Exemplars who command attention through pace control, strategic pausing, and vocal variety without being characterized as "aggressive" or "too much" demonstrate the effective vocal range. Their vocal_pace and vocal delivery metrics are the most useful benchmarks for users calibrating their own delivery.

These three dimensions are where the double bind most constrains speaker behavior. Exemplars who navigate them effectively across different contexts (corporate vs. media vs. keynote) provide context-specific benchmark ranges that are directly actionable. When selecting exemplars, evaluate not just whether they communicate well, but whether they communicate well in contexts where reception asymmetry is documented — and how their dimension scores reflect that navigation.

Note: This prioritization does not mean the exemplar set should be exclusively composed of speakers who face the double bind. It means that among the 8–12 exemplars, a meaningful subset (at least 3–4) should be speakers whose success specifically demonstrates effective double-bind navigation in varied professional settings.

---

## CALIBRATION PROTOCOL

Run this before public release and after any significant changes to scoring algorithms.

**Step 1: Select exemplars**
Identify 8–12 videos of communicators widely recognized for thought leadership. Mix of contexts. See candidate list below.

**Step 2: Run each through the pipeline**
```bash
node analyze.js --video [path] --single --context "[video context description]" --exemplar
```
The `--exemplar` flag:
- Runs full pipeline
- Saves findings to `./data/exemplars/[exemplar_id].json`
- Does NOT generate a user-facing HTML report
- Appends scores to `./data/exemplar-benchmarks.json`

**Step 3: Review for calibration flags**
After all exemplars are run, review `calibration_flags`:
- Any recognized excellent communicator scoring overall < 3.0 → investigate rubric
- Any dimension where exemplar median < 3.5 → may indicate that dimension is too strict
- Large score variance within a context type → may indicate context sensitivity not captured

**Step 4: Adjust rubric (if needed)**
Document any adjustments in CONTEXT.md with rationale.

**Step 5: Regenerate benchmark profiles**
```bash
node scripts/build-benchmarks.js
```
Reads all exemplar records, computes ranges per context type, writes `./data/exemplar-benchmarks.json`.

---

## EXEMPLAR CANDIDATE LIST

*(Populate before build begins. This section is intentionally left for April to complete — these are her curation decisions.)*

**Criteria for inclusion:**
- Recognized for thought leadership, specifically in communication, leadership, or business
- Public video available (minimum 8 minutes, maximum 30 minutes)
- Audio quality sufficient for Whisper transcription
- Mix of contexts (keynote, podcast, panel, media)
- Diverse in style — not only TED-format polish

**Contexts to cover (target at least 2 exemplars per context):**
- Keynote / conference presentation
- Long-form podcast guest
- Live panel discussion
- Media interview (news, business press)
- Board / investor presentation (if publicly available)

**Notes on selection:**
- **Double-bind navigators (priority):** At least 3–4 exemplars should be communicators who demonstrably navigate the double bind — speakers whose assertiveness, conviction language, and vocal authority succeed in contexts where reception asymmetry is documented. Select these across different environments (corporate, media, keynote, board) so their benchmark scores provide context-specific reference points. Their scores in conviction_language, hedging_language, and vocal delivery dimensions are the most instructive for users calibrating their own behavior.
- Include at least one exemplar whose style is less conventionally "polished" but highly effective — counters the tool's inherent bias toward TED-format delivery
- For each double-bind navigator, document in the `notes` field: what specific context they navigate, what patterns make their approach effective, and what dimension scores to watch during calibration
- Document WHY each person was selected (not just who they are) — the rationale belongs in the exemplar record's `notes` field

---

## EXEMPLAR ENTRIES

*(Complete this section before running calibration. One entry per exemplar.)*

```json
[
  {
    "exemplar_id": "EX_001",
    "name": "[TO BE ADDED]",
    "description": "[role/context — no demographics]",
    "video_context": "[keynote|podcast|panel|media_interview|board_presentation]",
    "video_url": "[URL]",
    "selection_rationale": "[why this person and this video]",
    "status": "pending"
  }
]
```

---

## CONTEXT CHECK PROMPTS

**At calibration session start:**
> Before running any exemplar through the pipeline:
> (1) Confirm the exemplar meets the minimum 8-minute duration requirement
> (2) Confirm audio quality is sufficient (run a 30s test transcription first)
> (3) Confirm the video_context field matches one of the five defined categories
> (4) Confirm you understand that exemplar names will NOT appear in user reports

**After each exemplar run:**
> (1) Review the overall_ep_score — is it reasonable for this exemplar?
> (2) Check for calibration_flags — any dimension scoring below 3.0?
> (3) If any score seems anomalous, document in the exemplar record's notes field
> Do not add to benchmark derivation until anomalies are investigated

**After full calibration set is complete:**
> (1) Review distribution of overall_ep_scores across exemplars (expect 3.5–4.8 range)
> (2) If any exemplar scores below 3.0 overall, remove from benchmark set and investigate
> (3) Confirm all 5 context types have at least 2 exemplars
> (4) Run build-benchmarks.js and review the output ranges

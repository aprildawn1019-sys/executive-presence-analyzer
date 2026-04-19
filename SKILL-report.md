# SKILL-report.md — Report Generation
## Communication Pattern Analyzer

---

## CONTEXT ANCHOR

**Skill role:** Assembles all outputs from prior skills into a self-contained HTML report with embedded media. No external API calls. Pure rendering — takes structured data and produces a navigable document.

**Inputs:**
| Input | Format | Source |
|---|---|---|
| Findings JSON | ./tmp/[session-id]/findings.json | SKILL-claude-api.md |
| Analysis package | ./tmp/[session-id]/analysis.json | SKILL-analysis.md |
| Frame images | /tmp/ep-[session-id]/frames/*.jpg | SKILL-media.md |
| Evidence clips | /tmp/ep-[session-id]/clips/*.mp4 + *.wav | SKILL-media.md |
| Cleaned audio | ./reports/assets/[session-id]/[id]-cleaned.wav | SKILL-media.md |
| Cleaned video | ./reports/assets/[session-id]/[id]-cleaned.mp4 (optional) | SKILL-media.md |
| TTS reference | ./reports/assets/[session-id]/[id]-tts-reference.wav (optional) | SKILL-media.md |
| Exemplar benchmarks | ./data/exemplar-benchmarks.json (optional) | SKILL-exemplars.md |

**Output:**
```
./reports/cpa-report-[session-id].html
./reports/assets/[session-id]/   (all media referenced by report)
```

**Key invariants — verify before building:**
1. Report is self-contained — assets referenced by relative paths, never absolute
2. Section 11 (Signal Strength vs. Audience Reception) appears in EVERY report — never optional
3. Attribution footer appears in EVERY report — never optional
4. Media elements use relative paths — report must be portable
5. If a media asset is missing, show a placeholder — never a broken element

---

## CONTEXT CHECK PROMPTS

**At skill start:**
> Before writing any report generation code, state:
> (1) The 12 report sections in order and what data source populates each
> (2) How you handle missing optional assets (cleaned video, TTS, exemplar benchmarks)
> (3) Confirm Section 11 and Section 12 (attribution) are non-optional

**Before rendering:**
> Confirm all required input files exist:
> (1) findings.json — present and valid JSON
> (2) analysis.json — present
> (3) At least one frame image present
> List any optional assets that are absent (will show placeholders)

**At skill completion:**
> (1) Confirm report file exists at expected path
> (2) Confirm assets folder contains all referenced media
> (3) Open report in browser (or use a headless check) and confirm no broken media elements
> (4) Confirm Section 11 text is present (grep for "Signal Strength vs. Audience Reception")
> (5) Confirm attribution footer is present (grep for "Hewlett")

---

## Report Structure

The HTML report has 12 sections. Sections 11 and 12 are mandatory in every report.

### Section 1: Header

```html
<header>
  <h1>Communication Pattern Analysis</h1>
  <div class="meta">
    <span>Video: [filename]</span>
    <span>Total duration: [HH:MM:SS]</span>
    <span>Target speaker active time: [HH:MM:SS]</span>
    <span>Analysis date: [timestamp]</span>
    <span>Recording context: [context_string | "Not specified"]</span>
  </div>
  <div class="overall-score">
    <span class="score-value">[overall_ep_score]/5</span> [baseline delta if available]
    <span class="score-label">Pattern Summary</span>
    <span class="score-level">[Score label — see rubric below]</span>
    <p class="score-summary">[One-sentence highest-priority finding]</p>
  </div>
</header>
```

### Section 2: Quantified Metrics Panel

Three-tab layout: Deficit Signals | Positive Signals | Visual Signals

Each metric displayed as:
- Metric name
- User's value (large, prominent)
- Benchmark range (where applicable)
- Plain-language interpretation (1 sentence)
- Visual indicator (color-coded bar or icon)

Render from `analysis.json → metrics`.

### Display Format — Patterns, Not Scores

No scores, ratings, or levels are displayed. Each finding shows:
- The observable pattern (what happened, with timestamp)
- Research context (what the research says about this pattern)
- A specific recommendation (what to do differently)

Metrics (filler rate, hedge rate, WPM, etc.) are displayed as measurable numbers with research context — not as scores on a scale.

---

### Honesty Requirements

These are non-optional. Every report must meet all of them.

**1. Benchmark source labeling:** Every benchmark range displayed in the report must be labeled with its source status. No benchmark range may appear without this label.

| Label | Meaning | Visual | Examples |
|-------|---------|--------|----------|
| **research-derived** | Numeric range comes directly from published, peer-reviewed research | Green badge | WPM 140–160 (NCVS, 2022) — the only fully research-derived numeric threshold |
| **coaching proxy** | Numeric threshold is this tool's interpretation of qualitative research frameworks | Amber badge | Filler rate <1/min; hedge rate <1/min; passive voice <15%; conviction ratio; pause counts |

A one-line legend explaining both badges appears above the metrics grid.

**Framework attribution per metric** (each metric card cites its governing source):

| Metric | Governing framework | Threshold source |
|--------|-------------------|-----------------|
| Hedge rate, conviction ratio, passive voice, uptalk, over-qualification, ownership claims | Hewlett (2023) | Coaching proxy |
| Pace (WPM), pace variance, strategic pauses, unstrategic pauses | Burgoon et al. (2021) | Coaching proxy (except WPM range) |
| Pace range (140–160 WPM) | Burgoon et al. (2021) + NCVS (2022) | Research-derived |
| Filler words, longest filler-free stretch | Hewlett (2023) + Burgoon et al. (2021) | Coaching proxy |
| Eye contact, dominance posture, composure, trust clusters | Burgoon et al. (2021) | Coaching proxy |

**2. Benchmark transparency note:** A plaintext note appears below the metrics grid in the Pattern Inventory section, explaining that most benchmarks are coaching proxies (not empirically validated cutoffs) and will be replaced with exemplar-derived ranges in v2.

**3. Pattern tier labeling:** Findings backed by deterministic token detection are labeled "detected." Findings relying on Claude's interpretive judgment are labeled "observed." Both labels are visible in every finding card.

**4. Section 11 (Signal Strength vs. Audience Reception):** Mandatory in every report. Cannot be removed, collapsed by default, or moved to a footnote.

---

### Section 3: Pattern Summary Table

Tabular layout. Columns: Dimension | Domain | Pattern | Recommendation

Rows grouped by domain (Gravitas, Communication).

Render from `findings.json → deficit_findings`, aggregated by dimension.

### Section 4: Timestamped Observations with Embedded Media

Most important section. Each observation card:

```html
<div class="observation-card deficit" data-polarity="deficit">
  <div class="card-header">
    <span class="timestamp">[timestamp]</span>
    <span class="pillar">[pillar]</span>
    <span class="trigger-type">[trigger_type]</span>
  </div>
  <div class="finding">[evidence text]</div>
  
  <!-- Media element — video OR audio OR image based on media_type -->
  <video controls src="./assets/[session-id]/[observation_id]_deficit.mp4"></video>
  <!-- OR -->
  <audio controls src="./assets/[session-id]/[observation_id]_deficit.wav"></audio>
  <!-- OR -->
  <img src="./assets/[session-id]/frames/[timestamp]_[trigger].jpg" />
  
  <div class="recommendation">[recommendation text]</div>
  
  <!-- Double-bind note — only if present -->
  <div class="double-bind-note" [hidden if null]>
    <details>
      <summary>Reception context note</summary>
      [double_bind_note text]
    </details>
  </div>
</div>
```

**Default view:** Top 5 highest-priority observations expanded. Rest collapsed.
**Grouped by:** Pillar (Gravitas, Communication, Appearance)

**Missing media handling:**
```html
<div class="media-unavailable">
  Clip unavailable — view original video at [timestamp]
</div>
```

### Section 5: Corrections and Examples

For each correction:

```html
<div class="correction-card">
  <div class="correction-original">
    <span class="label">ORIGINAL (at [timestamp]):</span>
    <blockquote>[original_text]</blockquote>
  </div>
  <div class="correction-revised">
    <span class="label">CORRECTED:</span>
    <blockquote>[corrected_text]</blockquote>
  </div>
  <div class="correction-meta">
    <span>[word_count_original] words → [word_count_corrected] words 
    ([% reduction]% shorter)</span>
    <span>Removed: [hedges_removed + fillers_removed joined]</span>
  </div>
</div>
```

### Section 6: Cleaned Audio Output

```html
<div class="cleaned-audio-section">
  <h2>Cleaned Audio</h2>
  <p>Your voice, your content — with filler words removed.</p>
  
  <div class="audio-comparison">
    <div class="original">
      <span>Original</span>
      <audio controls src="[original clip excerpt]"></audio>
    </div>
    <div class="cleaned">
      <span>Cleaned</span>
      <audio controls src="./assets/[session-id]/[id]-cleaned.wav"></audio>
    </div>
  </div>
  
  <p class="limitation-note">
    Note: [filler_count] filler segments removed. 
    Whisper timestamp precision is ~50–100ms — very short fillers 
    may not cut cleanly. Review before sharing.
  </p>
  
  <!-- Cleaned video if present -->
  [if cleaned video exists]
  <div class="cleaned-video">
    <p>Cleaned Video (speech-only cuts — no visual modification)</p>
    <video controls src="./assets/[session-id]/[id]-cleaned.mp4"></video>
    <p class="limitation-note">Body language is unchanged. Physical 
    presence improvements require practice, not post-processing.</p>
  </div>
</div>
```

### Section 7: TTS Reference Audio (if --tts flag)

```html
<div class="tts-section" [hidden if not generated]>
  <h2>Reference Audio: Corrected Delivery</h2>
  <p><strong>This is a synthesized reference voice — not your voice.</strong> 
  It demonstrates the corrected transcript at 155 WPM with strategic pauses.</p>
  <audio controls src="./assets/[session-id]/[id]-tts-reference.wav"></audio>
</div>
```

### Section 8: Moments to Replicate

**Visually distinct from Section 4** — different background color, "positive" visual treatment.

```html
<div class="moments-to-replicate">
  <h2>Moments to Replicate</h2>
  <p class="section-intro">
    These [N] moments from your recording demonstrate communication patterns associated with professional credibility.
    Study them — they are what to reproduce, not what to avoid.
  </p>
  
  [if fewer than 3 moments found]
  <p class="honest-note">
    Fewer than 3 qualifying positive moments were identified in the analyzed 
    segments. This is honest feedback — the threshold was not lowered to 
    manufacture positives.
  </p>
  
  [for each positive finding]
  <div class="replicate-card positive">
    <div class="card-header">
      <span class="timestamp">[timestamp]</span>
      <span class="signal-type">[signal_type]</span>
      <span class="pillar">[pillar]</span>
    </div>
    [media element]
    <div class="annotation">[annotation — 2–3 sentences]</div>
    <div class="replication-note">
      <strong>To replicate:</strong> [replication_note]
    </div>
  </div>
</div>
```

### Section 9: Summary Recommendations

Top 3, ranked by research-documented association with professional credibility:

```html
<div class="recommendations">
  <div class="recommendation-card rank-[1/2/3]">
    <span class="rank">#[N] Priority</span>
    <div class="what-to-stop">
      <strong>Stop:</strong> [behavior with example]
    </div>
    <div class="what-to-start">
      <strong>Start:</strong> [replacement behavior]
    </div>
    <div class="how-to-practice">
      <strong>Practice:</strong> [concrete drill]
    </div>
    <div class="expected-impact">
      <strong>Impact:</strong> [pillar + why]
    </div>
  </div>
</div>
```

### Section 10: Selection Map (videos > 20 min only)

SVG or Canvas timeline showing:
- Full video duration (horizontal axis)
- Target speaker active segments (green)
- Deficit selected windows (orange, with score)
- Positive selected windows (blue)
- Locked windows (yellow, with reason)
- Excluded windows (grey)

Render only if `total_duration_seconds > 1200`.

### Section 11: Signal Strength vs. Audience Reception

**MANDATORY. Never optional. Never collapsed by default. Never moved to footer.**

```html
<div class="signal-reception-section" id="signal-reception">
  <h2>Signal Strength vs. Audience Reception</h2>
  
  <p>This tool identifies communication patterns documented in research as associated with professional credibility
  against established frameworks (Hewlett, 2023; Burgoon et al., 2021).
  It does not — and cannot — predict how those signals will be received 
  by any specific audience.</p>
  
  <details open>
    <summary>The Double Bind</summary>
    <p>Assertiveness, declarative language, and vocal authority — the same 
    signals this tool recommends developing — may be received differently 
    depending on audience assumptions about the speaker. Women who exhibit 
    strong authority signals are sometimes penalized for "violating" 
    audience expectations, while identical signals from men are rewarded.</p>
    <p class="citation">Sources: Hewlett (2023); Trzebiatowski, McCluney & Hernandez 
    (2022, Organization Science); Eagly & Karau (2002)</p>
  </details>
  
  <details open>
    <summary>Framework Bias</summary>
    <p>The frameworks this tool uses were developed primarily from research 
    on corporate leadership environments that are not demographically 
    representative. They reflect what those environments currently 
    recognize and reward — which research documents as
    partially aligned with white male norms.</p>
    <p class="citation">Source: Flink, Smith & Coley (2024, Truist Leadership Institute)</p>
  </details>
  
  <details open>
    <summary>What This Means for Your Development</summary>
    <p>Developing strong communication patterns gives you maximum control over what you
    project. What you cannot control is how a specific audience receives 
    those signals. This tool closes the gap between your intent and your 
    signal — one half of the equation. Navigating audience reception is 
    the other half, and it requires context-specific judgment.</p>
  </details>
  
  [if context provided]
  <p class="context-note">Recording context provided: <em>[context_string]</em></p>
</div>
```

### Section 12: Attribution Footer

**MANDATORY. Every report.**

```html
<footer class="attribution">
  <h3>Framework Attribution</h3>
  <ul>
    <li>Hewlett, S.A. (2023). Executive Presence 2.0. HarperCollins. [Communication pattern research]</li>
    <li>Burgoon, J.K. et al. (2021). Nonverbal behaviors "speak" relational messages. 
        Frontiers in Psychology, 12, 624177. [Body language framework]</li>
    <li>National Center for Voice and Speech (NCVS). (2022). [Vocal delivery benchmarks]</li>
    <li>Patterson, M.L. et al. (2023). Four misconceptions about nonverbal communication. 
        Perspectives in Psychological Science. [Scope limitations]</li>
    <li>Flink, C., Smith, C., & Coley, S. (2024). Executive Presence: Disrupting What We Think We Know. 
        Truist Leadership Institute. [Critical perspective]</li>
    <li>Trzebiatowski, T., McCluney, C., & Hernandez, M. (2022). Managing the Double Bind. 
        Organization Science. [Gender reception research]</li>
    <li>Mehrabian, A. (1971). Silent Messages. [Emotional congruence reference only]</li>
    [if exemplar benchmarks used]
    <li>Exemplar benchmarks derived from: [exemplar_names_list]</li>
  </ul>
  <p class="disclaimer">This tool evaluates observable signals against documented frameworks. 
  It does not evaluate competence, character, or identity.</p>
</footer>
```

---

## Styling Notes

- Clean, professional sans-serif typography
- Color system: Deficit findings = amber/orange; Positive findings = teal/blue; Neutral = grey
- Scores displayed as filled/empty circles (●●●○○) not numerical only
- Section 11 background: slightly distinct to signal its importance — not alarming, but notable
- Mobile-responsive — report must be readable on phone screen
- No external CSS or JS dependencies — fully self-contained

---

## Benchmark Comparison Panel (if exemplar data available)

If `findings.json → benchmark_comparison` is not null:

Add a panel to Section 2 showing per-dimension comparison:
```html
<div class="benchmark-panel">
  <h3>Comparison to Exemplar Range</h3>
  <p>Based on [N] exemplar videos analyzed prior to your session.</p>
  [for each dimension]
  <div class="benchmark-row">
    <span>[dimension]</span>
    <div class="range-bar">
      [user score marker on scale vs. benchmark low–high range]
    </div>
    <span>Exemplar range: [low]–[high]</span>
  </div>
</div>
```

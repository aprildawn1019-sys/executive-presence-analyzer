# Roadmap

## v1.0 — Current Release

The tool identifies communication patterns in recorded video, cites research associations, provides specific recommendations, and generates a three-tab HTML report (Your Numbers / What to Change / What to Keep). All numeric benchmarks except WPM (140–160, NCVS 2022) are coaching proxies. No exemplar library. Personal baseline tracking available.

---

## v1.1 — Refinement

Items that improve v1 without new architecture.

### Face reference for speaker identification

**What:** Allow users to provide a photo of themselves for automatic speaker identification in multi-speaker videos, replacing the current audio-only voice matching or interactive CLI prompt.

**Why deferred:** v1 focuses on single-speaker and voice-reference matching. Face reference requires adding a face detection model (likely MediaPipe or similar), which is a new dependency chain.

**Requires:** Face detection library selection, Python subprocess for face embedding extraction, matching logic against video frames.

**Complexity:** Medium — new Python dependency, new matching path, but existing identify-speaker.js already handles the routing.

**Files:** `lib/pass-one/identify-speaker.js`, new `scripts/match-face.py`, `install.sh`, `requirements.txt`

---

### Sub-200ms filler cut quality

**What:** Improve cleaned audio quality for very short filler words (<200ms). Currently flagged with a warning but cuts may produce audible artifacts.

**Why deferred:** Whisper timestamp precision is ~50–100ms. Improving this requires either a higher-precision alignment model or post-processing smoothing on cut boundaries.

**Requires:** Evaluation of alignment models (WhisperX, wav2vec2-based forced alignment). May require expanding crossfade duration or adding silence padding for very short cuts.

**Complexity:** Low-medium — the cut logic in `clean-audio.js` is already parameterized. The work is in evaluating alignment quality.

**Files:** `lib/pass-two/clean-audio.js`, potentially new alignment script in `scripts/`

---

### Additional context environments

**What:** Expand beyond the current five context environments (corporate, board, media, podcast, keynote) to cover additional professional settings: academic, clinical/medical, legal, nonprofit/fundraising, sales.

**Why deferred:** Five environments cover the most common use cases. Each new environment requires researched double-bind note text with specific citations — not boilerplate.

**Requires:** Research review for each new environment's documented reception dynamics. Writing context-specific notes for hedging, conviction, and vocal authority dimensions.

**Complexity:** Low — the detection and injection infrastructure exists. The work is in writing accurate, cited note text.

**Files:** `lib/pass-two/generate-corrections.js` (CONTEXT_ENVIRONMENTS object), `SKILL-claude-api.md`

---

### Pace normalization in cleaned audio

**What:** When any 30-second window exceeds 180 WPM, apply atempo filter to slow the cleaned audio to ~157 WPM. Currently documented in SKILL-media.md but implementation is partial — only triggers on extreme pace.

**Why deferred:** Pace normalization changes the speaker's natural delivery cadence. Needs careful UX: should be opt-in, clearly labeled, and never the default.

**Requires:** Decision on UX (flag? per-window? whole-file?), implementation of windowed atempo in `clean-audio.js`.

**Complexity:** Low — ffmpeg atempo filter is already used. The work is in the windowed application logic.

**Files:** `lib/pass-two/clean-audio.js`

---

### Appearance dimension

**What:** Video framing quality analysis — camera angle, lighting, background. Explicitly limited to framing, not clothing, grooming, or demographic factors. Hewlett (2023) weights Appearance at 5% of the communication framework.

**Why deferred:** Low impact (5% weighting), high sensitivity (any appearance analysis risks overreach). Needs careful scoping to stay within framing quality only.

**Requires:** Clear specification of what "framing quality" means in measurable terms. Likely limited to: camera height relative to eye line, background clutter detection, lighting consistency.

**Complexity:** Medium — requires new frame analysis prompts and possibly algorithmic checks for camera angle.

**Files:** `prompts/visual-deficit.txt`, `prompts/visual-positive.txt`, `lib/pass-two/analyze-visual.js`, `generate-report.js`

---

## v2 — Exemplar Library

The central v2 feature: analyzing recordings of recognized communicators to derive empirical benchmark ranges that replace the current coaching proxy thresholds.

### Exemplar curation and selection

**What:** Select 8–12 videos of recognized communicators spanning five contexts (keynote, podcast, panel, media, board). At least 3–4 must be speakers who demonstrably navigate the double bind. Run each through the full pipeline.

**Why deferred:** This is a human curation decision. The tooling is ready — `scripts/build-benchmarks.js`, the `--exemplar` flag design, the calibration protocol in SKILL-exemplars.md. What's missing is April's selection of specific communicators and videos.

**Requires:** Video selection (minimum 8 min, maximum 30 min, clear audio), HuggingFace model access for diarization, Anthropic API budget for 8–12 full pipeline runs. Candidate list in SKILL-exemplars.md is intentionally blank.

**Complexity:** Low (technical) / High (curation judgment) — the code path exists. The work is in selecting defensible exemplars and reviewing calibration flags.

**Files:** `SKILL-exemplars.md` (candidate list + entries), `data/exemplars/` (output), `scripts/build-benchmarks.js`

---

### Benchmark derivation from exemplar data

**What:** After exemplar runs complete, derive per-context benchmark ranges (low/median/high) for each dimension and metric. Write to `data/exemplar-benchmarks.json`. These ranges replace coaching proxy thresholds in user reports.

**Why deferred:** Depends on exemplar curation completing first. The build-benchmarks.js script is written and ready.

**Requires:** Completed exemplar runs (at least 2 per context type). Review of calibration flags — any recognized communicator scoring anomalously low triggers rubric investigation before inclusion.

**Complexity:** Low — `scripts/build-benchmarks.js` is complete. Run it after exemplar data exists.

**Files:** `scripts/build-benchmarks.js`, `data/exemplar-benchmarks.json` (output)

---

### Benchmark comparison in reports

**What:** Restore the `compareToBenchmarks()` function removed in v1. When exemplar benchmarks exist, show per-metric comparison in the "Your Numbers" tab: user value vs. exemplar range for the matched context.

**Why deferred:** No exemplar data to compare against. The function was designed, implemented, then removed because it had no data source.

**Requires:** Populated `data/exemplar-benchmarks.json`. Context matching logic (already designed in the removed function). Report UI for displaying ranges alongside user metrics.

**Complexity:** Medium — the function needs to be restored, the metric cards need a "vs. exemplar range" display, and the badge system needs a third status ("exemplar-derived").

**Files:** `lib/pass-two/generate-corrections.js`, `generate-report.js`, `templates/report.html`

---

### Calibration flag review process

**What:** After all exemplars are analyzed, review the score distribution for calibration anomalies. Any recognized communicator with anomalously low metrics triggers investigation — the problem may be in the rubric, not the communicator.

**Why deferred:** No exemplar data exists yet.

**Requires:** Completed exemplar runs. Human review of dimension-level metrics. Decision framework for when to adjust thresholds vs. flag the exemplar as an outlier (bad audio, atypical format, etc.).

**Complexity:** Low (technical) / Medium (judgment) — reviewing outputs and deciding whether to adjust thresholds requires domain expertise.

**Files:** `SKILL-exemplars.md` (calibration protocol), `data/exemplars/*.json`, potentially `lib/pass-one/signal-density.js` if thresholds need adjustment

---

### Exemplar-derived badge status

**What:** Add a third benchmark badge: "exemplar-derived" (distinct from "research-derived" and "coaching proxy"). Metrics with exemplar-backed ranges get this badge, signaling they're grounded in real human performance data.

**Why deferred:** No exemplar data. Badge system supports two statuses currently.

**Requires:** Exemplar benchmarks populated. Badge design (color, label). Decision on which metrics get upgraded from proxy to exemplar-derived.

**Complexity:** Low — badge rendering infrastructure exists. Adding a third status is straightforward.

**Files:** `generate-report.js`, `templates/report.html`, `SKILL-report.md`

---

## v3 — Longitudinal and Multi-Session

### Session-over-session trend analysis

**What:** Track metrics across multiple sessions (not just one baseline) and show trend lines — filler rate declining over 5 sessions, hedge rate plateau, etc. Currently limited to single baseline comparison.

**Why deferred:** v1 baseline tracking is a single snapshot. Trend analysis requires a session history store and chart rendering.

**Requires:** Session history JSON (append-only log of per-session metrics). Chart library or inline SVG generation for trend visualization. Decision on storage format and location.

**Complexity:** Medium — the metrics are already computed. The work is in storage, retrieval, and visualization.

**Files:** `analyze.js` (session logging), `generate-report.js` (trend rendering), `templates/report.html` (chart CSS/SVG), new `data/session-history.json`

---

### Context-aware pattern comparison

**What:** Compare the user's patterns across different contexts — "your filler rate in board presentations vs. podcasts." Requires multiple sessions tagged with different contexts.

**Why deferred:** Requires session history (v3 prerequisite) and enough sessions across contexts to make comparison meaningful.

**Requires:** Session history store with context tagging. Comparison logic. Report section or standalone comparison view.

**Complexity:** Medium-high — cross-session comparison with context matching is a meaningful data pipeline addition.

**Files:** `analyze.js`, `generate-report.js`, new comparison module

---

### Real-time practice mode

**What:** Live audio analysis during practice sessions — count fillers and hedges in real time with audio feedback. Not retrospective analysis of a recording.

**Why deferred:** Fundamentally different architecture — requires streaming audio input, real-time Whisper, and a live feedback UI. v1 is entirely retrospective.

**Requires:** Streaming Whisper integration (whisper.cpp supports streaming). Real-time filler/hedge detection from the existing token lists. Audio or visual feedback mechanism (terminal beep, overlay, etc.).

**Complexity:** High — new input pipeline, new UI paradigm, real-time processing constraints.

**Files:** New module entirely. Reuses `FILLER_TOKENS` and `HEDGE_PHRASES` from `signal-density.js`.

---

### Multi-language support

**What:** Analyze recordings in languages other than English. Currently hardcoded to English Whisper models and English-language token lists.

**Why deferred:** Token lists (fillers, hedges, ownership patterns) are English-specific. Research frameworks (Hewlett, Burgoon) were developed in English-language contexts. Translation is not just linguistic — the communication norms differ.

**Requires:** Per-language token lists. Per-language Whisper models. Research review of whether the same communication frameworks apply cross-culturally (they may not). Decision on which languages to support first.

**Complexity:** High — not a translation task but a cultural adaptation task. Each language needs its own validated pattern set.

**Files:** `lib/pass-one/signal-density.js`, `lib/pass-one/positive-signal-scan.js`, `prompts/*.txt`, `analyze.js` (model selection), new `data/languages/` directory

---

### Custom pattern libraries

**What:** Allow users or organizations to define custom pattern token lists — adding industry-specific jargon, organizational hedges ("per the committee's guidance"), or domain-specific ownership language.

**Why deferred:** v1 uses fixed token lists derived from research. Custom patterns require a configuration layer, validation, and a way to merge custom tokens with the base set without breaking detection logic.

**Requires:** Configuration file format (JSON/YAML). Merge logic for custom + base token lists. Validation that custom tokens don't conflict with base patterns.

**Complexity:** Medium — the detection code already iterates over token lists. The work is in the configuration and merge layer.

**Files:** `lib/pass-one/signal-density.js`, `lib/pass-one/positive-signal-scan.js`, new config file format

---

### pyannoteAI commercial diarization (paid tier only)

**What:** Replace the open-source `pyannote/speaker-diarization-3.1` with pyannoteAI's commercial offering for faster, more accurate speaker separation.

**Why deferred:** The tool's core design principle is free local processing with no external API costs beyond Anthropic. pyannoteAI is a hosted commercial service. Only relevant if the tool moves to a paid tier.

**Requires:** Paid tier decision. pyannoteAI API integration. Cost model evaluation (per-minute pricing vs. current zero-cost local inference).

**Complexity:** Low — the diarization interface is already abstracted behind `scripts/diarize.py`. Swapping the backend is straightforward.

**Files:** `scripts/diarize.py`, `install.sh`, `requirements.txt`

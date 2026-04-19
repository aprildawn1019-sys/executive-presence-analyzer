# CONTEXT.md — Communication Pattern Analyzer
## Design Rationale and Origin

---

## What This Tool Is

The Communication Pattern Analyzer is a locally-run, retrospective video and audio analysis tool that identifies specific communication patterns in recorded video or audio and generates a structured HTML coaching report with quantified metrics, embedded evidence clips, before/after transcript corrections, and a cleaned audio output of the user's own voice with verbal disfluencies removed.

**Critical framing:** This tool is a communication pattern analyzer, not an executive presence assessment tool. It identifies observable communication behaviors and provides research context about what those behaviors are associated with in professional leadership contexts. It does not score executive presence, measure perceived authority, or predict audience reception. Any assessment of executive presence requires calibration against humans with demonstrated high EP — without that calibration, scoring is misleading. The exemplar library (SKILL-exemplars.md) is the prerequisite for any future assessment capability and is being built in parallel.

It is designed to be freely distributable. Users supply their own Anthropic API key. All other processing (speaker diarization, audio transcription, frame extraction, evidence clip generation, audio cleaning, optional TTS) runs locally at no cost.

---

## Origin: How This Tool Was Conceived

This tool was designed in a conversation between April Dawn, PhD (product and portfolio executive, active in VP/Head of Product job search, with a background in research science and AI-enabled SaaS) and Claude (Anthropic).

### The conversation thread

**Starting question:** Is there a published Claude skill for improving public speaking?
*Answer: No. The available skill library covers document creation, file handling, and frontend development — not communication coaching.*

**Follow-on:** Can video be used to evaluate executive presence — including stutters, filler words, and presence signals?
*Answer: Yes, with a feasible pipeline: ffmpeg for frame extraction, Whisper for audio transcription, Claude vision API for body language analysis, and transcript analysis for verbal patterns.*

**Design question:** Should this be built in Claude Code?
*Answer: Yes — Claude Code enables full ffmpeg + Whisper integration (no domain restrictions), persistent output, and a real tool rather than a one-time demo. An Artifact POC was suggested as a first step to validate usefulness before investing in the full build.*

**Shareability question:** Can this be made available as a standalone tool for others?
*Decision: Build as a Claude Code project distributed on GitHub. Standalone HTML option (with ffmpeg.wasm) was considered but rejected in favor of Claude Code for richer audio/transcription capabilities.*

**Scope decision:** April specified:
- Tool is for **retrospective evaluation** of already-recorded video — not live/synchronous
- **Soundtrack must be included** in analysis (not just visual frames)
- All **executive presence scoring must be grounded in published best practices** — specifically the most universally used expert or paradigm first, with other well-respected sources added for additional value
- Tool should be **freely available** — no external API costs beyond Anthropic

**Why Whisper is needed:** Discussed explicitly. Manual transcripts lack word-level timestamps, meaning pacing, pause patterns, and filler word placement cannot be derived. Whisper transcribes what was actually said, unedited — capturing the raw disfluencies that are the primary signal for presence analysis. Cleaned or edited transcripts uploaded manually lose exactly the data the tool needs.

**How video body language is analyzed:** Claude receives still frames extracted by ffmpeg — not raw video. Claude's vision API evaluates posture, eye contact, gesture, facial expression, and spatial presence from images. This combines detection and interpretation in one step without requiring a dedicated computer vision library.

**Frame interval rationale:** 3-second default was questioned. Analysis determined that gesture cycles and eye contact breaks happen faster than 3 seconds. Decision: replace fixed interval with **transcript-driven dynamic extraction** — 5-second baseline within selected windows plus one frame at each filler word timestamp. Targets analysis at high-signal moments rather than sampling blindly.

**Video sample length:** Discussed in depth. Minimum viable: 3–5 minutes. Sweet spot: 8–12 minutes. Diminishing returns beyond 15–20 minutes. Decision: recommended input 8–12 minutes; dynamic selection for videos over 20 minutes; hard cap prompt at 45 minutes.

**Dynamic moment selection:** Rather than fixed time-slice sampling (first 5 / middle 5 / last 5 minutes), the tool builds a signal-density map from the transcript first, then selects the highest-scoring 30-second windows up to a 15-minute budget. Always locks first 90 seconds and last 90 seconds. Enforces minimum 60-second spacing between windows to prevent over-clustering on a single dense section. Selection rationale is shown transparently in the report.

**Positive feedback — alignment and pressure test:** Before specifying positive feedback, the qualitative and quantitative markers of strong executive presence were explicitly defined per framework:

- *Gravitas positives:* Declarative ownership clusters (3+ consecutive sentences, no hedging, first-person ownership), conviction spikes (single high-ownership declarative sentences), zero hedging rate, composed pace within 10% of personal baseline, strategic pause frequency
- *Communication positives:* Eye contact >70% of frames, deliberate pace deceleration on key claims, claim-first sentence structure, filler-free transitions, strategic pause placement preceding main points, vocal variety markers
- *Body language positives:* Open/expansive posture >70% of frames, purposeful gestures visible and amplitude-matched, head stability, physical stillness coinciding with key claims

The idea of adding positive feedback was then pressure-tested. Three risks identified: (1) dilution — if positive and negative moments share the same pool, the report gets longer and noisier; (2) false positives at the window level — a good sentence embedded in a bad window would generate misleading praise; (3) credibility risk — generic or unearned positives contaminate trust in the negative findings.

All three risks resolved by a single design decision: **positive and negative moment selection must be entirely independent.** The deficit density map is optimized to find problems; it must not be used for positive selection. Instead, a separate positive signal scan runs across the full transcript with its own scoring algorithm, its own selection logic, and its own hard cap (3–5 moments maximum).

The positive scan covers three mirrored categories: Verbal Authority positives (declarative clusters, conviction spikes, filler-free transitions — weighted 45%); Vocal Delivery positives (controlled pace windows, strategic pause + claim combinations, pace-for-emphasis moments — weighted 35%); Structural Strength positives (strong openings, strong Q&A responses, strong recoveries — weighted 20%).

The section is framed as **"Moments to Replicate"** — explicitly prescriptive, not congratulatory. Each card contains the specific signal, the research framework pillar it relates to, an embedded evidence clip, a 2–3 sentence annotation explaining what makes the moment work, and one replication note. Generic praise is explicitly prohibited in the Claude prompt. If fewer than 3 qualifying positive moments are found, the report states this honestly rather than lowering the threshold to manufacture positives.

Positioning in the report: deficit observations and corrections appear first (Sections 3–7), Moments to Replicate appear after (Section 8), Summary Recommendations follow (Section 9). User processes what to fix before seeing what to preserve — the sequencing reinforces the coaching intent.: it selected exclusively for *verbal disfluency* (fillers, pace, pauses) and would systematically underselect moments of hedging language, weak authority constructions, and structurally important transitions. A speaker who hedges fluently at normal pace would score near zero and be excluded from analysis despite exhibiting a primary Gravitas deficit.

Decision: redesign into three explicit categories with independent weights:

- **Category 1 — Verbal Disfluency (35%):** Filler word clusters, pace deviation from personal baseline (both rush and stall), unstrategic mid-sentence pauses.
- **Category 2 — Verbal Authority Signals (40%):** Hedging phrase density, passive voice ratio, uptalk/interrogative endings, over-qualification ratio, conviction language ratio. Given highest category weight because Gravitas is 67% of the Hewlett framework and these signals are its primary transcript-detectable markers.
- **Category 3 — Structural Importance (25%):** Topic openings, Q&A transitions, recovery moments, strategic pause presence. Selected regardless of disfluency or authority signal level.

Two floor rules prevent systematic underselection: (1) any window with hedging rate >2.0/min is automatically eligible; (2) any Q&A transition or recovery moment window is automatically locked. Diversity check ensures at least one window from each top-quartile category is included. Frame extraction updated to tag trigger type per frame (baseline | filler | hedge | qa-transition | recovery) — visible in the report so the user knows why each moment was captured.

**Speaker isolation:** Multi-speaker video (podcasts, panels, interviews) requires filtering to the target speaker only. Decision: add pyannote.audio speaker diarization as a Pass One step. User identifies their speaker label via interactive CLI prompt or voice reference clip. Visual isolation handled by injecting user's self-description into Claude's analysis prompt (v1); face reference image is a v2 enhancement.

**Build platform:** macOS (Apple Silicon primary). Simplifies all dependencies via Homebrew; whisper.cpp gets Core ML acceleration; no Windows toolchain issues.

**Output format decisions:** Discussed in detail. Four ideas evaluated:

1. *Quantified metrics* — Added. Filler rate/min, WPM baseline vs. peak, hedge phrase breakdown, pause count/duration, eye contact ratio, posture consistency. All derivable from existing data; no new tooling.

2. *Embedded evidence clips* — Added. ffmpeg extracts 10–15 second video clips and 10–20 second audio clips at flagged timestamps. Embedded as `<video>` and `<audio>` elements in each observation card. User sees and hears exactly what was flagged without leaving the report. Evidence is embedded inline, collapsible, and immediately playable. No framework dependency required; opens in any browser.

3. *Before/after transcript rewrites* — Added. Claude rewrites flagged passages in the synthesis pass — fillers and hedges removed, declarative structure applied, word count reduction shown explicitly. Generated at zero additional cost as a prompt output.

4. *Cleaned audio output* — Added. ffmpeg surgically cuts filler word segments at Whisper timestamps and closes gaps with crossfade. User hears their own voice, their own content, with the verbal noise removed. Optional pace adjustment via `atempo` filter on rushed segments. This is the highest-value coaching output in the tool — more instructive than any synthetic model.

5. *Cleaned video output* — Added as optional `--clean-video` flag. Syncs video cuts to audio cuts. Speech-only edits; no visual modification of body language.

6. *TTS reference audio* — Added as optional `--tts` flag. Kokoro TTS renders the corrected transcript at 155 WPM with strategic pauses. Free, local, no API key. Clearly labeled as a reference voice, not a model of the user's voice.

**AI-generated video modeling ideal presence:** Pressure-tested in depth. Two sub-cases evaluated:
- *Generic avatar (stock person):* Rejected. Watching a generic avatar deliver corrected content adds marginal coaching value over reading the corrected transcript. You already know what someone else doing it well looks like.
- *Digital twin (user's own likeness via HeyGen):* More genuinely valuable — seeing yourself presenting better has psychological impact that a generic model does not. HeyGen Avatar IV quality is strong; API integration is manageable; per-use cost ~$2–18 for a 2–3 minute clip. However, this models verbal/audio corrections only — HeyGen cannot modify posture, eye contact, or gesture in the source video. Since the cleaned audio output achieves the verbal coaching goal at zero cost, the digital twin adds marginal incremental value insufficient to justify the added dependency, API cost, and complexity for a free distribution tool. **Decision: Avatar feature abandoned.** Cleaned audio is the right baseline; digital twin can be reconsidered if the tool evolves into a paid tier.

**Source review — all frameworks audited against current literature:**

Before finalizing the spec, all primary sources were reviewed for current relevance and evidentiary status. Key decisions:

- *Hewlett (2014) vs. EP 2.0 (2023):* EP 2.0 (2023) is now the primary citation throughout. The 2014 original is retained as a historical baseline only. The underlying pillar structure and weights are unchanged across both editions, which confirms their robustness.

- *Cuddy (2010/2015) downgraded from primary to supporting citation:* The original lead author (Dana Carney) publicly disavowed the hormonal and behavioral outcome claims after multiple failed replications. Citing Cuddy as a primary body language source created credibility risk. Decision: retain Cuddy solely for the replicated postural feedback effect on felt confidence — the one finding supported by preregistered replications. All body language dimensions in the spec are now organized around Burgoon et al. (2021) instead.

- *Burgoon et al. (2021) added as primary body language source:* Peer-reviewed, published in *Frontiers in Psychology*, machine-learning-validated. Covers dominance-submission, composure-nervousness, and trust-distrust signals from facial, head, postural, and vocal behavior. Provides the same coverage as Cuddy but on solid evidentiary footing. Also covers vocal relational signals, making it a unified source for both visual and vocal analysis dimensions.

- *Moxie Institute replaced by NCVS (2022) for WPM benchmarks:* Moxie Institute is a coaching firm, not a research institution. Citing it as a research source was inaccurate. The NCVS (2022) is the correct source for the 140–160 WPM benchmark. The benchmark itself is unchanged.

- *Patterson et al. (2023) added as scope limitation reference:* This 2023 peer-reviewed paper in *Perspectives on Psychological Science* documents that individual nonverbal cues do not have fixed or universal meanings. Added to Known Limitations to proactively bound the tool's observational claims.

- *Truist Leadership Institute (2024) added as critical perspective:* Documents the Western corporate bias in EP frameworks and evidence that EP is more frequently attributed to white men than other groups. Added to Known Limitations and attribution footer to acknowledge the limitations of the frameworks the tool uses — this strengthens rather than weakens credibility.

- *Mehrabian usage unchanged:* The narrow emotional-congruence usage is correct. Added a note that broad application is not supported by current peer-reviewed evidence, per Patterson et al. (2023).

Body language dimensions throughout the spec (scorecard, visual metrics, positive signal scan, Claude API prompt) were updated to use Burgoon et al.'s three relational dimensions as the organizing framework.

**Gender differences and the double bind — research review and design decisions:**

A targeted review of gender research was conducted before finalizing the spec. The core finding: several of the communication signals this tool evaluates — assertiveness, declarative language, reduced hedging, vocal authority — sit directly in the path of what research calls the "double bind" for women in leadership.

<br>

*The double bind defined:* Women who conform to feminine stereotypes are perceived as lacking leadership qualities; women who adopt authority signals are perceived as violating those stereotypes and face a likeability penalty. The identical behavior that earns a man the label "decisive" may earn a woman the label "aggressive." This is documented in Hewlett's own research: "A woman who shows teeth — who is decisive, assertive, and willing to hold her ground — risks being perceived as a bitch, or noncooperative." (Hewlett, 2014/2023)

<br>

*Three design options evaluated:*

1. **Gender-adjusted scoring** — lower thresholds for hedging etc. for women. Rejected as paternalistic. It assumes women can't or shouldn't develop the same communication signals as men, which reinforces the exact bias it's trying to acknowledge. It also makes the coaching weaker.

2. **Ask for gender, then modify recommendations** — user declares gender; tool adjusts. Rejected for v1. Asking for gender creates friction and assumptions. The user knows their own gender and context; the tool doesn't need to.

3. **Context-aware recommendations with double-bind disclosure** — scoring and detection unchanged; recommendations in affected signal categories include a contextual note about documented reception differences; user provides optional audience context via `--context` flag. **Selected.**

<br>

*What was built:*

- `--context` flag added to CLI: user provides 1–2 sentence description of the recording situation (e.g., "panel interview for VP role at a large enterprise company"). This is injected into the Claude analysis prompt and displayed in the report header. It describes the *situation*, never the *speaker* — the tool never asks for demographic information.

- Three specific signal categories receive double-bind-aware recommendation framing in the Claude API prompt: **hedging language**, **conviction/assertiveness language**, and **vocal authority**. These notes are appended to *recommendations* only — scores are identical for all users.

- The double-bind framing synthesizes Hewlett (2023), Trzebiatowski, McCluney & Hernandez (2022, *Organization Science*), Eagly & Karau (2002), and Heilman (2001). It tells the user: the recommendation (develop this signal) is correct; here is the documented reception asymmetry you should be aware of when navigating specific audiences.

- **Section 11** added to the report: "Signal Strength vs. Audience Reception" — a named, always-visible section (never a footnote) that explains the gap between signal strength and audience reception, documents the double bind, names the research framework bias, and tells the user what the tool can and cannot do. This section appears in every report regardless of context.

- Attribution section updated with three gender research citations: Trzebiatowski et al. (2022), Eagly & Karau (2002), Heilman (2001).

<br>

*The principle underlying all of these decisions:* The tool's job is to help users develop the strongest possible communication signal and to be honest about the documented constraints on how that signal will be received. Both things are true simultaneously. Softening the coaching to avoid the double bind would be dishonest and would make the tool less useful. Ignoring the double bind entirely would be dishonest in the other direction. The solution is to do both: coach strongly, disclose honestly.

**Fundamental reframe — from executive presence assessment to communication pattern analysis:**

A foundational design review identified two principles that invalidated the original assessment framing:

1. **Any executive presence assessment requires calibration against humans with demonstrated high EP.** Without that calibration, scoring thresholds are invented, not empirically derived. Presenting invented thresholds as an assessment is misleading to users.

2. **Recommendations must be actionable and measurable in ways that actually help users improve.** The causal chain from "reduce hedging" to "higher perceived credibility" is asserted by the frameworks, not validated by this tool. The tool can identify patterns and cite research associations — it cannot validate outcomes.

These two principles drove a complete reframe: the tool is a **communication pattern analyzer**, not an executive presence assessment tool. It identifies specific observable communication behaviors, describes what published research says about each behavior's association with professional credibility in leadership contexts, provides specific measurable recommendations, and tracks behavior metrics across sessions. No score is assigned. No executive presence level is claimed.

**"Perceived authority" removed as a framing concept:**

The phrase "perceived authority" was used in early spec drafts to describe what the tool measures. This was challenged and found to be inaccurate. The tool measures **observable communication signals** — what the speaker does. It does not measure how any audience perceives those signals. "Perceived authority" implies knowledge of audience reception that the tool does not have.

Every place the tool uses this framing has been replaced with: "specific communication behaviors that research associates with professional credibility in leadership contexts." The qualifications matter: "research associates" (not "produces"), "professional credibility" (not "authority"), "in leadership contexts" (not universally).

**Scoring scale removed:**

The 1–5 numerical scoring scale was removed because:
- Thresholds were derived from judgment, not empirical data
- No published research establishes quantitative scoring thresholds for these communication dimensions
- The only research-derived quantitative benchmark in the entire framework is the NCVS 140–160 WPM range — everything else was invented
- Presenting invented thresholds as scores implies false precision
- Score variance on subjective dimensions (up to 1.0 across runs on conviction language) makes session-over-session comparison unreliable

The scale is replaced with raw metrics as the primary comparison layer. Raw metrics (filler rate/min, hedge rate/min, WPM, pause count) are algorithmic and consistent across sessions. Pattern findings are descriptive. Directional indicators (above/approaching/below benchmark) replace numerical scores where comparison is needed.

**Behavioral anchors and score labels discarded:**

The 1–5 behavioral anchors and labels ("Significantly undermines," "Noticeably detracts," "Developing," "Strong signal," "Exemplary") were discarded along with the scoring scale. They were derived from the frameworks qualitatively but not validated quantitatively. They are documented here as a design path that was explored and rejected — not as a future option.

**Language audit required:**

All instances of "executive presence," "perceived authority," "EP score," "EP signal," and "leadership presence" in tool output must be replaced with language that accurately describes what is measured. Every claim must be traceable to a specific cited source. The tool describes research associations, not causal outcomes.

**Report structure rebuilt as coaching document:**

The scorecard table, overall score, and pillar scores are removed. The report is rebuilt around three sections:
1. **Pattern Inventory** — all detected patterns with raw metrics, research context, and session-over-session comparison where a baseline exists
2. **Priority Patterns** — 3–5 patterns most worth addressing first, ranked by frequency and research-documented association with professional credibility, with before/after corrections and cleaned audio
3. **Replication Moments** — 3–5 moments demonstrating strong patterns, framed prescriptively as what to consciously reproduce

**Exemplar library reinstated as v1 parallel workstream — gated:**

The decision to remove the exemplar library from v1 was reversed. The user's core need — comparison to quality communicators — cannot be met without empirical benchmark data. The exemplar library is reinstated as a parallel build workstream with four prerequisite conditions before reinstatement:

1. Consistency test passes (redesigned for pattern analyzer — see below)
2. Language audit complete and confirmed
3. Report structure final (three-section coaching document)
4. Context categories locked

The exemplar library is the prerequisite for any future assessment capability. Benchmark ranges from exemplar data will replace research-proxy benchmarks once available. Until then, benchmarks are drawn from published research (NCVS WPM ranges, coaching literature hedge rate norms) and clearly labeled as research-derived proxies, not empirically validated cutoffs from human exemplars.

**Consistency test redesigned for pattern analyzer:**

The original consistency test was designed to validate 1–5 score variance. The scoring scale was removed in the reframe, making that test irrelevant. The test was redesigned around two layers that match what the reframed tool actually produces:

**Layer 1 — Metric consistency (algorithmic, near-zero variance expected):**
Filler rate, hedge rate, WPM, pause counts, and pattern detection counts are computed algorithmically from the transcript — not by Claude. These should be identical across runs within a small tolerance (±0.05/min for rates, ±2 WPM for pace). Variance here is a code bug, not an LLM variance issue. Layer 1 passed 15/15 — all metrics identical across 3 runs, zero variance.

**Layer 2 — Pattern consistency (Claude-generated, restructured into two tiers):**

Layer 2 was further restructured after testing revealed a meaningful distinction between two types of pattern detection:

*Layer 2a — Tier 1 deterministic-backed dimensions (gated):*
Hedging_language, filler_words, and conviction_language are backed by explicit token detection in the transcript before Claude sees them. They should appear in all 3 runs — a miss is a real failure and blocks the gate. These passed.

*Layer 2b — Tier 2 judgment-only dimensions (informational, not gated):*
Dimensions like clarity_structure require Claude to evaluate sentence structure holistically — a genuine interpretive judgment that will vary between runs. clarity_structure appeared in 2 of 3 runs, failing the ≥2 threshold under the original design. Rather than raising the threshold to =3 (which would silently ignore genuine inconsistency) or keeping ≥2 (which incorrectly treats judgment dimensions the same as token-detected ones), the test was restructured: Tier 2 dimensions are documented across runs but not gated. Their variability is disclosed to the user in the report as "observed pattern" rather than "detected pattern" to signal the difference in certainty level.

**Why positive moment timestamp variance is expected behavior, not instability:**
The pattern consistency test initially flagged positive moment timestamps as unstable — different specific moments selected across runs. This was investigated and determined to be correct behavior, not a bug. When five qualifying instances of a pattern exist in a transcript, Claude selects the three most illustrative. A different run may select a different three — all five are real, none of the selections is wrong. The variance is in prioritization judgment, not in detection. Forcing timestamp stability would require over-constraining Claude's judgment in ways that degrade coaching quality (always selecting the first instance regardless of instructiveness). Layer 2 therefore validates pattern type consistency only — same pattern types identified across runs — not which specific instances are selected.

**Gate status at time of writing:**
- Layer 1 metric consistency: PASSED — 15/15, zero variance
- Layer 2a Tier 1 pattern consistency: PASSED — hedging_language, filler_words, conviction_language consistent across all 3 runs
- Layer 2b Tier 2 informational: clarity_structure appears in 2/3 runs — documented as judgment-dimension variability, not a gate failure
- Language audit: PASSED
- Report structure: PASSED — three-section coaching document confirmed
- Context categories: PASSED — five environments locked

**Three-category metrics structure — language patterns, vocal delivery, physical presence:**

The verbal/non-verbal binary was evaluated as a user-facing organizing structure for the metrics display. The binary is almost right but misses a meaningful distinction within the verbal channel that has direct impact on how users practice.

*The core insight:* Verbal and non-verbal require completely different practice approaches. But within verbal, word choice (language patterns) and vocal delivery (pace, pausing) also require different practice approaches — one is practiced at a desk by reading and speaking, the other is practiced with headphones by listening and recording. Conflating these into a single "verbal" category obscures a real distinction.

*The three categories and their practice contexts:*

**Category 1 — Language Patterns** (Hewlett, 2023)
What words the speaker chooses and how they structure them. Practiced at a desk: read the corrected transcript, practice specific phrasings, record and compare. Metrics: filler rate, hedge rate, passive voice ratio, uptalk ratio, over-qualification ratio, conviction language ratio, declarative ownership rate, conviction spike count, longest hedge-free stretch.

**Category 2 — Vocal Delivery** (Burgoon et al., 2021; NCVS, 2022)
How the speaker's voice sounds — pace, rhythm, pausing as relational signals. Practiced with headphones: listen to cleaned audio, record short passages targeting pace control, practice the pause-then-claim structure. Metrics: baseline WPM, peak WPM, stall WPM, pace variance, strategic pause count, strategic pause ratio, unstrategic pause count, longest filler-free stretch, strategic pause + claim combos.

**Category 3 — Physical Presence** (Burgoon et al., 2021)
What the speaker's body does on camera. Practiced on camera: record and watch back with sound off, physical conditioning, mirror work. Metrics: eye contact ratio, dominance posture ratio, composure stillness ratio, trust signal cluster count, gesture purposefulness. In audio-only mode: not analyzed — video required.

*Why this was built (not deferred):* Unlike the Hewlett/Burgoon report restructure — which had zero user-facing coaching value — this change directly answers a question users have after reading their report: where do I focus my practice energy and how? Build cost is low (report display and metrics grouping change, no schema change). User value is immediate.

*Framework attribution unchanged:* The three category labels are user-facing practical guidance. The Hewlett/Burgoon framework attribution badges on individual metrics remain correct and unchanged. Hewlett governs Category 1. Burgoon governs Categories 2 and 3. NCVS provides quantitative thresholds within Category 2.

*Eye contact:* Sits in Category 3 (Physical Presence) despite having a learnable technical component (camera awareness). Placed in Category 3 because the primary practice mechanism is camera work — recording and watching back — which is the same practice context as postural and stillness work.

---

## Framework Selection Rationale

### Why Hewlett First — and Why EP 2.0 (2023) is the Primary Citation

Sylvia Ann Hewlett's executive presence framework is the most widely cited, research-backed, and organizationally deployed framework in the field. The three-pillar structure — Gravitas (67%), Communication (28%), Appearance (5%) — provides a weighted, defensible scoring architecture. EP 2.0 (2023) is the correct primary citation: it reflects the 2022–2023 re-fielding of the same national survey protocol and adds updated dimensions including authenticity and inclusiveness under Gravitas, elevated eye contact under Communication, and video/Zoom presence as a distinct sub-dimension. The 2014 original is retained as a historical baseline citation only.

### Why Burgoon et al. (2021) Replaces Cuddy as Primary Body Language Source

A source review identified that Cuddy's body language framework has significant evidentiary problems that went beyond the existing caveat in the spec. Dana Carney — the original lead author — has publicly disavowed the behavioral and hormonal outcome claims. Multiple preregistered replications found no behavioral effects. Citing Cuddy as a primary body language source creates credibility risk for the tool.

Burgoon, Wang, Chen, Pentland & Dunbar (2021) — published in *Frontiers in Psychology* — is a peer-reviewed, machine-learning-validated study covering the same ground on a solid evidentiary basis. It identifies three relational signal dimensions expressed through facial, head, postural, and vocal behavior: dominance-submission, composure-nervousness, and trust-distrust. These map directly to executive presence evaluation and provide a more defensible organizing framework than Cuddy's expansiveness binary.

Cuddy is retained in the attribution section solely for the postural feedback effect on felt confidence — the one finding that has replicated — and is clearly scoped as a supporting citation, not a primary source.

### Why Burgoon et al. (2021) Also Applies to Vocal Delivery

Burgoon et al. covers vocal signals of authority in addition to visual body language. This means the same peer-reviewed source grounds both the visual and vocal relational signal analysis, strengthening the tool's evidentiary coherence.

### Why NCVS (2022) Replaces Moxie Institute for WPM Benchmarks

Moxie Institute is a coaching firm, not a research institution. Citing it as a research source was inaccurate. The National Center for Voice and Speech (NCVS, 2022) is the appropriate source for the 140–160 WPM optimal presentation benchmark, which is independently corroborated by multiple peer-reviewed and practitioner sources. The benchmark itself is unchanged; only the citation is corrected.

### Why Patterson et al. (2023) Is Added as a Scope Limitation Reference

Patterson, Fridlund & Crivelli (2023, *Perspectives on Psychological Science*) document that individual nonverbal cues do not have fixed or universal meanings — a finding that directly constrains what this tool can claim. Adding this as a known-limitations reference strengthens the tool's intellectual credibility by proactively acknowledging the boundary of its claims.

### Why Truist Leadership Institute (2024) Is Added as a Critical Perspective

Flink, Smith & Coley (2024) document the lack of an agreed EP definition, the Western corporate bias embedded in EP frameworks, and evidence that EP is more frequently attributed to white men than other groups. These are known critiques of Hewlett's framework and of EP as a construct. Acknowledging them in Known Limitations and the report attribution footer makes the tool more credible, not less — it demonstrates awareness of the limitations of the frameworks it uses.

### Why Mehrabian Remains (with strengthened caveats)

Mehrabian is ubiquitous in the EP literature and cannot be ignored. The spec's narrow usage — emotional congruence only, with an explicit misapplication caveat — is correct and is now strengthened with a note that broad application is not supported by current peer-reviewed evidence per Patterson et al. (2023).

### Why the Double Bind Research Is in the Spec (Not Just the Limitations Section)

The double bind — documented in Hewlett (2023), Trzebiatowski et al. (2022), Eagly & Karau (2002), and others — is not just a limitation to acknowledge. It is a research-grounded reality that affects how three specific signals this tool evaluates (hedging language, conviction language, vocal authority) will be received by some audiences for some speakers. Putting this only in Known Limitations would be insufficient.

The design decision: integrate double-bind awareness into the recommendation framing for affected signal categories via the Claude API prompt, and surface it as a named report section (Section 11: Signal Strength vs. Audience Reception). This makes the tool more honest and more useful — not less.

The scoring itself is not adjusted for gender or any other demographic factor. The tool evaluates observable signals against documented frameworks. What changes is the *framing* of recommendations in affected categories, which includes the research context the user needs to navigate audience reception in their specific situation.

### Why Hewlett Governs Verbal Content and Burgoon Governs Vocal Delivery and Visual Signals

**The evaluated architecture:**

A verbal/non-verbal framework split was evaluated — Hewlett (2023) governing verbal content metrics, Burgoon et al. (2021) governing both vocal delivery metrics and visual metrics. This is intellectually the most defensible architecture for the tool.

The split is grounded in what each framework actually measures:

- Hewlett's research is survey-based — executives rating which communication behaviors signal leadership readiness. It captures verbal content directly: hedging, conviction language, filler words as delivery skill, passive voice, uptalk, over-qualification, declarative ownership.
- Burgoon's research is observational and machine-learning validated — measuring which specific behaviors convey relational messages of dominance, composure, and trust. It covers both visual signals (posture, eye contact, gesture) and vocal delivery signals (pace, pausing, vocal variety as relational carriers) — independently of verbal content.

This resolves several attribution problems in the current design: vocal delivery metrics (pace, pausing) are correctly attributed to Burgoon rather than forced under Hewlett's Communication pillar; the Appearance pillar gap disappears because Hewlett only needs to govern verbal content; dual-pillar ambiguities on strategic pauses and pace variance resolve cleanly under Burgoon's composure dimension.

**Why it was deferred to v1.1:**

The framework split adds zero direct user-facing coaching value. Users navigate the report by Priority Patterns and Replication Moments — they do not navigate by framework attribution. The restructure would touch the findings JSON schema, report template, Claude API prompts, all SKILL files, and all tests — significant build cost and regression risk against a pipeline that just passed its consistency tests.

**What was implemented now:**

Attribution language in metric badges and SKILL files was updated to reflect the correct split without restructuring the report layout or detection categories. Hewlett is cited for verbal content metrics. Burgoon is cited for vocal delivery and visual metrics. Filler words and eye contact — genuinely dual-framework signals — cite both with a note.

**The full architectural restructure is documented in ROADMAP.md as a v1.1 improvement** — to be built after the pipeline is stable, exemplar work is producing data, and no pending schema changes are outstanding.

**Metric attribution by framework (definitive record):**

*Hewlett (2023) — verbal content:*
Hedge rate, hedge breakdown, passive voice ratio, uptalk ratio, over-qualification ratio, conviction language ratio, declarative ownership rate, conviction spike count, longest hedge-free stretch, strong opening detected, strong Q&A response count, strong recovery count

*Burgoon et al. (2021) — vocal delivery:*
Baseline WPM, peak WPM, stall WPM, pace variance, unstrategic pause count, strategic pause count, strategic pause ratio, strategic pause + claim combos, longest filler-free stretch

*NCVS (2022) — quantitative WPM thresholds within Burgoon's vocal delivery framework:*
140–160 WPM optimal, <100 WPM stall, >180 WPM rush

*Burgoon et al. (2021) — visual signals:*
Eye contact ratio, dominance posture ratio, composure stillness ratio, trust signal cluster count

*Both Hewlett and Burgoon — dual-framework signals:*
Filler rate (Hewlett: Communication delivery skill; Burgoon: composure-nervousness signal)
Eye contact ratio (Hewlett EP 2.0: elevated Communication signal; Burgoon: trust-distrust dimension)

---

## Tech Stack Rationale

### Why whisper.cpp / nodejs-whisper (not OpenAI Whisper API)

Free distribution requires zero additional API costs. OpenAI's Whisper API charges per minute of audio. `whisper.cpp` is an MIT-licensed C++ port of the same model that runs locally with no API key. The `nodejs-whisper` npm package provides Node.js bindings. The `faster-whisper` Python library offers a 4x speed improvement for users with Python installed.

This choice is fundamental to the tool's free-distribution design principle.

### Why pyannote.audio for speaker diarization

Multi-speaker video is the common case — podcasts, panels, interviews, recorded meetings. Analyzing all speakers contaminates the target speaker's metrics. Pyannote is the leading open-source diarization library: 140k+ registered users, 45M+ monthly Hugging Face downloads, and the `community-1` model is the current state-of-the-art open-source option. It runs fully locally after a one-time model download. The only requirement is a free Hugging Face access token.

### Why ffmpeg (not a video processing library)

ffmpeg is the industry-standard tool for video and audio manipulation. It handles frame extraction, audio extraction, evidence clip generation, filler word removal (via segment cutting with `acrossfade`), pace adjustment (`atempo`), and synced video cutting. It is free, open-source, and universally available. The tool uses ffmpeg for six distinct operations — making it the most leveraged dependency in the stack.

### Why cleaned audio is the primary coaching output (not AI-generated video)

The cleaned audio output — the user's own voice, their own content, filler segments surgically removed — was determined to be more instructive than any synthetic model. The psychological impact of hearing yourself speak better on your own actual material is greater than hearing a generic voice or watching an avatar. It is also zero marginal cost. AI-generated video (HeyGen digital twin) was pressure-tested and rejected: it models verbal corrections only, not body language, and the cleaned audio achieves the same verbal coaching goal for free.

### Why Kokoro TTS (not OpenAI TTS API)

Kokoro is a free, local, open-source TTS library that runs offline with no API key. It produces natural-sounding speech sufficient for a reference demonstration. OpenAI's TTS API costs per character and would violate the free-distribution principle. TTS is an optional feature (`--tts` flag) used only to demonstrate corrected pacing and phrasing in a neutral reference voice — not to model the user's own voice.

### Why HTML output with embedded media (not PDF or terminal)

An HTML report with embedded `<video>`, `<audio>`, and `<img>` elements allows the user to see and hear exactly what was flagged without leaving the report. This is qualitatively different from a PDF with timestamps — it removes the friction of hunting through the original video to verify an observation. Evidence is embedded inline, collapsible, and immediately playable. No framework dependency required; opens in any browser.

---

## Metrics Reference Table

Complete reference for every metric the tool produces. Documents what each metric measures, its relevance to professional credibility research, its target range or benchmark, the research basis, and its benchmark status.

**Benchmark status key:**
- **Research-derived** — published quantitative cutoff from a primary source
- **Coaching proxy** — informed interpretation of qualitative framework research; threshold not published; will be replaced by exemplar-derived ranges
- **Algorithmic** — computed value; no benchmark needed or applicable

This table is the authoritative record of metric scope for v1. Any future metrics added to the tool should be documented here with the same fields before being added to SKILL-analysis.md.

---

### Category 1 — Verbal disfluency

| Metric | What it measures | Relevance | Target / benchmark | Research basis | Status |
|---|---|---|---|---|---|
| Filler rate | Count of um, uh, like, so, you know, right, basically, literally, actually (as filler) per minute of target speaker speech | High filler density signals loss of composure or weak material command; disrupts comprehension and perceived confidence | <0.5/min strong; 0.5–1.5/min moderate; >1.5/min high | Hewlett (2023) — filler words as primary Communication deficit; NCVS (2022) — comprehension impact | Coaching proxy |
| Filler breakdown | Per-token filler count (um vs. uh vs. like vs. so etc.) | Identifies which specific filler habits are dominant — targeted practice is more effective than generic awareness | Informational — lower is better for all token types | Coaching practice standard | Algorithmic |
| Baseline WPM | Median WPM across low-disfluency windows — represents the speaker's natural comfortable pace | Establishes personal baseline for pace deviation detection; more meaningful than population norm comparison alone | 140–160 WPM optimal for professional presentation comprehension and engagement | NCVS (2022) — only fully research-derived quantitative benchmark in the tool | Research-derived |
| Peak WPM | Highest WPM in any 30-second window | Identifies rush episodes — pace above 180 WPM signals stress or weak material command | >180 WPM flagged as rush signal | NCVS (2022) | Research-derived |
| Stall WPM | Lowest WPM in any 30-second window when below threshold | Identifies stall episodes — pace below 100 WPM signals uncertainty or loss of material command | <100 WPM flagged as stall signal | NCVS (2022) | Research-derived |
| Pace variance | Standard deviation of WPM across all 30-second windows | High variance indicates uncontrolled pace fluctuation; low variance within optimal range signals composed delivery | Low variance within 140–160 range = controlled delivery; no published threshold for variance itself | NCVS (2022) for optimal range; variance metric tool-derived | Coaching proxy |
| Unstrategic pause count | Silences >1.5s occurring mid-sentence (not at clause or sentence boundaries) | Mid-sentence silences signal loss of composure or material command; distinguished from strategic pauses which signal authority | 0 per 5-min segment = strong; >3 per 5-min = pattern worth addressing | Burgoon et al. (2021) — composure-nervousness dimension; thresholds tool-derived | Coaching proxy |

---

### Category 2 — Verbal authority signals

| Metric | What it measures | Relevance | Target / benchmark | Research basis | Status |
|---|---|---|---|---|---|
| Hedge rate | Count of hedging phrases (I think, maybe, sort of, I guess, probably, just as minimizer, etc.) per minute | Hedging is the primary Gravitas deficit per Hewlett — signals uncertainty, reduces perceived conviction; most impactful single verbal metric | <0.5/min strong; 0.5–1.5/min moderate; >1.5/min high; >2.0/min triggers automatic window selection | Hewlett (2023) — hedging explicitly named as primary Gravitas deficit; exemplar data will replace thresholds | Coaching proxy |
| Hedge breakdown | Per-phrase hedge count ("I think": 8, "maybe": 3, etc.) | Identifies which hedge phrases are habitual — targeted practice on dominant phrases is more effective | Informational — reduction in dominant phrases session over session = measurable improvement | Coaching practice standard | Algorithmic |
| Passive voice ratio | Proportion of sentences using passive construction (it was decided, has been, etc.) | Passive voice distances speaker from ownership and decisions — reduces perceived conviction | <15% passive = strong; >30% = pattern worth addressing | Hewlett (2023) — ownership vs. distancing language; thresholds proxied from writing style research | Coaching proxy |
| Uptalk ratio | Proportion of sentences ending with interrogative markers (right? okay? does that make sense?) | Uptalk patterns signal seeking approval or uncertainty; undermines authority signals in professional contexts | <5% = strong; >15% = pattern worth addressing | Hewlett (2023) — seeking approval as Gravitas deficit; thresholds tool-derived | Coaching proxy |
| Over-qualification ratio | Proportion of sentences with 3+ modifying clauses before the main claim | Over-qualified sentence structure buries the main point and signals uncertainty about the claim | <10% = strong; >25% = pattern worth addressing | Hewlett (2023) — clarity and directness under Communication; thresholds tool-derived | Coaching proxy |
| Conviction language ratio | Ratio of owning constructions (I decided, we will, my recommendation is) to distancing constructions (one could argue, some might say) | Direct measure of declarative ownership vs. distancing language — the verbal expression of conviction | High owning ratio = strong; exemplar data will establish benchmark ranges | Hewlett (2023) — conviction and decisiveness under Gravitas; ratio construction tool-derived | Coaching proxy |

---

### Category 3 — Structural signals

| Metric | What it measures | Relevance | Target / benchmark | Research basis | Status |
|---|---|---|---|---|---|
| Topic transition count | Number of detected topic shifts (Jaccard vocabulary distance >0.6 between windows) | Identifies structural transition moments — how a speaker launches a new subject reveals command and composure | Informational — count varies by recording type; flagged transitions analyzed for opening quality | Structural importance design principle; tool-derived heuristic | Algorithmic |
| Q&A transition count | Number of moments where speaker takes a direct question and begins responding | Q&A response quality is high-signal — composure under direct challenge is a primary Gravitas test; all Q&A transitions automatically selected for analysis | Informational — all transitions analyzed regardless of other signals | Hewlett (2023) — composure under pressure as Gravitas signal | Algorithmic |
| Recovery moment count | Number of resumptions after pauses >3 seconds | How a speaker handles dead air reveals composure and material command under pressure; all recovery moments automatically selected | Informational — all recovery moments analyzed; strong recovery = positive signal | Burgoon et al. (2021) — composure-nervousness dimension | Algorithmic |
| Strategic pause count | Silences >1.5s at natural clause or sentence boundaries | Intentional pausing signals deliberate authority and composure — positive complement to unstrategic pauses | >2 per 5-min = developing; >4 per 5-min = strong | Burgoon et al. (2021) — dominance and composure signals; Hewlett (2023) — deliberate delivery; thresholds proxied | Coaching proxy |
| Strategic pause ratio | Proportion of all pauses >1.5s that are strategic vs. unstrategic | High strategic ratio indicates controlled, intentional use of silence — a strong composure signal | >60% strategic = strong; <30% = uncontrolled pause pattern | Burgoon et al. (2021); ratio thresholds tool-derived | Coaching proxy |

---

### Positive signals

| Metric | What it measures | Relevance | Target / benchmark | Research basis | Status |
|---|---|---|---|---|---|
| Declarative ownership rate | Count of first-person declarative ownership constructions per minute | Positive complement to hedge rate — measures presence of conviction language, not just absence of hedging | Higher is stronger; exemplar data will establish context-specific benchmark ranges | Hewlett (2023) — conviction and decisiveness under Gravitas | Coaching proxy |
| Conviction spike count | Number of single sentences combining declarative structure + first-person ownership + specific claim | High-impact authority moments worth explicitly replicating — the verbal signature of Gravitas in concentrated form | Informational — top 5 flagged for Claude review; more is stronger | Hewlett (2023) — decisive language under Gravitas | Algorithmic |
| Longest filler-free stretch | Maximum consecutive seconds of speech with zero filler words | Measures sustained composure — ability to hold clean delivery under extended speaking pressure | Informational — longer is stronger; progress tracked session over session | Hewlett (2023) — composure under Communication pillar | Algorithmic |
| Longest hedge-free stretch | Maximum consecutive seconds of speech with zero hedge phrases | Measures sustained conviction — ability to maintain declarative authority without qualifying language over time | Informational — longer is stronger; progress tracked session over session | Hewlett (2023) — conviction under Gravitas | Algorithmic |
| Strategic pause + claim combos | Number of instances where a sentence-boundary pause >1.5s is immediately followed by a declarative ownership sentence | The pause-then-claim structure is the deliberate authority pattern — intentional silence before a strong statement signals command | 1–2 per recording = developing; 3+ = consistent pattern | Burgoon et al. (2021) — dominance signals; Hewlett (2023) — deliberate delivery; thresholds proxied | Coaching proxy |
| Strong opening detected | Whether first 3 sentences contain zero fillers, zero hedges, and at least one declarative ownership construction | Opening statements establish the authority frame for the entire recording — outsized impact on first impressions | Binary yes/no — strong opening shown as Replication Moment if detected | Hewlett (2023) — command under Communication pillar | Algorithmic |
| Strong Q&A response count | Number of Q&A transitions where response begins within 2s, first sentence is declarative, no fillers in first 30 words | Clean Q&A responses signal composure under direct challenge — the highest-pressure presence test in most professional contexts | All qualifying responses flagged as Replication Moments | Hewlett (2023) — composure under pressure as top Gravitas signal | Algorithmic |
| Strong recovery count | Number of post-pause resumptions (>3s) that are clean — no filler, no hedge, declarative structure | Recovering cleanly from dead air signals composure and material command under the most visible pressure moments | All qualifying recoveries flagged as Replication Moments | Burgoon et al. (2021) — composure-nervousness dimension | Algorithmic |

---

### Visual signals (video analysis only)

| Metric | What it measures | Relevance | Target / benchmark | Research basis | Status |
|---|---|---|---|---|---|
| Eye contact ratio | Proportion of analyzed frames where direct eye contact with camera or audience is visible | Eye contact elevated as a Communication signal in EP 2.0 (2023) — identified as "surprise finding" in updated research; signals engagement and trust | >70% = strong; 50–70% = moderate; <50% = pattern worth addressing | Hewlett EP 2.0 (2023) — eye contact elevated under Communication; Burgoon et al. (2021) — trust-distrust dimension; thresholds proxied | Coaching proxy |
| Dominance posture ratio | Proportion of analyzed frames showing expansive, open, space-occupying posture vs. contracted posture | Postural expansiveness signals dominance and composure; contracted posture signals submission and nervousness | >70% expansive = strong | Burgoon et al. (2021) — dominance-submission dimension; Cuddy (2015) — postural feedback effect on felt confidence only (hormonal claims excluded) | Coaching proxy |
| Composure stillness ratio | Proportion of frames showing physical stillness — absence of fidgeting, self-touching, or uncontrolled movement | Physical stillness signals composure and controlled presence; nervous movement undermines authority signals | >65% still frames = strong | Burgoon et al. (2021) — composure-nervousness dimension; threshold proxied | Coaching proxy |
| Trust signal cluster count | Number of frames showing combined trust signals: direct eye contact + open body orientation + gesture congruent with claim weight | Cluster of trust signals in a single frame is a high-value positive moment — visual equivalent of a conviction spike | Informational — all clusters flagged as candidate Replication Moments | Burgoon et al. (2021) — trust-distrust dimension; cluster definition tool-derived | Coaching proxy |

---

*Note: The only fully research-derived quantitative benchmarks in this tool are the NCVS WPM thresholds (140–160 optimal, <100 stall, >180 rush). All other numeric benchmarks are coaching proxies — informed interpretations of qualitative research frameworks. Exemplar data collected via SKILL-exemplars.md will replace coaching proxies with empirically derived ranges as the exemplar library grows. This table should be updated when exemplar benchmarks replace proxied thresholds.*

| Decision | Choice | Rationale |
|---|---|---|
| Synchronous vs. retrospective | Retrospective only | User specified; more tractable technically; better for deliberate practice |
| Audio included | Yes, fully | Vocal analysis requires transcription; frames alone miss half the signal |
| API cost model | Anthropic only | Free distribution requires zero third-party API costs |
| Transcription engine | whisper.cpp (local) | Free, open-source, no API key; word-level timestamps essential for metrics |
| Speaker isolation | pyannote.audio diarization | Multi-speaker video must filter to target speaker; pyannote is the leading open-source diarization tool |
| Speaker identification | Interactive CLI prompt + voice reference clip option | Pragmatic v1; reference clip enables automation for repeat use |
| Visual isolation | User description injected into Claude prompt | Sufficient for v1; face reference image is v2 enhancement |
| Frame selection | Dynamic signal-driven + transcript-driven; trigger-tagged | 5s baseline + filler/hedge/qa-transition/recovery-triggered frames |
| Positive feedback | Added as independent positive signal scan | Separate from deficit map; prevents dilution, false positives, and credibility risk |
| Positive feedback framing | "Moments to Replicate" — prescriptive not congratulatory | Generic praise damages credibility; specific replication annotations add coaching value |
| Gender differences | Context-aware recommendations + double-bind disclosure | Scoring unchanged; affected signal categories get research-grounded reception notes; Section 11 in every report |
| Audience context | `--context` flag (situation only, no demographics) | Calibrates recommendation framing without requiring identity disclosure |
| Double-bind framing | Applied to hedging, conviction, vocal authority recommendations | Honest about reception asymmetry without softening the coaching |
| Positive/negative ordering | Deficits first, Moments to Replicate after | User processes what to fix before seeing what to preserve |
| Video duration handling | Dynamic selection >20 min; hard cap prompt >45 min | Keeps quality high and API cost bounded |
| Quantified metrics | Added to report | Filler rate/min, WPM, hedge rate, pause count — all derivable from existing data |
| Evidence clips | Embedded video + audio clips at flagged timestamps | Removes friction of hunting original video; inline playback in report |
| Transcript corrections | Before/after rewrites by Claude | Actual words transformed; word count reduction shown; zero additional cost |
| Cleaned audio | ffmpeg surgical cuts + crossfade | User's own voice, own content, verbal noise removed; highest-value coaching output |
| Cleaned video | Optional (`--clean-video`); speech cuts only | No visual modification; body language improvements require practice |
| TTS reference audio | Optional (`--tts`); Kokoro local TTS | Reference voice only; demonstrates corrected pacing; free, offline |
| AI-generated video | Rejected | Generic avatar: marginal value. Digital twin (HeyGen): models speech only, not body language; cleaned audio achieves same goal for free |
| Build platform | macOS (Apple Silicon primary) | Core ML acceleration for whisper.cpp; Homebrew simplifies all dependencies |
| Scoring anchor | Hewlett EP 2.0 (2023) primary; Burgoon et al. (2021) for body language; NCVS (2022) for WPM | Most current peer-reviewed sources for each domain; Cuddy retained for postural feedback effect only |
| EP assessment framing | Rejected — reframed as communication pattern analysis | Any assessment requires calibration against humans with demonstrated high EP; without that, scoring is misleading |
| 1–5 scoring scale | Removed | Thresholds were invented, not research-derived; false precision; variance too high for reliable session comparison |
| Behavioral anchors | Removed with scoring scale | Derived qualitatively from frameworks but not validated quantitatively; documented as explored and rejected |
| "Perceived authority" framing | Removed from all tool output | Tool measures observable signals, not audience perception; phrase overstates what the research supports |
| Language audit | All EP/authority language replaced | Every claim must cite a specific source; tool describes research associations, not causal outcomes |
| Report structure | Rebuilt as coaching document — Pattern Inventory, Priority Patterns, Replication Moments | Scorecard and overall score removed; no scoring without validated benchmarks |
| Exemplar library | Reinstated as v1 parallel workstream — gated behind 4 conditions | Core user need (comparison to quality communicators) requires empirical benchmark data; cannot be deferred to v2 |
| Exemplar gating conditions | Consistency test passes (redesigned), language audit complete, report structure final, context categories locked | Pipeline must be stable before exemplar data is collected or benchmarks are meaningless |
| Consistency test redesign | Two-layer, two-tier design: Layer 1 (metrics, algorithmic), Layer 2a Tier 1 (token-detected patterns, gated), Layer 2b Tier 2 (judgment dimensions, informational) | Token-detected dimensions must be consistent across all runs; judgment dimensions documented but not gated; positive moment timestamp variance is expected prioritization behavior not instability |
| Pattern detection tiers | Tier 1 deterministic (hedging, fillers, conviction) gated; Tier 2 judgment (clarity_structure, rarer positives) informational | Same distinction reflected in report labels: "detected pattern" vs. "observed pattern" — signals certainty level to user |
| Scoring variance threshold | Removed — no longer applicable | Variance threshold was derived for numerical scores; pattern analyzer has no scores; metric consistency tolerance is ±0.05/min for rates, ±2 WPM for pace |
| Audio-only mode | Added — detects audio file input, skips visual passes | Podcast, phone, and voice memo use cases require audio-only support; verbal analysis delivers substantial value independently |
| User interface | Conversational analyze trigger in Claude Code | Non-technical users should never need to type terminal commands; mirrors interview coach skill pattern |
| Installation | Standalone install.sh + double-clickable Setup.command | One-time setup with no terminal expertise required; all dependencies handled automatically |
| Cost disclosure | Explicit in README, install flow, and pre-run prompt | API cost model is non-obvious to Claude.ai subscribers; surprise billing damages user trust |
| Slide detection | Frame pre-screening pass added | First real test (Angela Duckworth TED talk) revealed tool analyzed slide content instead of speaker; filter required before visual analysis |
| Hewlett/Burgoon framework split | Hewlett governs verbal content; Burgoon governs vocal delivery and visual signals; dual attribution for filler words and eye contact | Intellectually correct and most defensible architecture. Value to user: zero direct coaching impact. Value to tool credibility: meaningful for researchers and methodology reviewers. Decision: implement as attribution language update now; defer full report restructuring to v1.1 when pipeline is stable and exemplar work is complete |
| Metrics display categories | Three user-facing practice categories: Language Patterns (desk practice), Vocal Delivery (headphones practice), Physical Presence (camera practice) | Binary verbal/non-verbal split obscures a meaningful practice distinction within verbal; three categories map directly onto three different practice contexts giving users immediate actionable guidance on where to focus |
| Priority Patterns ranking | Three-tier research hierarchy: Tier 1 explicitly ranked (hedge rate, conviction language, filler rate, eye contact), Tier 2 research-supported secondary, Tier 3 research-grounded unranked; within tiers ranked by frequency | Frequency-only ranking does not reflect research hierarchy; Hewlett and NCVS provide explicit impact rankings for specific metrics |
| Hewlett Appearance pillar | Removed from report — no metrics; transparent note added | Tool cannot evaluate grooming and polish from automated video analysis without significant bias risk |
| Benchmark badge system | Research-derived (green) vs. coaching proxy (amber) badge on every metric | Immediate visual signal of benchmark confidence level; matches metrics reference table; no benchmark displayed without status label |
| Observed vs. detected patterns | Tier 2 judgment dimensions labeled "observed pattern"; Tier 1 token-detected labeled "detected pattern" | Signals difference in certainty level to user; Claude's interpretive judgments carry less certainty than algorithmic token counts |

---

## What This Tool Does Not Do

- **Apply validated benchmark thresholds.** Most benchmark ranges displayed in the report are informed interpretations of qualitative leadership communication frameworks — not empirically validated cutoffs from published research. The only fully research-derived quantitative benchmark is the NCVS speaking pace range (140–160 WPM optimal). All other numeric thresholds represent current best practice in communication coaching. Every benchmark in the report is labeled with its source status (research-derived or coaching proxy) so users can calibrate how much weight to place on each. Exemplar data will replace proxy benchmarks with empirically derived ranges as the exemplar library is built. The tool is a communication pattern analyzer. It identifies observable communication behaviors and provides research context about their association with professional credibility. It does not assign an EP score, measure EP level, or claim to evaluate executive presence. Any EP assessment requires calibration against humans with demonstrated high EP — that calibration is the purpose of the exemplar library, which is being built in parallel.
- **Measure perceived authority.** The tool measures what the speaker does — observable signals. It does not measure how any audience perceives those signals. "Perceived authority" implies knowledge of audience reception the tool does not have.
- **Apply scoring without human calibration.** The 1–5 scoring scale was removed because thresholds were invented, not empirically derived. No scoring system is applied without validated benchmark data.
- **Real-time analysis.** This is retrospective only. The pipeline is not designed for streaming or live feedback.
- **Audience reaction analysis.** Tool evaluates the speaker only, not audience engagement signals.
- **Claim hormonal effects of posture.** The original hormonal claims from Carney, Cuddy & Yap (2010) have not replicated and the original lead author has disavowed them. The tool uses only the replicated postural feedback effect on felt confidence, sourced via Burgoon et al. (2021) as the primary body language framework.
- **Apply Mehrabian universally.** The 7-38-55 rule is applied narrowly to emotional congruence assessment only.
- **Override cultural context.** Western/corporate presence norms underlie the primary frameworks. Tool documentation acknowledges this explicitly.
- **Generate AI video of the user.** The HeyGen digital twin feature was evaluated and rejected. It models verbal corrections only — not body language — and the cleaned audio output achieves the same verbal coaching goal at zero cost. This decision may be revisited if the tool evolves into a paid tier.
- **Visually modify body language in cleaned video.** The `--clean-video` output removes verbal disfluency segments only — cuts are speech-based. Posture, eye contact, and gesture are unchanged. Visual presence improvements require practice, not post-processing.
- **Adjust analysis based on speaker demographics.** Detection algorithms and pattern identification are identical for all users. The tool evaluates observable signals — it does not soften or adjust findings based on who is speaking.
- **Ask for or store demographic information.** The `--context` flag describes the recording situation, not the speaker. The tool has no mechanism for collecting or inferring gender, race, or identity.
- **Predict audience reception.** The tool identifies communication patterns. It cannot tell the user how a specific audience will receive those patterns. That gap — documented in the double bind research — is acknowledged in Section 11 of every report.

---

## Related Conversations and Context

- April is using this tool first for her own interview and podcast prep (active job search, targeting VP/Head of Product roles)
- She has appeared on the Dragonboat "Accelerate Podcast" (hosted by Becky Flint) and the "Responsible Tech Talk" LinkedIn Live series
- She has developed a "human in the loop" career positioning narrative that connects her scientific training to AI-era product leadership — a framing style that benefits directly from executive presence coaching
- The tool was conceived as a public good, not a private tool — consistent with her thought leadership positioning

---

## Suggested Future Enhancements (not in v1)

- **EP assessment with validated benchmarks (v2):** Once the exemplar library is complete and benchmark ranges are empirically derived from recognized strong communicators, the tool can add an honest assessment layer showing how a user's patterns compare to exemplar ranges. This is the right sequence — pattern analysis first, assessment second, benchmarks before scoring.
- **Presentation context modes:** Interview, board presentation, keynote, podcast, media interview — communication norms vary meaningfully across these contexts; benchmark ranges and recommendation framing should shift accordingly
- **Language localization:** Filler word lists and hedging patterns vary by language; currently English only
- **Electron wrapper:** Package as a desktop app for non-technical users; removes Node.js/CLI requirement entirely
- **Export to PDF:** For sharing reports with coaches or mentors
- **Face reference image for visual isolation:** Provide a headshot to auto-identify the target speaker in multi-person frames; more robust than text description for videos where position varies
- **HeyGen digital twin (paid tier):** If the tool evolves beyond free distribution, a digital twin audio/video clip of the user delivering the corrected script could be added as a premium feature; models verbal corrections only, not body language
- **Audience-specific reception calibration:** Current `--context` flag describes situation; future enhancement could allow users to describe their target audience demographics to surface more specific double-bind research relevant to their context — without the tool collecting user demographics
- **Intersectional research integration:** Current double-bind framing is primarily drawn from gender research. Future versions should incorporate intersectional research on race and professional credibility (already cited via Truist 2024) to provide more complete reception context for speakers navigating multiple identity-based reception dynamics simultaneously

---

## License

MIT. Free to use, modify, and distribute. Attribution to original framework authors required in report output (see CLAUDE.md Attribution section).
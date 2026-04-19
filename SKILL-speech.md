# SKILL-speech.md — Speech Intelligence
## Communication Pattern Analyzer

---

## CONTEXT ANCHOR

**Skill role:** Speaker diarization (who spoke when) and transcription (what they said, with timestamps). Produces the structured transcript JSON that all downstream skills depend on. This is the most consequential skill for overall analysis quality — errors here propagate through every subsequent step.

**Inputs:**
| Input | Format | Source |
|---|---|---|
| Full audio | /tmp/ep-[session-id]/audio/audio.wav (16kHz mono WAV) | SKILL-media.md Step 1 |
| Reference clip (optional) | User-provided WAV/MP3 (10–30s) | --reference CLI flag |
| Speaker label (optional) | String: "A", "B", "C" | --speaker CLI flag |
| Single-speaker flag | Boolean | --single CLI flag |

**Output — Transcript JSON (exact schema, no deviations):**
```json
{
  "session_id": "string",
  "target_speaker": "SPEAKER_A",
  "total_duration_seconds": 485.2,
  "target_speaker_active_seconds": 312.4,
  "segments": [
    {
      "speaker": "SPEAKER_A",
      "start": 0.0,
      "end": 5.2,
      "words": [
        {
          "word": "hello",
          "start": 0.120,
          "end": 0.380,
          "confidence": 0.99
        }
      ]
    }
  ],
  "silences": [
    {
      "start": 5.2,
      "end": 7.1,
      "duration": 1.9,
      "context": "between_target_turns"
    }
  ],
  "speaker_summary": {
    "SPEAKER_A": {"turn_count": 14, "total_seconds": 312.4},
    "SPEAKER_B": {"turn_count": 18, "total_seconds": 152.8}
  }
}
```

**Key invariants — verify before building:**
1. `segments` contains ONLY target speaker content — all other speakers masked out
2. `words` array timestamps are millisecond-precise (3 decimal places)
3. `silences` captures gaps within and between target speaker turns
4. `confidence` field populated for every word (used for low-confidence flagging)
5. Output written to `./tmp/[session-id]/transcript.json` before passing to next skill

---

## CONTEXT CHECK PROMPTS

**At skill start:**
> Before writing any speech processing code, state:
> (1) The exact transcript JSON schema you will produce (field names, types, nesting)
> (2) How you will handle the --single flag (skip diarization entirely)
> (3) Confirm the output schema matches what SKILL-analysis.md expects as input

**Before diarization:**
> Confirm the audio file at /tmp/ep-[session-id]/audio/audio.wav:
> (1) Exists and is readable
> (2) Is 16kHz mono WAV (run ffprobe to verify)
> (3) Duration is >180 seconds (warn if shorter — minimum viable sample)

**Before transcription:**
> Confirm:
> (1) Target speaker label has been identified and stored
> (2) Diarization output has been parsed into speaker-labeled time segments
> (3) Non-target speaker segments will be masked before passing to Whisper

**At skill completion:**
> Before passing transcript to SKILL-analysis.md:
> (1) Validate JSON schema against the contract above (every required field present)
> (2) Confirm target_speaker_active_seconds > 180 (warn if under minimum)
> (3) Confirm word timestamps are in ascending order with no overlaps
> (4) Log: total words, target speaker turn count, total silence duration

---

## Step 2: Speaker Diarization

**Purpose:** Partition the full audio into speaker-labeled segments with millisecond precision.

**Tool:** `pyannote/speaker-diarization-community-1`
- Free Hugging Face token required (set in `.env` as `HUGGINGFACE_TOKEN`)
- Local inference — no API calls after model download
- Model size: ~1GB (downloaded once to `~/.cache/huggingface/`)

**Python script (called as subprocess from Node.js):**
```python
# scripts/diarize.py
from pyannote.audio import Pipeline
import json, sys

audio_path = sys.argv[1]
output_path = sys.argv[2]
hf_token = sys.argv[3]

pipeline = Pipeline.from_pretrained(
    "pyannote/speaker-diarization-community-1",
    use_auth_token=hf_token
)

diarization = pipeline(audio_path)

result = []
for turn, _, speaker in diarization.itertracks(yield_label=True):
    result.append({
        "speaker": speaker,
        "start": round(turn.start, 3),
        "end": round(turn.end, 3)
    })

with open(output_path, 'w') as f:
    json.dump(result, f)
```

**Output:** `/tmp/ep-[session-id]/diarization.json`
```json
[
  {"speaker": "SPEAKER_A", "start": 0.000, "end": 5.240},
  {"speaker": "SPEAKER_B", "start": 5.580, "end": 12.100},
  ...
]
```

**Skip condition:** If `--single` flag is set, skip diarization entirely. Set `target_speaker = "SPEAKER_A"` and treat all audio as target speaker.

---

## Speaker Identification

Pyannote labels speakers generically. User must identify their own label. Two methods:

### Method 1: Interactive CLI prompt (default)

Parse diarization output to compute per-speaker stats, then prompt:

```
Detected 3 speakers in this video:
  SPEAKER_A: 14 turns, 5m 12s total
  SPEAKER_B: 18 turns, 2m 32s total
  SPEAKER_C:  4 turns, 0m 48s total

Playing first 8 seconds of each speaker's first turn...
[SPEAKER_A clip plays]
[SPEAKER_B clip plays]
[SPEAKER_C clip plays]

Which speaker are you? Enter A, B, or C: 
```

Play audio clips using `ffplay` or system audio. If audio playback unavailable, display timestamps only and instruct user to scrub to those timestamps in their video player.

### Method 2: Voice reference matching (--reference flag)

```python
# scripts/match-speaker.py
from pyannote.audio import Inference
from scipy.spatial.distance import cosine
import numpy as np

# Extract embedding from reference clip
inference = Inference("pyannote/embedding", window="whole")
ref_embedding = inference(reference_clip_path)

# Extract embedding from first turn of each detected speaker
best_match = None
best_score = float('inf')

for speaker_id in unique_speakers:
    first_turn_path = extract_first_turn(speaker_id)  # temp clip
    turn_embedding = inference(first_turn_path)
    distance = cosine(ref_embedding, turn_embedding)
    if distance < best_score:
        best_score = distance
        best_match = speaker_id

# Threshold: distance < 0.3 = confident match
if best_score < 0.3:
    print(f"Matched: {best_match} (confidence: {1 - best_score:.2f})")
else:
    # Fall back to interactive prompt
    print("Reference match uncertain — falling back to manual selection")
```

### Method 3: --speaker flag (skip identification)
If `--speaker A` provided, use that label directly without diarization prompt.

---

## Step 3: Transcription

**Purpose:** Transcribe target speaker audio to word-level timestamped text.

**Tool:** `nodejs-whisper` (wraps whisper.cpp)
- Default model: `base.en`
- Configurable via `--model` flag: `tiny.en`, `base.en`, `small.en`
- Apple Silicon: Core ML acceleration enabled automatically

**Pre-processing — mask non-target speakers:**

Before transcription, build a filtered audio file containing only target speaker segments:

```bash
# Build ffmpeg filter to keep only target speaker segments
# Each non-target segment is replaced with silence
ffmpeg -i audio.wav \
  -filter_complex "[0:a]silenceremove=..." \
  /tmp/ep-[session-id]/target_audio.wav
```

Alternative approach: Transcribe full audio, then filter transcript segments by diarization timestamps (simpler, slightly less accurate for overlapping speech).

**Transcription:**
```javascript
import whisper from 'nodejs-whisper';

const transcript = await whisper(targetAudioPath, {
  modelName: modelFlag || 'base.en',
  whisperOptions: {
    language: 'auto',
    word_timestamps: true,    // REQUIRED — enables word-level timing
    output_in_json: true
  }
});
```

**Output format from whisper (raw):**
```json
[
  {
    "start": "00:00:00.120",
    "end": "00:00:00.380",
    "speech": "hello"
  }
]
```

**Post-processing — convert to transcript JSON schema:**

1. Parse whisper timestamps from string to float seconds
2. Map each word to its diarization segment to assign speaker label
3. Detect silences: gaps between word timestamps > 0.3s
4. Classify silences:
   - Gap between target speaker turns → `context: "between_target_turns"`
   - Gap within a target speaker turn → `context: "within_turn"`
   - Classify as strategic (at clause/sentence boundary) or unstrategic (mid-sentence)
5. Write final transcript.json per schema above

**Silence classification heuristic:**
- Sentence boundary markers: preceding word ends with ".", "?", "!", or is one of ["so", "and", "but", "because"] at end of clause
- Any silence >1.5s at sentence boundary → `"type": "strategic"`
- Any silence >1.5s mid-sentence → `"type": "unstrategic"`
- Silences <1.5s → `"type": "breath"` (not analyzed as communication patterns)

---

## Accuracy Notes (document in README)

- `base.en` model: ~95% WER on clean audio
- `small.en` model: ~97% WER, ~2x slower — recommended for heavy accents or noisy audio
- Remote podcast audio (compressed, lossy) degrades accuracy measurably
- Word timestamps from Whisper have ~50–100ms precision — sufficient for filler word detection; marginal for very short tokens (<200ms)
- Diarization accuracy degrades with overlapping speech. In crosstalk segments, speaker assignment may be imperfect — logged in report metadata

---

## Error Handling

| Error | Response |
|---|---|
| HF token invalid | Clear error: "Invalid Hugging Face token. Check HUGGINGFACE_TOKEN in .env" |
| Model not found | Trigger download with progress indicator |
| No speech detected in target segments | Error: "Target speaker has insufficient speech for analysis (< 60s detected)" |
| Whisper returns empty transcript | Retry with `small.en` model; if still empty, exit with error |
| Speaker identification timeout (no input for 60s) | Exit with instructions to re-run with --speaker flag |

# SKILL-media.md — Media Processing
## Communication Pattern Analyzer

---

## CONTEXT ANCHOR

**Skill role:** All ffmpeg and Kokoro TTS operations. The only skill that reads or writes video/audio files directly. Every other skill receives or returns data — this skill handles the media.

**Used in two phases:**
- **Pass One (step 1):** Extract full audio from source video → feeds SKILL-speech.md
- **Pass Two (steps 6, 9, 10, 11, 12):** Extract frames + clips + generate cleaned outputs → requires timestamp lists from SKILL-analysis.md

**Inputs:**
| Phase | Input | Source |
|---|---|---|
| Pass One | Video file path | CLI --video flag |
| Pass Two | Deficit window timestamps | SKILL-analysis.md → `selected_windows.deficit` |
| Pass Two | Positive window timestamps | SKILL-analysis.md → `selected_windows.positive` |
| Pass Two | Trigger-tagged timestamps | SKILL-analysis.md → `trigger_map` |
| Pass Two | Filler word cut list | SKILL-analysis.md → `filler_cuts` |
| Pass Two | Corrected transcript | SKILL-claude-api.md → `corrections.text` (TTS only) |

**Outputs:**
| Step | Output | Format | Destination |
|---|---|---|---|
| 1 | Full audio | /tmp/ep-audio/audio.wav (16kHz mono WAV) | SKILL-speech.md |
| 6 | Frame images | /tmp/ep-frames/[timestamp]_[trigger].jpg | SKILL-claude-api.md |
| 9 | Evidence clips | /tmp/ep-clips/[id]_[polarity].mp4 + .wav | SKILL-report.md |
| 10 | Cleaned audio | ./reports/assets/[session-id]/[id]-cleaned.wav | SKILL-report.md |
| 11 | Cleaned video | ./reports/assets/[session-id]/[id]-cleaned.mp4 | SKILL-report.md |
| 12 | TTS reference | ./reports/assets/[session-id]/[id]-tts-reference.wav | SKILL-report.md |

**Key invariants — verify before building:**
1. All audio output is 16kHz mono WAV — Whisper and pyannote both require this
2. Frame filenames encode timestamp AND trigger type — downstream skills parse both from filename
3. Evidence clip timestamps are derived from the trigger_map, not re-computed
4. Cleaned audio gaps use acrossfade (20ms) — not silence padding
5. TTS renders corrected transcript only, not original

---

## CONTEXT CHECK PROMPTS

**At skill start:**
> Before writing any media processing code, state:
> (1) The exact output format of audio.wav (sample rate, channels, encoding)
> (2) The exact filename convention for frames (include timestamp format and trigger type encoding)
> (3) Confirm these match the input contracts in SKILL-speech.md and SKILL-claude-api.md

**At Pass Two start (before frame extraction):**
> Before extracting frames and clips, confirm you have received:
> (1) selected_windows from SKILL-analysis.md with deficit and positive window timestamp ranges
> (2) trigger_map with per-timestamp trigger type tags
> (3) filler_cuts list for cleaned audio generation
> State the total number of frames you expect to extract and the clip count.

**At skill completion:**
> Before marking media processing complete, verify:
> (1) audio.wav exists at correct path and is 16kHz mono
> (2) At least one frame file exists with correct naming convention
> (3) All output paths resolve correctly relative to project root
> Run: `ffprobe ./tmp/ep-audio/audio.wav` and confirm sample rate

---

## Step 1: Extract Full Audio

**Purpose:** Convert video to the audio format required by pyannote (diarization) and Whisper (transcription).

```bash
ffmpeg -i [input_video] \
  -ar 16000 \           # 16kHz sample rate (required by both pyannote and Whisper)
  -ac 1 \               # Mono (required by both)
  -c:a pcm_s16le \      # 16-bit PCM WAV
  /tmp/ep-audio/audio.wav
```

**Validation:** After extraction, verify:
- File exists at expected path
- Duration matches source video (within 0.5s tolerance)
- Sample rate is exactly 16000 Hz (use ffprobe)

**Error handling:**
- Unsupported codec → attempt conversion with `-vn` flag to strip video
- No audio stream detected → exit with clear error: "No audio stream found in video file"
- Insufficient disk space → check available space before extraction; warn if <500MB free

---

## Step 6: Extract Frames

**Purpose:** Extract JPEG frames from the source video at timestamps identified by SKILL-analysis.md.

**Two extraction modes run in parallel:**

### Deficit windows — baseline interval
```bash
ffmpeg -i [input_video] \
  -vf fps=1/5 \           # 1 frame per 5 seconds
  -q:v 5 \                # JPEG quality 85% (q:v 5 ≈ 85%)
  -ss [window_start] \
  -to [window_end] \
  /tmp/ep-frames/[timestamp]_baseline.jpg
```

### Trigger-point frames (deficit)
For each timestamp in trigger_map where trigger ∈ {filler, hedge, qa-transition, recovery}:
```bash
ffmpeg -i [input_video] \
  -ss [trigger_timestamp] \
  -vframes 1 \
  -q:v 5 \
  /tmp/ep-frames/[timestamp]_[trigger_type].jpg
```

### Positive windows — baseline interval
Same as deficit baseline, using positive window timestamps:
```bash
/tmp/ep-frames/[timestamp]_baseline-positive.jpg
```

### Trigger-point frames (positive)
For each timestamp in trigger_map where trigger ∈ {declarative-cluster, strategic-pause-claim}:
```bash
/tmp/ep-frames/[timestamp]_[trigger_type].jpg
```

**Filename convention (critical — downstream skills parse this):**
```
[6-digit-millisecond-timestamp]_[trigger-type].jpg
Example: 042340_hedge.jpg  (frame at 42.340 seconds, hedge trigger)
         127800_baseline.jpg
         089120_qa-transition.jpg
         055600_baseline-positive.jpg
```

**Trigger type values (exhaustive list):**
- `baseline` — 5-second interval, deficit window
- `baseline-positive` — 5-second interval, positive window
- `filler` — filler word timestamp
- `hedge` — hedging phrase timestamp
- `qa-transition` — Q&A transition moment
- `recovery` — post-pause recovery moment
- `declarative-cluster` — start of declarative ownership cluster
- `strategic-pause-claim` — strategic pause + claim combination

**Validation:** Log frame count per trigger type. Warn if any trigger type has 0 frames (may indicate timestamp parsing error).

---

## Step 9: Extract Evidence Clips

**Purpose:** Cut short video and audio clips at flagged observation timestamps for embedding in the HTML report.

**Input:** observation_list from SKILL-claude-api.md findings JSON. Each observation has:
```json
{
  "observation_id": "def_001",
  "polarity": "deficit",
  "timestamp_start": 42.1,
  "timestamp_end": 52.1,
  "media_type": "video"  // or "audio"
}
```

**Video clips (deficit and positive visual observations):**
```bash
ffmpeg -ss [start - 2s] \    # 2s pre-roll for context
  -i [input_video] \
  -t 15 \                    # max 15 seconds
  -c:v libx264 -crf 23 \
  -c:a aac \
  /tmp/ep-clips/[observation_id]_[polarity].mp4
```

**Audio clips (deficit and positive verbal observations):**
```bash
ffmpeg -ss [start - 1s] \    # 1s pre-roll
  -i /tmp/ep-audio/audio.wav \
  -t 20 \                    # max 20 seconds
  -c:a pcm_s16le \
  /tmp/ep-clips/[observation_id]_[polarity].wav
```

**Naming convention:**
```
[observation_id]_[polarity].[ext]
Example: def_001_deficit.mp4
         pos_003_positive.wav
```

**Error handling:**
- Timestamp outside video duration → clamp to video bounds, log warning
- Video clip > 15s → truncate and log
- Missing observation timestamp → skip clip, flag in report as "clip unavailable"

---

## Step 10: Generate Cleaned Audio

**Purpose:** Produce a version of the target speaker's audio with filler word segments surgically removed.

**Input:** `filler_cuts` list from SKILL-analysis.md:
```json
[
  {"start": 4.210, "end": 4.380, "token": "um"},
  {"start": 12.050, "end": 12.190, "token": "uh"},
  ...
]
```

**Process:**

1. Build an ffmpeg filter_complex expression that cuts each filler segment and crossfades the gaps:

```bash
# For each cut, use acrossfade with 20ms duration
# Build the filter chain dynamically based on filler_cuts list
ffmpeg -i /tmp/ep-audio/audio.wav \
  -filter_complex "[0:a]..." \  # generated filter chain
  -c:a pcm_s16le \
  ./reports/assets/[session-id]/[session-id]-cleaned.wav
```

2. Optional pace adjustment — if WPM in any 30s window exceeds 180:
```bash
ffmpeg -i [cleaned.wav] \
  -filter:a atempo=0.85 \    # ~15% slowdown to bring 185WPM → ~157WPM
  ./reports/assets/[session-id]/[session-id]-cleaned-paced.wav
```

**Validation:**
- Cleaned file duration should be shorter than original by (sum of filler segment durations)
- Tolerance: ±200ms (crossfade adds minimal duration)
- No audible pops: verify with ffmpeg loudnorm analysis

**Known limitation:** Whisper timestamp precision is ~50–100ms. Fillers under 200ms may not cut cleanly. Log all cuts where `end - start < 0.2s` for manual review.

---

## Step 11: Generate Cleaned Video (--clean-video flag)

**Purpose:** Apply the same cut list to the video track, producing a synced cleaned video.

**Input:** Same `filler_cuts` list as Step 10.

**Process:** Build a video filter_complex that removes the same segments from the video track:

```bash
ffmpeg -i [input_video] \
  -filter_complex "[0:v]..." \   # video cut filter chain
  -filter_complex "[0:a]..." \   # audio cut filter chain (same cuts)
  -c:v libx264 -crf 23 \
  -c:a aac \
  ./reports/assets/[session-id]/[session-id]-cleaned.mp4
```

**Critical constraint:** Video and audio cuts must be frame-accurate and synchronized. Any drift between audio and video tracks is a critical error.

**Note:** This step removes verbal disfluency segments only. It does not modify posture, eye contact, gesture, or any visual presence signal. This limitation must be stated in the report (Section 6).

---

## Step 12: Generate TTS Reference Audio (--tts flag)

**Purpose:** Render the fully corrected transcript as speech using Kokoro TTS at target pace.

**Input:** `corrections.assembled_text` from SKILL-claude-api.md — the full corrected transcript with pause markers inserted.

**Pause marker format (inserted by SKILL-claude-api.md):**
```
[PAUSE_1500] = 1.5 second pause (sentence boundary)
[PAUSE_2500] = 2.5 second pause (paragraph boundary)
```

**Process (Python subprocess):**
```python
# scripts/tts.py
from kokoro_onnx import Kokoro
import soundfile as sf

kokoro = Kokoro("kokoro-v0_19.onnx", "voices.bin")
# Target: 155 WPM — adjust speed parameter accordingly
samples, sample_rate = kokoro.create(text, voice="af", speed=0.9)
sf.write(output_path, samples, sample_rate)
```

**Install:** `pip install kokoro-onnx soundfile`

**Output:** `./reports/assets/[session-id]/[session-id]-tts-reference.wav`

**Report label (enforce in SKILL-report.md):**
> "This is a reference voice demonstrating corrected pacing and language. It is not a model of the speaker's voice."

---

## Temp Directory Management

All intermediate files use `/tmp/ep-[session-id]/` to prevent collisions between concurrent runs.

```
/tmp/ep-[session-id]/
├── audio/
│   └── audio.wav
├── frames/
│   └── [timestamp]_[trigger].jpg
└── clips/
    └── [observation_id]_[polarity].[ext]
```

Clean up `/tmp/ep-[session-id]/` after report generation unless `--keep-temp` flag is set.

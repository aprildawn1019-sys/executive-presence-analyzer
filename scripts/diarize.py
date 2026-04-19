#!/usr/bin/env python3
"""Speaker diarization using pyannote."""

import json
import sys

# Model preference order — try newest first, fall back to older
MODELS = [
    "pyannote/speaker-diarization-3.1",
    "pyannote/speaker-diarization-3.0",
]

def main():
    if len(sys.argv) < 4:
        print("Usage: diarize.py <audio_path> <output_path> <hf_token>", file=sys.stderr)
        sys.exit(1)

    audio_path = sys.argv[1]
    output_path = sys.argv[2]
    hf_token = sys.argv[3]

    try:
        from pyannote.audio import Pipeline
    except ImportError:
        print("Error: pyannote.audio not installed. Run: pip install pyannote.audio", file=sys.stderr)
        sys.exit(1)

    pipeline = None
    for model in MODELS:
        try:
            pipeline = Pipeline.from_pretrained(model, use_auth_token=hf_token)
            if pipeline is not None:
                print(f"Loaded model: {model}", file=sys.stderr)
                break
        except Exception as e:
            print(f"Could not load {model}: {e}", file=sys.stderr)
            continue

    if pipeline is None:
        print("Error: Could not load any diarization model.", file=sys.stderr)
        print("Check your HUGGINGFACE_TOKEN and accept model licenses at:", file=sys.stderr)
        for model in MODELS:
            print(f"  https://hf.co/{model}", file=sys.stderr)
        sys.exit(1)

    print("Running diarization...", file=sys.stderr)
    diarization = pipeline(audio_path)

    result = []
    for turn, _, speaker in diarization.itertracks(yield_label=True):
        result.append({
            "speaker": speaker,
            "start": round(turn.start, 3),
            "end": round(turn.end, 3)
        })

    with open(output_path, 'w') as f:
        json.dump(result, f, indent=2)

    print(f"Diarization complete: {len(result)} segments, "
          f"{len(set(r['speaker'] for r in result))} speakers detected", file=sys.stderr)

if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Voice reference matching using pyannote embeddings."""

import json
import sys
import os
import tempfile
import subprocess

def main():
    if len(sys.argv) < 4:
        print("Usage: match-speaker.py <reference_clip> <diarization_json> <audio_path> [hf_token]", file=sys.stderr)
        sys.exit(1)

    reference_path = sys.argv[1]
    diarization_path = sys.argv[2]
    audio_path = sys.argv[3]
    hf_token = sys.argv[4] if len(sys.argv) > 4 else None

    try:
        from pyannote.audio import Inference
        from scipy.spatial.distance import cosine
    except ImportError:
        print("Error: pyannote.audio or scipy not installed.", file=sys.stderr)
        sys.exit(1)

    with open(diarization_path) as f:
        segments = json.load(f)

    # Get unique speakers
    speakers = {}
    for seg in segments:
        spk = seg["speaker"]
        if spk not in speakers:
            speakers[spk] = seg  # first segment for each speaker

    inference = Inference("pyannote/embedding", window="whole", use_auth_token=hf_token)

    # Get reference embedding
    ref_embedding = inference(reference_path)

    best_match = None
    best_score = float('inf')

    for speaker_id, first_seg in speakers.items():
        # Extract first turn to temp file
        with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as tmp:
            tmp_path = tmp.name

        try:
            subprocess.run([
                'ffmpeg', '-y', '-i', audio_path,
                '-ss', str(first_seg['start']),
                '-to', str(first_seg['end']),
                '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le',
                tmp_path
            ], capture_output=True, check=True)

            turn_embedding = inference(tmp_path)
            distance = cosine(ref_embedding, turn_embedding)

            if distance < best_score:
                best_score = distance
                best_match = speaker_id
        finally:
            os.unlink(tmp_path)

    confidence = 1 - best_score
    threshold = 0.3

    if best_score < threshold:
        result = {"matched_speaker": best_match, "confidence": round(confidence, 3)}
    else:
        result = {"matched_speaker": None, "confidence": round(confidence, 3)}

    print(json.dumps(result))

if __name__ == "__main__":
    main()

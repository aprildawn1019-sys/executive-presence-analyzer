#!/usr/bin/env python3
"""TTS reference audio generation using Kokoro ONNX."""

import sys
import re
import numpy as np

def main():
    if len(sys.argv) < 3:
        print("Usage: tts.py <text_path> <output_path>", file=sys.stderr)
        sys.exit(1)

    text_path = sys.argv[1]
    output_path = sys.argv[2]

    try:
        from kokoro_onnx import Kokoro
        import soundfile as sf
    except ImportError:
        print("Error: kokoro-onnx or soundfile not installed. Run: pip install kokoro-onnx soundfile", file=sys.stderr)
        sys.exit(1)

    with open(text_path, 'r') as f:
        text = f.read()

    # Parse pause markers and split into chunks
    chunks = re.split(r'\[PAUSE_(\d+)\]', text)

    kokoro = Kokoro("kokoro-v0_19.onnx", "voices.bin")

    all_samples = []
    sample_rate = None

    for i, chunk in enumerate(chunks):
        if i % 2 == 0:
            # Text chunk
            chunk = chunk.strip()
            if not chunk:
                continue
            samples, sr = kokoro.create(chunk, voice="af", speed=0.9)  # ~155 WPM target
            if sample_rate is None:
                sample_rate = sr
            all_samples.append(samples)
        else:
            # Pause duration in milliseconds
            pause_ms = int(chunk)
            if sample_rate:
                silence = np.zeros(int(sample_rate * pause_ms / 1000), dtype=np.float32)
                all_samples.append(silence)

    if not all_samples or sample_rate is None:
        print("Error: No audio generated from text.", file=sys.stderr)
        sys.exit(1)

    combined = np.concatenate(all_samples)
    sf.write(output_path, combined, sample_rate)

    duration = len(combined) / sample_rate
    print(f"TTS reference generated: {duration:.1f}s", file=sys.stderr)

if __name__ == "__main__":
    main()

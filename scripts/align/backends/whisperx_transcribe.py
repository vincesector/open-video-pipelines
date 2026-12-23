#!/usr/bin/env python3
"""WhisperX transcription backend: the fallback when CrisperWhisper is not installed.
Not meant to be run directly with the system Python. autocut.py invokes it via:

    uv run --python 3.11 --with whisperx==3.8.6 python3 backends/whisperx_transcribe.py <audio.wav> <lang_code> [whisper model]

Full transcription (faster-whisper) followed by wav2vec2 forced alignment for word times. Whisper
smooths repeats out of its own transcript, so false starts are found less often than with a
verbatim ASR; the cut still works, it just leaves more stumbles for the user to catch by hand.

Prints one JSON object to stdout: {"words": [{"word","start","end"}, ...]}.
"""
import json
import sys


def main():
    audio_path, lang = sys.argv[1], sys.argv[2]
    whisper_model = sys.argv[3] if len(sys.argv) > 3 else "large-v3-turbo"

    import whisperx

    device = "cpu"
    audio = whisperx.load_audio(audio_path)
    model = whisperx.load_model(whisper_model, device, compute_type="int8", language=lang)
    result = model.transcribe(audio, batch_size=8, language=lang)
    align_model, metadata = whisperx.load_align_model(language_code=lang, device=device)
    result = whisperx.align(result["segments"], align_model, metadata, audio, device, return_char_alignments=False)

    words = []
    for seg in result["segments"]:
        for w in seg.get("words", []):
            if w.get("start") is None or w.get("end") is None:
                continue
            words.append({"word": w.get("word"), "start": float(w["start"]), "end": float(w["end"])})
    json.dump({"words": words}, sys.stdout)


if __name__ == "__main__":
    main()

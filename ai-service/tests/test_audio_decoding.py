"""Compatibilidad real entre faster-whisper y PyAV, sin descargar modelos.

Se saltea si los motores no están instalados (requirements-dev.txt no los trae).
"""

import io

import pytest


def browser_like_recording(seconds: float = 1.0) -> bytes:
    """Un WebM/Opus mono como el que graba MediaRecorder en Chrome."""
    av = pytest.importorskip("av")
    np = pytest.importorskip("numpy")
    rate = 48_000
    samples = (0.3 * np.sin(2 * np.pi * 440 * np.arange(int(rate * seconds)) / rate)).astype(np.float32)
    buffer = io.BytesIO()
    with av.open(buffer, mode="w", format="webm") as container:
        stream = container.add_stream("libopus", rate=rate, layout="mono")
        frame = av.AudioFrame.from_ndarray(samples.reshape(1, -1), format="flt", layout="mono")
        frame.rate = rate
        for packet in stream.encode(frame):
            container.mux(packet)
        for packet in stream.encode(None):
            container.mux(packet)
    return buffer.getvalue()


def test_faster_whisper_decodes_browser_recordings():
    pytest.importorskip("faster_whisper")
    from faster_whisper.audio import decode_audio

    audio = decode_audio(io.BytesIO(browser_like_recording()), sampling_rate=16_000)
    assert 15_000 < len(audio) < 17_000


def test_voice_activity_filter_ignores_a_plain_tone():
    pytest.importorskip("faster_whisper")
    from faster_whisper.audio import decode_audio
    from faster_whisper.vad import VadOptions, get_speech_timestamps

    audio = decode_audio(io.BytesIO(browser_like_recording()), sampling_rate=16_000)
    assert get_speech_timestamps(audio, VadOptions()) == []

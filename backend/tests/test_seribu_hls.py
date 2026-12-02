"""Seribu Wajah HLS capture (FFmpeg subprocess) without any network.

Every test mocks ``requests`` (token fetch) and ``subprocess.Popen`` (ffmpeg),
so nothing here touches the real site or spawns ffmpeg. It checks the pieces
that are easy to get wrong: the stream URL, the token fetch + its dedupe cache,
the ffmpeg argument list, a writable decoded frame, and the session age limit.
"""
from __future__ import annotations

import time
import types

import numpy as np
import pytest

from citysight.pipeline import seribu_hls
from citysight.pipeline.stream_reader import ReaderSettings


def settings(**over) -> ReaderSettings:
    base = dict(
        frame_interval=0.2,
        read_timeout_ms=10000,
        open_timeout_ms=10000,
        seribu_mode="hls",
        seribu_api_url="https://api.example.test/cctvs",
        seribu_api_key="KEY123",
        seribu_stream_base="https://seribuwajah.example.test",
        seribu_referer="https://seribuwajah.example.test/",
    )
    base.update(over)
    return ReaderSettings(**base)


@pytest.fixture(autouse=True)
def _clear_token_cache():
    seribu_hls._TOKEN_CACHE.clear()
    yield
    seribu_hls._TOKEN_CACHE.clear()


class FakeProc:
    """Stands in for the ffmpeg subprocess: stdout.read() drains a byte buffer."""

    def __init__(self, data: bytes = b""):
        self._data = bytearray(data)
        self.stdout = self
        self.returncode = None

    def read(self, n: int) -> bytes:
        chunk = bytes(self._data[:n])
        del self._data[:n]
        return chunk

    def poll(self):
        return self.returncode

    def close(self):
        pass

    def terminate(self):
        self.returncode = 0

    def wait(self, timeout=None):
        return 0

    def kill(self):
        self.returncode = -9


def fake_response(token):
    cookies = types.SimpleNamespace(get=lambda name: token if name == "stream_token" else None)
    return types.SimpleNamespace(raise_for_status=lambda: None, cookies=cookies)


# -- URL building -------------------------------------------------------------

def test_stream_url_builds_hls_master_playlist():
    url = seribu_hls.stream_url(31, "https://seribuwajah.example.test/")
    assert url == "https://seribuwajah.example.test/cctv_31/index.m3u8"


# -- token fetch + cache ------------------------------------------------------

def test_fetch_token_returns_cookie_and_sends_api_key(monkeypatch):
    import requests

    seen = {}

    def fake_get(url, headers=None, timeout=None):
        seen["url"] = url
        seen["headers"] = headers
        return fake_response("TOK")

    monkeypatch.setattr(requests, "get", fake_get)
    token = seribu_hls._fetch_token(
        "https://api.example.test/cctvs", "KEY123", "https://seribuwajah.example.test/"
    )
    assert token == "TOK"
    assert seen["url"] == "https://api.example.test/cctvs"
    assert seen["headers"]["x-api-key"] == "KEY123"


def test_fetch_token_dedupes_within_cache_window(monkeypatch):
    import requests

    calls = {"n": 0}

    def fake_get(url, headers=None, timeout=None):
        calls["n"] += 1
        return fake_response("TOK")

    monkeypatch.setattr(requests, "get", fake_get)
    a = seribu_hls._fetch_token("https://api.example.test/cctvs", "KEY123", "r")
    b = seribu_hls._fetch_token("https://api.example.test/cctvs", "KEY123", "r")
    assert a == b == "TOK"
    assert calls["n"] == 1  # second call served from the short dedupe cache


# -- ffmpeg argument assembly -------------------------------------------------

def _open_capture(monkeypatch, data=b"", size=(1280, 720), **over):
    recorded = {}

    def fake_popen(cmd, **kwargs):
        recorded["cmd"] = cmd
        recorded["kwargs"] = kwargs
        return FakeProc(data)

    monkeypatch.setattr(seribu_hls, "_ffmpeg_binary", lambda: "ffmpeg")
    monkeypatch.setattr(seribu_hls, "_probe_size", lambda *a, **k: size)
    monkeypatch.setattr(seribu_hls.subprocess, "Popen", fake_popen)
    cap = seribu_hls.FFmpegHLSCapture(31, "TOK", settings(**over))
    return cap, recorded


def test_ffmpeg_cmd_has_headers_before_input_and_scaled_fps(monkeypatch):
    cap, recorded = _open_capture(monkeypatch)
    cmd = recorded["cmd"]
    assert cmd[0] == "ffmpeg"
    # headers must precede the input (ffmpeg treats -headers as an input option)
    assert cmd.index("-headers") < cmd.index("-i")
    # the input is the HLS master playlist for camera 31
    assert cmd[cmd.index("-i") + 1] == "https://seribuwajah.example.test/cctv_31/index.m3u8"
    # the cookie token rides in the header block
    headers = cmd[cmd.index("-headers") + 1]
    assert "Cookie: stream_token=TOK" in headers
    # frame_interval 0.2 -> 5 fps, scaled to the probed size
    assert "fps=5.000000" in " ".join(cmd)
    assert "scale=1280:720" in " ".join(cmd)
    # real-time pull + raw BGR output on stdout
    assert "-re" in cmd
    assert cmd[-5:] == ["-pix_fmt", "bgr24", "-f", "rawvideo", "-"]
    assert cap.isOpened()


def test_ffmpeg_not_found_yields_unopened_capture(monkeypatch):
    monkeypatch.setattr(seribu_hls, "_ffmpeg_binary", lambda: None)
    cap = seribu_hls.FFmpegHLSCapture(31, "TOK", settings())
    assert not cap.isOpened()


# -- decoded frame is writable ------------------------------------------------

def test_retrieve_returns_a_writable_frame(monkeypatch):
    # 4x2 BGR frame = 24 bytes
    payload = bytes(range(24))
    cap, _ = _open_capture(monkeypatch, data=payload, size=(4, 2))
    assert cap.grab() is True
    ok, frame = cap.retrieve()
    assert ok
    assert frame.shape == (2, 4, 3)
    assert frame.flags.writeable  # drawing boxes onto it must not raise
    frame[0, 0, 0] = 255  # would raise if the buffer were read-only


def test_grab_returns_false_when_stream_ends(monkeypatch):
    cap, _ = _open_capture(monkeypatch, data=b"", size=(4, 2))
    assert cap.grab() is False  # ffmpeg produced no bytes -> disconnect


# -- planned session recycle --------------------------------------------------

def test_grab_recycles_after_session_deadline(monkeypatch):
    payload = bytes(24)
    cap, _ = _open_capture(monkeypatch, data=payload + payload, size=(4, 2))
    assert cap.grab() is True
    cap._deadline = time.monotonic() - 1  # pretend the ~2.5 h token window elapsed
    assert cap.grab() is False  # recycle: caller reopens with a fresh token


# -- open_seribu_hls guards ---------------------------------------------------

def test_open_rejects_non_seribu_url(monkeypatch):
    cap = seribu_hls.open_seribu_hls("rtsp://somewhere.test/x", settings())
    assert not cap.isOpened()


def test_open_returns_closed_when_no_token(monkeypatch):
    monkeypatch.setattr(seribu_hls, "_fetch_token", lambda *a, **k: None)
    cap = seribu_hls.open_seribu_hls(
        "https://seribuwajah.bandarlampungkota.go.id/list?cctv=31", settings()
    )
    assert not cap.isOpened()

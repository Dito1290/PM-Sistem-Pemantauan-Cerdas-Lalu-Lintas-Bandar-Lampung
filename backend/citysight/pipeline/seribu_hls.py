"""Read Seribu Wajah cameras from their HLS stream with the SYSTEM ffmpeg.

The light alternative to ``browser_capture.BrowserCapture``: no Chrome. The
stream host answers 401 to anonymous requests; the public site unlocks it with a
short-lived ``stream_token`` cookie that the camera-list API hands out for its
``x-api-key``. We send that cookie to ffmpeg as an HTTP header.

Why a subprocess and not cv2.VideoCapture: the ffmpeg bundled inside the
opencv-python wheel on Windows has no HTTPS/TLS, so it cannot open these
``https://`` HLS streams at all (verified 2026-12-02: cv2 fails instantly while
``requests`` and a system ffmpeg both get 200). So we drive a system ffmpeg
(``ffmpeg`` on PATH, or env ``FFMPEG_BINARY``), which has TLS, and read raw
BGR frames from its stdout.

The returned object follows the ``Capture`` protocol of stream_reader, so
pacing, sampling and reconnect stay StreamReader's, unchanged. The token lasts
~3 h; a reconnect re-opens with a fresh one (cached, see _fetch_token).
"""
from __future__ import annotations

import logging
import os
import shutil
import subprocess
import threading
import time

from .browser_capture import seribu_wajah_camera

log = logging.getLogger(__name__)

_TOKEN_LOCK = threading.Lock()
_TOKEN_CACHE: dict[str, tuple[str, float]] = {}
# Short cache: just long enough to dedupe the burst when several cameras (re)open
# together, so every (re)connect still pulls an essentially fresh token.
_TOKEN_TTL_SECONDS = 120.0

# Proactively recycle the ffmpeg session before the stream_token's ~3 h server
# expiry, so a fresh cookie is always used and ffmpeg never gets stuck retrying an
# expired one. On recycle, grab() reports a disconnect and the caller's reconnect
# loop (StreamReader, or the viewer) reopens with a new token. Override per deploy.
_MAX_SESSION_SECONDS = float(os.getenv("SERIBU_SESSION_MAX_SECONDS", str(2.5 * 3600)))

_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
)
# Frames are scaled to at most this wide, matching browser_capture so the rest of
# the pipeline (YOLO at 960, Redis, worker) sees the same size either way.
CAPTURE_MAX_WIDTH = 1280
_DEFAULT_SIZE = (1280, 720)  # used only if probing the stream size fails (16:9)


def _ffmpeg_binary() -> str | None:
    return os.getenv("FFMPEG_BINARY") or shutil.which("ffmpeg")


def _ffprobe_binary(ffmpeg: str) -> str | None:
    probe = os.getenv("FFPROBE_BINARY") or shutil.which("ffprobe")
    if probe:
        return probe
    guess = os.path.join(os.path.dirname(ffmpeg), "ffprobe.exe" if os.name == "nt" else "ffprobe")
    return guess if os.path.isfile(guess) else None


def _fetch_token(api_url: str, api_key: str, referer: str) -> str | None:
    import requests

    with _TOKEN_LOCK:
        cached = _TOKEN_CACHE.get(api_key)
        if cached and time.monotonic() < cached[1]:
            return cached[0]
    resp = requests.get(
        api_url,
        headers={
            "x-api-key": api_key,
            "accept": "application/json, text/plain, */*",
            "referer": referer,
            "origin": referer.rstrip("/"),
            "user-agent": _USER_AGENT,
        },
        timeout=20,
    )
    resp.raise_for_status()
    token = resp.cookies.get("stream_token")
    if token:
        with _TOKEN_LOCK:
            _TOKEN_CACHE[api_key] = (token, time.monotonic() + _TOKEN_TTL_SECONDS)
    return token


def stream_url(cctv_id: int, stream_base: str) -> str:
    """HLS master playlist URL for a Seribu Wajah camera id."""
    return f"{stream_base.rstrip('/')}/cctv_{cctv_id}/index.m3u8"


def _header_block(token: str, referer: str) -> str:
    return f"Cookie: stream_token={token}\r\nUser-Agent: {_USER_AGENT}\r\nReferer: {referer}\r\n"


def _even(n: int) -> int:
    return n - (n % 2)


def _probe_size(ffprobe: str, headers: str, url: str, timeout: float) -> tuple[int, int]:
    if not ffprobe:
        return _DEFAULT_SIZE
    cmd = [ffprobe, "-loglevel", "error", "-headers", headers,
           "-select_streams", "v:0", "-show_entries", "stream=width,height",
           "-of", "csv=p=0", url]
    try:
        out = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout).stdout.strip()
        iw, ih = (int(x) for x in out.split(",")[:2])
    except Exception:  # noqa: BLE001 - fall back to a sane default
        return _DEFAULT_SIZE
    if iw <= 0 or ih <= 0:
        return _DEFAULT_SIZE
    tw = _even(min(CAPTURE_MAX_WIDTH, iw))
    th = _even(round(ih * tw / iw))
    return tw, th


class FFmpegHLSCapture:
    """Capture-protocol stream backed by a system ffmpeg subprocess.

    ffmpeg decodes the HLS stream and writes raw BGR frames to stdout at
    ``fps`` (derived from the reader's frame interval), scaled to CAPTURE_MAX_WIDTH.
    """

    def __init__(self, cctv_id: int, token: str, settings) -> None:
        self.cctv_id = cctv_id
        self.proc: subprocess.Popen[bytes] | None = None
        self._buf: bytearray | None = None
        self._deadline = time.monotonic() + _MAX_SESSION_SECONDS  # recycle before token expiry
        self.width, self.height = _DEFAULT_SIZE
        self._frame_bytes = self.width * self.height * 3
        self.fps = 1.0 / (settings.frame_interval if settings.frame_interval > 0 else 0.2)

        ffmpeg = _ffmpeg_binary()
        if not ffmpeg:
            log.error("Seribu HLS camera %s: no system ffmpeg on PATH (set FFMPEG_BINARY).", cctv_id)
            return

        url = stream_url(cctv_id, settings.seribu_stream_base)
        headers = _header_block(token, settings.seribu_referer)
        self.width, self.height = _probe_size(
            _ffprobe_binary(ffmpeg), headers, url, settings.open_timeout_ms / 1000
        )
        self._frame_bytes = self.width * self.height * 3

        read_timeout_us = int(settings.read_timeout_ms * 1000)
        cmd = [
            ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin",
            # resilient HTTP for a long-running live pull
            "-reconnect", "1", "-reconnect_streamed", "1", "-reconnect_delay_max", "2",
            "-rw_timeout", str(read_timeout_us),
            # Read at the stream's native rate (like a video player) so frames
            # come out paced instead of in per-segment bursts -> smooth playback.
            "-re",
            "-headers", headers,
            "-i", url,
            "-an",
            "-vf", f"fps={self.fps:.6f},scale={self.width}:{self.height}",
            "-pix_fmt", "bgr24", "-f", "rawvideo", "-",
        ]
        try:
            self.proc = subprocess.Popen(
                cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                stdin=subprocess.DEVNULL, bufsize=self._frame_bytes,
            )
        except Exception as exc:  # noqa: BLE001 - isOpened() False -> StreamReader reconnects
            log.warning("Seribu HLS camera %s: cannot start ffmpeg: %s", cctv_id, exc)
            self.proc = None

    # -- Capture protocol --------------------------------------------------
    def isOpened(self) -> bool:
        return self.proc is not None and self.proc.poll() is None

    def _read_exact(self, n: int) -> bytearray | None:
        assert self.proc is not None and self.proc.stdout is not None
        # bytearray (not bytes): np.frombuffer on it yields a WRITABLE frame, so
        # downstream code (drawing boxes, annotating the live preview) can edit it.
        chunks = bytearray()
        while len(chunks) < n:
            part = self.proc.stdout.read(n - len(chunks))
            if not part:
                return None  # ffmpeg exited / stream ended
            chunks.extend(part)
        return chunks

    def grab(self) -> bool:
        if self.proc is None or self.proc.stdout is None:
            return False
        if time.monotonic() >= self._deadline:
            # Planned recycle: end this session so the caller reopens with a fresh token.
            log.info("Seribu HLS camera %s: recycling session for a fresh stream_token.", self.cctv_id)
            return False
        buf = self._read_exact(self._frame_bytes)
        if buf is None:
            return False
        self._buf = buf
        return True

    def retrieve(self):
        if self._buf is None:
            return False, None
        import numpy as np

        frame = np.frombuffer(self._buf, np.uint8).reshape(self.height, self.width, 3)
        self._buf = None
        return True, frame

    def get(self, prop: int) -> float:
        import cv2

        if prop == cv2.CAP_PROP_FPS:
            return self.fps
        if prop == cv2.CAP_PROP_FRAME_WIDTH:
            return float(self.width)
        if prop == cv2.CAP_PROP_FRAME_HEIGHT:
            return float(self.height)
        return 0.0

    def set(self, prop: int, value: float) -> bool:
        return False  # live: no seeking

    def release(self) -> None:
        proc, self.proc = self.proc, None
        if proc is None:
            return
        for stream in (proc.stdout,):
            try:
                if stream:
                    stream.close()
            except Exception:  # noqa: BLE001
                pass
        try:
            proc.terminate()
            proc.wait(timeout=3)
        except Exception:  # noqa: BLE001
            try:
                proc.kill()
            except Exception:  # noqa: BLE001
                pass


def open_seribu_hls(url: str, settings) -> object:
    """Open a Seribu Wajah ``.../list?cctv=<id>`` URL as an HLS capture.

    Returns an object whose ``isOpened()`` is False if the token or ffmpeg could
    not be set up, so StreamReader retries.
    """
    cctv_id = seribu_wajah_camera(url)
    if cctv_id is None:
        return _Closed()
    try:
        token = _fetch_token(settings.seribu_api_url, settings.seribu_api_key, settings.seribu_referer)
    except Exception as exc:  # noqa: BLE001
        log.warning("Seribu HLS camera %s: cannot get stream_token: %s", cctv_id, exc)
        return _Closed()
    if not token:
        log.warning("Seribu HLS camera %s: API returned no stream_token cookie.", cctv_id)
        return _Closed()
    return FFmpegHLSCapture(cctv_id, token, settings)


class _Closed:
    """A capture that never opens; StreamReader treats it as a failed connect."""

    def isOpened(self) -> bool:
        return False

    def grab(self) -> bool:
        return False

    def retrieve(self):
        return False, None

    def get(self, prop: int) -> float:
        return 0.0

    def set(self, prop: int, value: float) -> bool:
        return False

    def release(self) -> None:
        pass

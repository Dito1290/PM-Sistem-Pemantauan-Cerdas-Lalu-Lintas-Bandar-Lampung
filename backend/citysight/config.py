"""Application configuration loaded from environment variables.

Every tunable that the proposal lists (frame rate, confidence, IoU, queue size,
reconnect delay, ...) lives here so it can be changed without editing code.
Secrets have no usable defaults: the app refuses to start in production mode
without them.
"""
from __future__ import annotations

import json
import os
from datetime import timedelta

from dotenv import load_dotenv

load_dotenv()


def _bool(name: str, default: bool = False) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _int(name: str, default: int) -> int:
    return int(os.getenv(name, str(default)))


def _float(name: str, default: float) -> float:
    return float(os.getenv(name, str(default)))


def _list(name: str, default: str = "") -> list[str]:
    raw = os.getenv(name, default)
    return [item.strip() for item in raw.split(",") if item.strip()]


class Config:
    ENV_NAME = "base"
    TESTING = False

    # --- Secrets ---------------------------------------------------------
    SECRET_KEY = os.getenv("SECRET_KEY", "")
    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "")

    # --- Database --------------------------------------------------------
    SQLALCHEMY_DATABASE_URI = os.getenv(
        "DATABASE_URL", "postgresql+psycopg://citysight@127.0.0.1:5432/citysight"
    )
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {"pool_pre_ping": True}

    # --- Redis / Celery --------------------------------------------------
    REDIS_URL = os.getenv("REDIS_URL", "redis://127.0.0.1:6379/0")
    CELERY_BROKER_URL = os.getenv("CELERY_BROKER_URL", REDIS_URL)
    CELERY_RESULT_BACKEND = os.getenv("CELERY_RESULT_BACKEND") or None

    # --- Auth ------------------------------------------------------------
    JWT_ACCESS_TOKEN_EXPIRES = timedelta(minutes=_int("JWT_ACCESS_TOKEN_EXPIRES_MINUTES", 60))
    JWT_TOKEN_LOCATION = ["headers", "query_string"]
    JWT_QUERY_STRING_NAME = "access_token"
    JWT_ERROR_MESSAGE_KEY = "message"
    BCRYPT_ROUNDS = _int("BCRYPT_ROUNDS", 12)
    LOGIN_MAX_ATTEMPTS = _int("LOGIN_MAX_ATTEMPTS", 5)
    LOGIN_LOCKOUT_SECONDS = _int("LOGIN_LOCKOUT_SECONDS", 900)

    # --- HTTP ------------------------------------------------------------
    FRONTEND_ORIGINS = _list("FRONTEND_ORIGINS", "http://localhost:5173")
    TRUSTED_PROXY_COUNT = _int("TRUSTED_PROXY_COUNT", 0)
    MAX_CONTENT_LENGTH = 64 * 1024

    # --- Video pipeline (proposal Bab 5.2.1 c/d, Tabel 20) ---------------
    MAX_ACTIVE_CAMERAS = _int("MAX_ACTIVE_CAMERAS", 3)
    FRAME_INTERVAL_SECONDS = _float("FRAME_INTERVAL_SECONDS", 0.2)
    # Every captured frame is detected and shown live; only the first frame of
    # each interval per camera is stored (advisor: one row per minute). 0 = all.
    DETECTION_SAVE_INTERVAL_SECONDS = _float("DETECTION_SAVE_INTERVAL_SECONDS", 60)
    # 0 = YOLO on every captured frame. > 0 = YOLO at most this often per camera while the
    # live view still shows every captured frame with the latest boxes (CPU-only servers,
    # docs/DECISIONS.md section 14).
    DETECTION_INTERVAL_SECONDS = _float("DETECTION_INTERVAL_SECONDS", 0)
    # Vehicle IDs per camera (pipeline/tracking.py, docs/DECISIONS.md section 16).
    TRACKING_ENABLED = _bool("TRACKING_ENABLED", True)
    TRACK_BUFFER_SECONDS = _float("TRACK_BUFFER_SECONDS", 2.0)  # keep a lost vehicle's ID this long
    TRACK_RESET_SECONDS = _float("TRACK_RESET_SECONDS", 10.0)  # no frame this long = new IDs
    # Largest gap between predicted and detected position, in box sizes.
    TRACK_MAX_DISTANCE = _float("TRACK_MAX_DISTANCE", 1.5)
    TRACK_MAX_DISTANCE_NEW = _float("TRACK_MAX_DISTANCE_NEW", 2.5)  # vehicle seen once: velocity unknown
    # Counting lines (zones file "lines", pipeline/line_counter.py): how long a vehicle must
    # stay on the new side before its crossing counts (2 frames at 5 fps, 1 at 3 fps).
    LINE_HYSTERESIS_SECONDS = _float("LINE_HYSTERESIS_SECONDS", 0.35)
    FRAME_QUEUE_MAX = _int("FRAME_QUEUE_MAX", 10)
    FRAME_MAX_AGE_SECONDS = _float("FRAME_MAX_AGE_SECONDS", 5.0)
    JPEG_QUALITY = _int("JPEG_QUALITY", 80)
    STREAM_RECONNECT_DELAY_SECONDS = _float("STREAM_RECONNECT_DELAY_SECONDS", 5.0)
    STREAM_OPEN_TIMEOUT_MS = _int("STREAM_OPEN_TIMEOUT_MS", 10000)
    STREAM_READ_TIMEOUT_MS = _int("STREAM_READ_TIMEOUT_MS", 10000)
    CAMERA_SYNC_INTERVAL_SECONDS = _float("CAMERA_SYNC_INTERVAL_SECONDS", 10.0)
    STREAM_ALLOWED_SCHEMES = _list("STREAM_ALLOWED_SCHEMES", "rtsp,rtsps,http,https")
    # Optional host allowlist; empty means any host for the allowed schemes.
    STREAM_ALLOWED_HOSTS = _list("STREAM_ALLOWED_HOSTS", "")
    # Local video files are only for the proposal's "sumber cadangan" testing.
    ALLOW_FILE_SOURCES = _bool("ALLOW_FILE_SOURCES", False)
    # Seribu Wajah cameras (stream_url .../list?cctv=<id>) are read through
    # the public web player with Playwright. "chrome" uses the installed
    # Google Chrome; empty uses Playwright's Chromium (playwright install chromium).
    BROWSER_CHANNEL = os.getenv("BROWSER_CHANNEL", "")
    # How to capture Seribu Wajah cameras:
    #   "hls" (default) - read the HLS stream directly with a system FFmpeg (light, no Chrome).
    #   "browser"       - Playwright web player, heavy (one Chrome per camera); fallback/rollback.
    # HLS needs a stream_token cookie, obtained by calling the camera-list API with
    # SERIBU_API_KEY, plus a system ffmpeg that supports HTTPS. The token lasts ~3 h; a
    # reconnect refetches it. See citysight/pipeline/seribu_hls.py and docs/DECISIONS.md.
    SERIBU_CAPTURE_MODE = os.getenv("SERIBU_CAPTURE_MODE", "hls").strip().lower()
    SERIBU_API_URL = os.getenv("SERIBU_API_URL", "https://api-newseribuwajah.bandarlampungkota.go.id/cctvs")
    SERIBU_API_KEY = os.getenv("SERIBU_API_KEY", "")
    # The API's streamUrl points at stream-new... but that host answers 525; the
    # web player loads the path from the main origin, which proxies the stream and
    # accepts the stream_token cookie. Verified 2026-12-02: main origin -> 200 #EXTM3U.
    SERIBU_STREAM_BASE = os.getenv("SERIBU_STREAM_BASE", "https://seribuwajah.bandarlampungkota.go.id")
    SERIBU_REFERER = os.getenv("SERIBU_REFERER", "https://seribuwajah.bandarlampungkota.go.id/")

    # --- YOLO ------------------------------------------------------------
    # No default weights ship with the repo; the variant (YOLOv8n / YOLO11n /
    # YOLO26n) is chosen after tests AI-01 and PT-01 (proposal Tabel 20).
    YOLO_MODEL_PATH = os.getenv("YOLO_MODEL_PATH", "models/yolo.pt")
    YOLO_CONFIDENCE = _float("YOLO_CONFIDENCE", 0.70)
    YOLO_IOU = _float("YOLO_IOU", 0.50)
    YOLO_DEVICE = os.getenv("YOLO_DEVICE", "") or None
    YOLO_IMGSZ = _int("YOLO_IMGSZ", 640)
    # Class-agnostic NMS: overlapping boxes (IoU > YOLO_IOU) count as one
    # object even if labelled car and truck, per proposal Bab 5.2.1 d.
    YOLO_AGNOSTIC_NMS = _bool("YOLO_AGNOSTIC_NMS", True)
    # Vehicle boxes covering more than this share of the frame are dropped (0 = off).
    # The Roboflow fine-tune learned close-up photos and sometimes boxes half a CCTV view
    # as one "motorcycle"; real vehicles on our cameras stay under ~21% (DECISIONS 18).
    YOLO_MAX_BOX_AREA = _float("YOLO_MAX_BOX_AREA", 0.40)
    # People detection (people_on_road indication) is switched off for now on the
    # advisor's advice: focus on vehicles first. Kept off even if .env sets it.
    # To switch it back on: os.getenv("YOLO_PERSON_CLASS", "person").
    YOLO_PERSON_CLASS = ""
    # Maps our categories to the label names in model.names. Override when a
    # custom model uses different names (e.g. {"motorcycle": "motor"}).
    YOLO_CLASS_NAMES = json.loads(
        os.getenv(
            "YOLO_CLASS_NAMES",
            '{"car": "car", "motorcycle": "motorcycle", "bus": "bus", "truck": "truck"}',
        )
    )

    # --- Statistics ------------------------------------------------------
    REPORT_TIMEZONE = os.getenv("REPORT_TIMEZONE", "Asia/Jakarta")
    HOURLY_AGGREGATION_MINUTE = _int("HOURLY_AGGREGATION_MINUTE", 5)
    HOURLY_AGGREGATION_LOOKBACK_HOURS = _int("HOURLY_AGGREGATION_LOOKBACK_HOURS", 2)

    # --- Anomaly indications (docs/DECISIONS.md section 8) ---------------
    # high_density: every frame in the last WINDOW minutes (at least MIN_FRAMES
    # frames) shows >= max(MIN_VEHICLES, RATIO x usual vehicles per frame).
    # "Usual" is the median of hourly_stats.avg_vehicle over BASELINE_DAYS,
    # same hour of day if there are enough hours, otherwise all hours.
    ANOMALY_DENSITY_RATIO = _float("ANOMALY_DENSITY_RATIO", 2.0)
    ANOMALY_DENSITY_MIN_VEHICLES = _int("ANOMALY_DENSITY_MIN_VEHICLES", 15)
    ANOMALY_DENSITY_WINDOW_MINUTES = _float("ANOMALY_DENSITY_WINDOW_MINUTES", 4)
    ANOMALY_DENSITY_MIN_FRAMES = _int("ANOMALY_DENSITY_MIN_FRAMES", 3)
    ANOMALY_BASELINE_DAYS = _int("ANOMALY_BASELINE_DAYS", 14)
    # stopped_vehicle: a vehicle stays in place this long inside the camera's
    # road zone while other traffic in the zone moves. Zones: JSON file
    # {"<camera_id>": [[x, y], ...]} relative to the frame (scripts/atur_zona.py);
    # cameras without a zone are not checked.
    ANOMALY_STOPPED_SECONDS = _float("ANOMALY_STOPPED_SECONDS", 120)
    ANOMALY_ZONES_FILE = os.getenv("ANOMALY_ZONES_FILE", "zones.json")
    # Photo of each indication (red boxes), served at /api/anomalies/<id>/photo
    # for the operator's review. Empty = do not keep photos.
    ANOMALY_PHOTO_DIR = os.getenv("ANOMALY_PHOTO_DIR", "data/anomaly_photos")
    # people_on_road: at least MIN people (not riding a vehicle) stay around one
    # spot inside the road zone for SECONDS (crossings and passers-by move on). Needs YOLO_PERSON_CLASS and a zone for the camera.
    ANOMALY_PEOPLE_MIN = _int("ANOMALY_PEOPLE_MIN", 3)
    ANOMALY_PEOPLE_SECONDS = _float("ANOMALY_PEOPLE_SECONDS", 30)
    # Both live checks ignore boxes lower than this share of the frame height
    # (far away, unreliable). Measured on Seribu Wajah, 2026-11-24.
    ANOMALY_MIN_BOX_HEIGHT = _float("ANOMALY_MIN_BOX_HEIGHT", 0.06)
    # camera_offline: an active camera has no processed frame for this long.
    ANOMALY_OFFLINE_MINUTES = _float("ANOMALY_OFFLINE_MINUTES", 5)
    # Optional Telegram alert when an anomaly starts or ends; empty = off.
    TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "")
    TELEGRAM_CHAT_ID = os.getenv("TELEGRAM_CHAT_ID", "")

    # --- Logging ---------------------------------------------------------
    LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO")
    LOG_DIR = os.getenv("LOG_DIR", "")


class DevelopmentConfig(Config):
    ENV_NAME = "development"


class ProductionConfig(Config):
    ENV_NAME = "production"


class TestingConfig(Config):
    ENV_NAME = "testing"
    TESTING = True
    SECRET_KEY = "test-secret-key-not-for-production-use-0123456789"
    JWT_SECRET_KEY = "test-jwt-secret-not-for-production-use-0123456789"
    SQLALCHEMY_DATABASE_URI = os.getenv(
        "TEST_DATABASE_URL", "postgresql+psycopg://citysight@127.0.0.1:5432/citysight_test"
    )
    REDIS_URL = os.getenv("TEST_REDIS_URL", "fakeredis://")
    CELERY_BROKER_URL = "memory://"
    LOGIN_MAX_ATTEMPTS = 5
    BCRYPT_ROUNDS = 4  # speed only; production default stays 12
    ALLOW_FILE_SOURCES = True
    # Tests mock the capture entirely; stay on "browser" so no SERIBU_API_KEY is required.
    SERIBU_CAPTURE_MODE = "browser"
    TELEGRAM_BOT_TOKEN = ""
    TELEGRAM_CHAT_ID = ""
    DETECTION_SAVE_INTERVAL_SECONDS = 0  # existing tests expect one row per frame
    TRACKING_ENABLED = False  # existing tests compare boxes; tracking tests switch it on
    ANOMALY_ZONES_FILE = ""  # no zones unless a test sets a file
    ANOMALY_PHOTO_DIR = ""  # no photos unless a test sets a folder


CONFIGS = {
    "development": DevelopmentConfig,
    "production": ProductionConfig,
    "testing": TestingConfig,
}


def get_config(name: str | None = None) -> type[Config]:
    name = name or os.getenv("APP_ENV", "development")
    try:
        return CONFIGS[name]
    except KeyError as error:
        raise RuntimeError(f"Unknown APP_ENV '{name}'. Use one of {sorted(CONFIGS)}") from error


def validate_config(config: dict) -> None:
    """Fail fast on unsafe or inconsistent settings."""
    for key in ("SECRET_KEY", "JWT_SECRET_KEY"):
        value = config.get(key) or ""
        if len(value) < 32:
            raise RuntimeError(
                f"{key} must be set to a random value of at least 32 characters "
                "(see .env.example)."
            )
    if not 0 < config["YOLO_CONFIDENCE"] <= 1 or not 0 < config["YOLO_IOU"] <= 1:
        raise RuntimeError("YOLO_CONFIDENCE and YOLO_IOU must be in (0, 1].")
    if not 0 <= config["YOLO_MAX_BOX_AREA"] <= 1:
        raise RuntimeError("YOLO_MAX_BOX_AREA must be in [0, 1] (0 = off).")
    if not 10 <= config["BCRYPT_ROUNDS"] <= 15 and not config.get("TESTING"):
        raise RuntimeError("BCRYPT_ROUNDS must be between 10 and 15.")
    if config["FRAME_QUEUE_MAX"] < 1:
        raise RuntimeError("FRAME_QUEUE_MAX must be >= 1.")
    if config["FRAME_INTERVAL_SECONDS"] <= 0:
        raise RuntimeError("FRAME_INTERVAL_SECONDS must be > 0.")
    if config["DETECTION_SAVE_INTERVAL_SECONDS"] < 0:
        raise RuntimeError("DETECTION_SAVE_INTERVAL_SECONDS must be >= 0.")
    if config["DETECTION_INTERVAL_SECONDS"] < 0:
        raise RuntimeError("DETECTION_INTERVAL_SECONDS must be >= 0.")
    if min(config["TRACK_BUFFER_SECONDS"], config["TRACK_RESET_SECONDS"],
           config["TRACK_MAX_DISTANCE"], config["TRACK_MAX_DISTANCE_NEW"]) <= 0:
        raise RuntimeError("TRACK_BUFFER_SECONDS, TRACK_RESET_SECONDS and TRACK_MAX_DISTANCE* must be > 0.")
    if config["LINE_HYSTERESIS_SECONDS"] < 0:
        raise RuntimeError("LINE_HYSTERESIS_SECONDS must be >= 0.")
    if config["SERIBU_CAPTURE_MODE"] not in ("browser", "hls"):
        raise RuntimeError("SERIBU_CAPTURE_MODE must be 'browser' or 'hls'.")
    if config["SERIBU_CAPTURE_MODE"] == "hls" and not config["SERIBU_API_KEY"]:
        raise RuntimeError("SERIBU_CAPTURE_MODE=hls needs SERIBU_API_KEY (the camera-list API key).")
    if "*" in config["FRONTEND_ORIGINS"]:
        raise RuntimeError("FRONTEND_ORIGINS must list explicit origins, not '*'.")
    if config["ANOMALY_DENSITY_RATIO"] <= 1 or config["ANOMALY_DENSITY_MIN_FRAMES"] < 1:
        raise RuntimeError("ANOMALY_DENSITY_RATIO must be > 1 and ANOMALY_DENSITY_MIN_FRAMES >= 1.")
    if config["ANOMALY_STOPPED_SECONDS"] <= 0 or config["ANOMALY_PEOPLE_SECONDS"] <= 0:
        raise RuntimeError("ANOMALY_STOPPED_SECONDS and ANOMALY_PEOPLE_SECONDS must be > 0.")
    if config["ANOMALY_PEOPLE_MIN"] < 1:
        raise RuntimeError("ANOMALY_PEOPLE_MIN must be >= 1.")
    if config["ANOMALY_DENSITY_WINDOW_MINUTES"] <= 0 or config["ANOMALY_OFFLINE_MINUTES"] <= 0:
        raise RuntimeError("ANOMALY_DENSITY_WINDOW_MINUTES and ANOMALY_OFFLINE_MINUTES must be > 0.")
    if bool(config["TELEGRAM_BOT_TOKEN"]) != bool(config["TELEGRAM_CHAT_ID"]):
        raise RuntimeError("Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID together, or leave both empty.")
    required = {"car", "motorcycle", "bus", "truck"}
    if set(config["YOLO_CLASS_NAMES"]) != required:
        raise RuntimeError(f"YOLO_CLASS_NAMES must define exactly {sorted(required)}.")

from __future__ import annotations

from datetime import datetime

from sqlalchemy import (BigInteger, CheckConstraint, DateTime, Float, ForeignKey, Index, Integer, String,
                        UniqueConstraint)
from sqlalchemy.orm import Mapped, mapped_column

from ..extensions import db

_DIRECTION = "direction IN ('in', 'out')"
_CATEGORY = "category IN ('car', 'motorcycle', 'bus', 'truck')"


class VehicleCrossing(db.Model):
    """One vehicle that crossed one counting line (pipeline/line_counter.py).

    ``track_id`` restarts with the worker, so it identifies a vehicle only
    together with the time. The unique constraint makes a retried insert a no-op.
    """

    __tablename__ = "vehicle_crossings"
    __table_args__ = (
        UniqueConstraint("camera_id", "line_id", "track_id", "crossed_at", name="uq_vehicle_crossings_event"),
        CheckConstraint(_DIRECTION, name="direction_valid"),
        CheckConstraint(_CATEGORY, name="category_valid"),
        Index("ix_vehicle_crossings_camera_time", "camera_id", "crossed_at"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    camera_id: Mapped[int] = mapped_column(ForeignKey("cameras.id", ondelete="RESTRICT"), nullable=False)
    line_id: Mapped[str] = mapped_column(String(64), nullable=False)
    track_id: Mapped[int] = mapped_column(Integer, nullable=False)
    direction: Mapped[str] = mapped_column(String(3), nullable=False)
    category: Mapped[str] = mapped_column(String(16), nullable=False)
    confidence: Mapped[float] = mapped_column(Float, nullable=False)
    crossed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class TrafficCount(db.Model):
    """Traffic volume: vehicles per camera, line, direction and category in 15 minutes.

    Updated in the same transaction as ``vehicle_crossings``, so both always agree.
    """

    __tablename__ = "traffic_counts"
    __table_args__ = (CheckConstraint(_DIRECTION, name="direction_valid"),
                      CheckConstraint(_CATEGORY, name="category_valid"),
                      CheckConstraint("vehicle_count > 0", name="count_positive"))

    camera_id: Mapped[int] = mapped_column(ForeignKey("cameras.id", ondelete="RESTRICT"), primary_key=True)
    bucket_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), primary_key=True)
    line_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    direction: Mapped[str] = mapped_column(String(3), primary_key=True)
    category: Mapped[str] = mapped_column(String(16), primary_key=True)
    vehicle_count: Mapped[int] = mapped_column(Integer, nullable=False)

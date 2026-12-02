from __future__ import annotations

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Integer, String, Text, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from ..extensions import db

ANOMALY_HIGH_DENSITY = "high_density"
ANOMALY_CAMERA_OFFLINE = "camera_offline"
ANOMALY_STOPPED_VEHICLE = "stopped_vehicle"
ANOMALY_PEOPLE_ON_ROAD = "people_on_road"
ANOMALY_TYPES = (ANOMALY_HIGH_DENSITY, ANOMALY_CAMERA_OFFLINE, ANOMALY_STOPPED_VEHICLE, ANOMALY_PEOPLE_ON_ROAD)


class Anomaly(db.Model):
    """An indication for the operator, not a confirmed incident.

    high_density   - the vehicles per frame stayed far above what this camera
                     usually shows (possible jam, accident, event, road closure)
    camera_offline - no frame of this active camera was processed for a while
    stopped_vehicle - a vehicle stayed in place inside the camera's road zone
                     while other traffic kept moving (possible breakdown, crash,
                     or illegal parking)
    people_on_road - several people stayed on the lanes of the road zone (possible
                     crash, crowd or road block)

    ``ended_at IS NULL`` means still active. The partial unique index allows
    at most one active anomaly per camera and type.
    """

    __tablename__ = "anomalies"
    __table_args__ = (
        CheckConstraint("type IN ('high_density', 'camera_offline', 'stopped_vehicle', 'people_on_road')", name="type_valid"),
        CheckConstraint("ended_at IS NULL OR ended_at >= started_at", name="ended_after_start"),
        CheckConstraint("review_verdict IS NULL OR review_verdict IN ('true', 'false')", name="review_valid"),
        Index("uq_anomalies_active", "camera_id", "type", unique=True,
              postgresql_where=text("ended_at IS NULL"), sqlite_where=text("ended_at IS NULL")),
        Index("ix_anomalies_started_at", "started_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    camera_id: Mapped[int] = mapped_column(
        ForeignKey("cameras.id", ondelete="RESTRICT"), nullable=False
    )
    type: Mapped[str] = mapped_column(String(32), nullable=False)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    message: Mapped[str] = mapped_column(Text, nullable=False)
    details: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    # Operator review: was the indication right? Ground truth to measure precision
    # per camera and type, and later to judge an automatic (AI) reviewer.
    review_verdict: Mapped[str | None] = mapped_column(String(8))
    review_note: Mapped[str | None] = mapped_column(Text)
    reviewed_by: Mapped[str | None] = mapped_column(String(64))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    @property
    def is_active(self) -> bool:
        return self.ended_at is None

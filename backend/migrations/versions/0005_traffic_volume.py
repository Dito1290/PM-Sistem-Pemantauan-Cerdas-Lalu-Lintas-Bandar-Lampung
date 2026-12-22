"""Traffic volume: vehicle_crossings and traffic_counts.

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-22 21:00:00

"""
from alembic import op
import sqlalchemy as sa


revision = '0005'
down_revision = '0004'
branch_labels = None
depends_on = None

_DIRECTION = "direction IN ('in', 'out')"
_CATEGORY = "category IN ('car', 'motorcycle', 'bus', 'truck')"


def upgrade():
    op.create_table('vehicle_crossings',
    sa.Column('id', sa.BigInteger(), nullable=False),
    sa.Column('camera_id', sa.Integer(), nullable=False),
    sa.Column('line_id', sa.String(length=64), nullable=False),
    sa.Column('track_id', sa.Integer(), nullable=False),
    sa.Column('direction', sa.String(length=3), nullable=False),
    sa.Column('category', sa.String(length=16), nullable=False),
    sa.Column('confidence', sa.Float(), nullable=False),
    sa.Column('crossed_at', sa.DateTime(timezone=True), nullable=False),
    sa.CheckConstraint(_DIRECTION, name=op.f('ck_vehicle_crossings_direction_valid')),
    sa.CheckConstraint(_CATEGORY, name=op.f('ck_vehicle_crossings_category_valid')),
    sa.ForeignKeyConstraint(['camera_id'], ['cameras.id'], name=op.f('fk_vehicle_crossings_camera_id_cameras'), ondelete='RESTRICT'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_vehicle_crossings')),
    sa.UniqueConstraint('camera_id', 'line_id', 'track_id', 'crossed_at', name='uq_vehicle_crossings_event')
    )
    op.create_index('ix_vehicle_crossings_camera_time', 'vehicle_crossings', ['camera_id', 'crossed_at'])

    op.create_table('traffic_counts',
    sa.Column('camera_id', sa.Integer(), nullable=False),
    sa.Column('bucket_start', sa.DateTime(timezone=True), nullable=False),
    sa.Column('line_id', sa.String(length=64), nullable=False),
    sa.Column('direction', sa.String(length=3), nullable=False),
    sa.Column('category', sa.String(length=16), nullable=False),
    sa.Column('vehicle_count', sa.Integer(), nullable=False),
    sa.CheckConstraint(_DIRECTION, name=op.f('ck_traffic_counts_direction_valid')),
    sa.CheckConstraint(_CATEGORY, name=op.f('ck_traffic_counts_category_valid')),
    sa.CheckConstraint('vehicle_count > 0', name=op.f('ck_traffic_counts_count_positive')),
    sa.ForeignKeyConstraint(['camera_id'], ['cameras.id'], name=op.f('fk_traffic_counts_camera_id_cameras'), ondelete='RESTRICT'),
    sa.PrimaryKeyConstraint('camera_id', 'bucket_start', 'line_id', 'direction', 'category', name=op.f('pk_traffic_counts'))
    )


def downgrade():
    op.drop_table('traffic_counts')
    op.drop_index('ix_vehicle_crossings_camera_time', table_name='vehicle_crossings')
    op.drop_table('vehicle_crossings')

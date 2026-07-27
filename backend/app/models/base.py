"""
SQLAlchemy declarative base for all models.

All models inherit from this Base, which provides the metadata registry
for create_all() table creation. Using a shared Base ensures all tables
are registered in a single metadata instance.
"""
from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    """Shared declarative base for all Signal clone ORM models."""
    pass

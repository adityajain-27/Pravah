from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker

from app.config import settings
from app.models.db_models import Base

engine = create_engine(
    settings.DATABASE_URL,
    connect_args={"check_same_thread": False} if settings.DATABASE_URL.startswith("sqlite") else {},
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def _sqlite_additive_migrate() -> None:
    """Apply safe additive column migrations for local SQLite development DBs.

    The project previously evolved through several schema upgrades while users may
    already have an old `field_intelligence.db`. `create_all()` does not alter an
    existing table, so without this guard new code can fail at runtime with
    'no column named ...'. We only add missing columns; no data is dropped.
    """
    if engine.dialect.name != "sqlite":
        return

    inspector = inspect(engine)
    with engine.begin() as conn:
        for table in Base.metadata.sorted_tables:
            if table.name not in inspector.get_table_names():
                continue
            existing = {col["name"] for col in inspect(conn).get_columns(table.name)}
            for column in table.columns:
                if column.name in existing:
                    continue
                type_sql = column.type.compile(dialect=engine.dialect)
                # Existing SQLite rows must remain valid, so additive migrations
                # use nullable columns even when ORM code later supplies values.
                conn.execute(text(
                    f'ALTER TABLE "{table.name}" ADD COLUMN "{column.name}" {type_sql}'
                ))


def init_db():
    Base.metadata.create_all(bind=engine)
    _sqlite_additive_migrate()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

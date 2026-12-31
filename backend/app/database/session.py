from typing import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import NullPool

from app.core.config import settings
from app.core.realtime import realtime


@event.listens_for(Session, "after_commit")
def _flush_realtime_queue_after_commit(session: Session) -> None:
    pending = session.info.pop("_realtime_queue", None)
    if not pending:
        return
    for event_name, kwargs in pending:
        realtime.emit(event_name, **kwargs)


@event.listens_for(Session, "after_rollback")
def _discard_realtime_queue_after_rollback(session: Session) -> None:
    session.info.pop("_realtime_queue", None)


def create_db_engine(database_url: str | None = None) -> Engine:
    url = database_url or settings.DATABASE_URL
    is_sqlite = url.startswith("sqlite")
    kwargs = {"pool_pre_ping": True, "future": True}
    if is_sqlite:
        kwargs["connect_args"] = {"check_same_thread": False, "timeout": 30}
    elif "pooler.supabase.com" in url and ":6543" in url:
        # Supabase Transaction Pooler (PgBouncer): use NullPool & disable prepared statements
        kwargs["poolclass"] = NullPool
        kwargs["connect_args"] = {"prepare_threshold": None}
    else:
        kwargs["pool_size"] = 10
        kwargs["max_overflow"] = 20

    db_engine = create_engine(url, **kwargs)

    if is_sqlite:
        @event.listens_for(db_engine, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute("PRAGMA busy_timeout=5000")
            cursor.close()

    return db_engine


engine = create_db_engine()
SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False, class_=Session, future=True)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import BigInteger, MetaData, StaticPool, create_engine
from sqlalchemy.dialects.postgresql import INET, JSONB
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import Session, sessionmaker

from app.core.db import get_db
from app.core.rate_limit import login_rate_limiter
from app.main import app
from app.models import Base


# Test-only SQLite dialect adapters so HTTP integration tests run cleanly
# even when a local PostgreSQL 16 container is not running.
@compiles(INET, "sqlite")
def _compile_inet_sqlite(_element: INET, _compiler: object, **_kw: object) -> str:
    return "VARCHAR(45)"


@compiles(JSONB, "sqlite")
def _compile_jsonb_sqlite(_element: JSONB, _compiler: object, **_kw: object) -> str:
    return "JSON"


@compiles(BigInteger, "sqlite")
def _compile_bigint_sqlite(_element: BigInteger, _compiler: object, **_kw: object) -> str:
    return "INTEGER"


@pytest.fixture
def db_session() -> Generator[Session, None, None]:
    """Provide an isolated SQLAlchemy session for FastAPI route integration tests."""
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        execution_options={"schema_translate_map": {"sms": None}},
    )
    # Create only the tables needed without PostgreSQL-only Computed GREATEST DDL
    # by letting SQLite compile standard columns cleanly.
    with engine.begin() as conn:
        test_metadata = MetaData(schema="sms")
        for table in Base.metadata.sorted_tables:
            table_copy = table.to_metadata(test_metadata)
            for col in table_copy.columns:
                if col.server_default is not None and "gen_random_uuid" in str(
                    getattr(col.server_default, "arg", "")
                ):
                    col.server_default = None
                if col.computed is not None and "GREATEST" in str(col.computed.sqltext):
                    col.computed.sqltext = col.computed.sqltext.__class__(
                        "MAX((base_tuition_centavos - discount_centavos) - total_paid_centavos, 0)"
                    )
        test_metadata.create_all(bind=conn)

    testing_session = sessionmaker(bind=engine, autoflush=False, autocommit=False, class_=Session)
    session = testing_session()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


@pytest.fixture
def client(db_session: Session) -> Generator[TestClient, None, None]:
    login_rate_limiter.reset()

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()
        login_rate_limiter.reset()

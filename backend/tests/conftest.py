from pathlib import Path
import tempfile
from typing import Generator

from fastapi.testclient import TestClient
import pytest
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings
from app.core.security import hash_password
from app.database.base import Base
from app.database.session import create_db_engine, get_db
from app.main import app as fastapi_app
import app.models  # noqa: F401
from app.models.user import User


@pytest.fixture()
def tmp_upload_dir() -> Generator[Path, None, None]:
    with tempfile.TemporaryDirectory() as td:
        original = settings.UPLOAD_DIR
        settings.UPLOAD_DIR = td
        try:
            yield Path(td)
        finally:
            settings.UPLOAD_DIR = original


@pytest.fixture()
def db_session() -> Generator[Session, None, None]:
    with tempfile.NamedTemporaryFile(suffix=".db", delete=False) as tf:
        db_path = tf.name

    test_engine = create_db_engine(f"sqlite:///{db_path}")
    Base.metadata.create_all(bind=test_engine)
    TestingSession = sessionmaker(bind=test_engine, autocommit=False, autoflush=False, class_=Session)
    session = TestingSession()
    try:
        yield session
    finally:
        session.close()
        test_engine.dispose()
        Path(db_path).unlink(missing_ok=True)


@pytest.fixture()
def client(db_session: Session, tmp_upload_dir: Path) -> Generator[TestClient, None, None]:
    def _override_get_db():
        try:
            yield db_session
        finally:
            pass

    fastapi_app.dependency_overrides[get_db] = _override_get_db
    try:
        with TestClient(fastapi_app) as tc:
            yield tc
    finally:
        fastapi_app.dependency_overrides.clear()


@pytest.fixture()
def admin_user(db_session: Session) -> User:
    user = User(
        email="admin@test.foodbridge.ai",
        password_hash=hash_password("AdminPass123!"),
        role="admin",
        full_name="Test Admin",
        phone="+91 9000000001",
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)
    return user


def register_actor(
    client: TestClient,
    *,
    role: str,
    email: str,
    password: str = "StrongPass123!",
    full_name: str = "Test User",
    org_name: str = "Test Org",
    city: str = "Sonipat",
    address: str = "Sector 14, Sonipat",
    lat: float = 28.9931,
    lng: float = 77.0151,
    vehicle_number: str = "HR-10-AA-1111",
) -> dict:
    payload = {
        "role": role,
        "full_name": full_name,
        "email": email,
        "phone": "+91 9876543210",
        "password": password,
        "organization_name": org_name,
        "address": address,
        "city": city,
        "latitude": lat,
        "longitude": lng,
        "service_radius_km": 25,
        "beneficiary_capacity": 150,
    }
    if role == "donor":
        payload["organization_type"] = "Hotel"
    elif role == "ngo":
        payload["focus_area"] = "Community Kitchen"
    elif role == "delivery":
        payload["vehicle_type"] = "Car / Van"
        payload["vehicle_number"] = vehicle_number

    resp = client.post("/api/auth/register", json=payload)
    assert resp.status_code == 201, resp.text
    data = resp.json()
    return {
        "token": data["access_token"],
        "user": data["user"],
        "headers": {"Authorization": f"Bearer {data['access_token']}"},
    }


def login_actor(client: TestClient, email: str, password: str) -> dict:
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    data = resp.json()
    return {
        "token": data["access_token"],
        "user": data["user"],
        "headers": {"Authorization": f"Bearer {data['access_token']}"},
    }

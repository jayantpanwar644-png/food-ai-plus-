from functools import lru_cache
import os
from pathlib import Path
from typing import List

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    ENVIRONMENT: str = "development"
    APP_NAME: str = "FoodBridge AI API"
    APP_VERSION: str = "1.0.0"
    API_PREFIX: str = "/api"

    DATABASE_URL: str = "postgresql+psycopg://postgres:postgres@127.0.0.1:5432/foodbridge_ai"

    JWT_SECRET_KEY: str = "dev-only-insecure-secret-key-replace-in-production-32chars"
    JWT_ALGORITHM: str = "HS256"
    JWT_ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440

    EXPOSE_RESET_TOKEN_IN_RESPONSE: bool = True

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174,http://localhost:5175,http://127.0.0.1:5175"

    UPLOAD_DIR: str = "uploads"
    MAX_UPLOAD_SIZE_MB: int = 5
    MAX_FILES_PER_DONATION: int = 5

    DEFAULT_AVG_SPEED_KMH: float = 25.0
    DEFAULT_PICKUP_OVERHEAD_MINUTES: float = 25.0
    MIN_SAFE_HOURS_FOR_MATCH: float = 0.5

    ADMIN_EMAIL: str = "admin@foodbridge.ai"
    ADMIN_PASSWORD: str = "ChangeMeAdmin123!"
    ADMIN_FULL_NAME: str = "Platform Administrator"
    ADMIN_PHONE: str = "+91 9000000000"

    # Optional Supabase Integration (backend-only; NEVER expose service_role key to frontend)
    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_JWT_SECRET: str = ""

    @property
    def is_supabase_configured(self) -> bool:
        return bool(self.SUPABASE_URL.strip() and self.SUPABASE_ANON_KEY.strip())

    @field_validator("DATABASE_URL")
    @classmethod
    def normalize_db_url(cls, value: str) -> str:
        # Clean stray whitespace/quotes pasted into hosting dashboards
        cleaned = (value or "").strip().strip('"').strip("'")
        # Handle Heroku/Render/Supabase postgres:// and postgresql:// URLs cleanly using psycopg v3
        if cleaned.startswith("postgres://"):
            cleaned = cleaned.replace("postgres://", "postgresql+psycopg://", 1)
        elif cleaned.startswith("postgresql://"):
            cleaned = cleaned.replace("postgresql://", "postgresql+psycopg://", 1)

        if os.getenv("RENDER") == "true" and (
            not cleaned or "127.0.0.1:5432" in cleaned or "localhost:5432" in cleaned
        ):
            raise ValueError(
                "DATABASE_URL is not configured on Render (it is empty or still set to 127.0.0.1:5432). "
                "Open Render Dashboard -> your service -> Environment -> set DATABASE_URL to your "
                "Render PostgreSQL Internal URL or Supabase Transaction Pooler URL (port 6543, ?sslmode=require)."
            )
        return cleaned

    @property
    def cors_origins_list(self) -> List[str]:
        origins: List[str] = []
        for item in self.CORS_ORIGINS.split(","):
            cleaned = item.strip().strip('"').strip("'").rstrip("/")
            if cleaned and cleaned not in origins:
                origins.append(cleaned)
        return origins

    @property
    def upload_path(self) -> Path:
        path = Path(self.UPLOAD_DIR)
        if not path.is_absolute():
            path = BACKEND_ROOT / path
        return path.resolve()

    @property
    def max_upload_size_bytes(self) -> int:
        return self.MAX_UPLOAD_SIZE_MB * 1024 * 1024

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.lower() == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()

import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app.api import (
    admin,
    auth,
    dashboard,
    donations,
    geo,
    issues,
    matches,
    notifications,
    requests,
    requirements,
    tracking,
    users,
    ws,
)
from app.core.config import settings
from app.core.realtime import realtime
from app.database.session import engine


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings.upload_path.mkdir(parents=True, exist_ok=True)
    realtime.set_loop(asyncio.get_running_loop())
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description=(
        "Production-ready REST API for FoodBridge AI — a food redistribution platform connecting "
        "Donors, NGOs, Delivery Partners, and Administrators with transparent 5-factor AI matching, "
        "safety screening, atomic anti-double-booking locks, and full audit trails."
    ),
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

settings.upload_path.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(settings.upload_path)), name="uploads")

api_prefix = settings.API_PREFIX.rstrip("/")
app.include_router(auth.router, prefix=api_prefix)
app.include_router(users.router, prefix=api_prefix)
app.include_router(donations.router, prefix=api_prefix)
app.include_router(requirements.router, prefix=api_prefix)
app.include_router(matches.router, prefix=api_prefix)
app.include_router(requests.router, prefix=api_prefix)
app.include_router(tracking.router, prefix=api_prefix)
app.include_router(tracking.deliveries_router, prefix=api_prefix)
app.include_router(dashboard.router, prefix=api_prefix)
app.include_router(notifications.router, prefix=api_prefix)
app.include_router(issues.router, prefix=api_prefix)
app.include_router(admin.router, prefix=api_prefix)
app.include_router(geo.router, prefix=api_prefix)
app.include_router(ws.router, prefix=api_prefix)


@app.get("/", tags=["Health"])
def root():
    return {
        "service": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "docs": "/docs",
        "health": "/health",
    }


@app.get("/health", tags=["Health"])
def health_check():
    with engine.connect() as conn:
        conn.execute(text("SELECT 1"))
    return {
        "status": "ok",
        "database": "connected",
        "dialect": engine.dialect.name,
        "environment": settings.ENVIRONMENT,
        "supabase_configured": settings.is_supabase_configured,
    }

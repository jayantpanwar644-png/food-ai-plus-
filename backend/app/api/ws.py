from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from app.core.deps import _resolve_user_from_token
from app.core.realtime import realtime
from app.database.session import get_db


router = APIRouter(tags=["Real-Time WebSocket"])


@router.websocket("/ws/public")
async def public_ws(websocket: WebSocket):
    """Public anonymized live-impact stream (zero PII)."""
    await realtime.connect_public(websocket)
    try:
        await websocket.send_json({"event": "connected", "data": {"scope": "public"}})
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"event": "pong", "data": {}})
    except WebSocketDisconnect:
        await realtime.disconnect_public(websocket)
    except Exception:
        await realtime.disconnect_public(websocket)


@router.websocket("/ws")
async def authenticated_ws(websocket: WebSocket, token: str = Query(...)):
    """Authenticated real-time event stream verified with JWT.

    DB session is opened strictly for token verification and released immediately
    so idle WebSocket connections never hold database pool connections open.
    """
    db_provider = websocket.app.dependency_overrides.get(get_db, get_db)
    db_gen = db_provider()
    db = next(db_gen)
    try:
        user = _resolve_user_from_token(token, db)
        user_id = user.id
        role = user.role
    except Exception:
        await websocket.close(code=1008)
        return
    finally:
        try:
            next(db_gen)
        except StopIteration:
            pass

    await realtime.connect_user(websocket, user_id, role)
    try:
        await websocket.send_json({"event": "connected", "data": {"user_id": user_id, "role": role}})
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"event": "pong", "data": {}})
    except WebSocketDisconnect:
        await realtime.disconnect_user(websocket, user_id, role)
    except Exception:
        await realtime.disconnect_user(websocket, user_id, role)

import asyncio
import json
import logging
from typing import Any, Dict, Iterable, Optional, Set

from fastapi import WebSocket


logger = logging.getLogger(__name__)


class RealtimeConnectionManager:
    """Thread-safe WebSocket manager for live authenticated & public event streaming."""

    def __init__(self) -> None:
        self._loop: Optional[asyncio.AbstractEventLoop] = None
        # user_id -> set of active sockets
        self._user_sockets: Dict[int, Set[WebSocket]] = {}
        # role -> set of active sockets
        self._role_sockets: Dict[str, Set[WebSocket]] = {}
        # public sockets (landing page live counters, zero PII)
        self._public_sockets: Set[WebSocket] = set()
        self._lock = asyncio.Lock()

    def set_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    async def connect_user(self, websocket: WebSocket, user_id: int, role: str) -> None:
        await websocket.accept()
        async with self._lock:
            self._user_sockets.setdefault(user_id, set()).add(websocket)
            self._role_sockets.setdefault(role, set()).add(websocket)

    async def disconnect_user(self, websocket: WebSocket, user_id: int, role: str) -> None:
        async with self._lock:
            user_set = self._user_sockets.get(user_id)
            if user_set:
                user_set.discard(websocket)
                if not user_set:
                    self._user_sockets.pop(user_id, None)
            role_set = self._role_sockets.get(role)
            if role_set:
                role_set.discard(websocket)
                if not role_set:
                    self._role_sockets.pop(role, None)

    async def connect_public(self, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._public_sockets.add(websocket)

    async def disconnect_public(self, websocket: WebSocket) -> None:
        async with self._lock:
            self._public_sockets.discard(websocket)

    async def _send_safe(self, ws: WebSocket, text: str) -> bool:
        try:
            await ws.send_text(text)
            return True
        except Exception:
            return False

    async def dispatch(
        self,
        event: str,
        *,
        target_user_ids: Optional[Iterable[int]] = None,
        target_roles: Optional[Iterable[str]] = None,
        include_public: bool = False,
        broadcast_all_users: bool = False,
        data: Optional[Dict[str, Any]] = None,
    ) -> None:
        payload = json.dumps({"event": event, "data": data or {}})
        targets: Set[WebSocket] = set()
        public_targets: Set[WebSocket] = set()

        async with self._lock:
            if broadcast_all_users:
                for socks in self._user_sockets.values():
                    targets.update(socks)
            else:
                if target_user_ids:
                    for uid in target_user_ids:
                        targets.update(self._user_sockets.get(uid, set()))
                if target_roles:
                    for role in target_roles:
                        targets.update(self._role_sockets.get(role, set()))
            if include_public:
                public_targets.update(self._public_sockets)

        dead_auth: list[WebSocket] = []
        for ws in targets:
            ok = await self._send_safe(ws, payload)
            if not ok:
                dead_auth.append(ws)

        dead_pub: list[WebSocket] = []
        for ws in public_targets:
            ok = await self._send_safe(ws, payload)
            if not ok:
                dead_pub.append(ws)

        if dead_auth or dead_pub:
            async with self._lock:
                for ws in dead_auth:
                    for uid in list(self._user_sockets.keys()):
                        self._user_sockets[uid].discard(ws)
                        if not self._user_sockets[uid]:
                            self._user_sockets.pop(uid, None)
                    for role in list(self._role_sockets.keys()):
                        self._role_sockets[role].discard(ws)
                        if not self._role_sockets[role]:
                            self._role_sockets.pop(role, None)
                for ws in dead_pub:
                    self._public_sockets.discard(ws)

    def emit(
        self,
        event: str,
        *,
        target_user_ids: Optional[Iterable[int]] = None,
        target_roles: Optional[Iterable[str]] = None,
        include_public: bool = False,
        broadcast_all_users: bool = False,
        data: Optional[Dict[str, Any]] = None,
    ) -> None:
        """Non-blocking emit callable from sync FastAPI threadpool routes."""
        loop = self._loop
        if loop is None or loop.is_closed():
            return
        try:
            coro = self.dispatch(
                event,
                target_user_ids=target_user_ids,
                target_roles=target_roles,
                include_public=include_public,
                broadcast_all_users=broadcast_all_users,
                data=data,
            )
            asyncio.run_coroutine_threadsafe(coro, loop)
        except Exception as exc:
            logger.debug("Realtime emit skipped: %s", exc)


    def emit_after_commit(
        self,
        db: Any,
        event: str,
        *,
        target_user_ids: Optional[Iterable[int]] = None,
        target_roles: Optional[Iterable[str]] = None,
        include_public: bool = False,
        broadcast_all_users: bool = False,
        data: Optional[Dict[str, Any]] = None,
    ) -> None:
        """Queue an event to be broadcast ONLY after the DB transaction commits."""
        queue = db.info.setdefault("_realtime_queue", [])
        queue.append(
            (
                event,
                {
                    "target_user_ids": list(target_user_ids) if target_user_ids is not None else None,
                    "target_roles": list(target_roles) if target_roles is not None else None,
                    "include_public": include_public,
                    "broadcast_all_users": broadcast_all_users,
                    "data": data,
                },
            )
        )


realtime = RealtimeConnectionManager()

"""
Server-Sent Events (SSE) Stream Manager for Digital Twin (Priority 5).

Provides real-time broadcasting of:
- Digital Twin network health & state changes
- Live vehicle GPS positions & rerouting alerts
- Dynamic supply inventory depletion & countdown updates
- New incident cascading impact evaluations
"""

import json
import asyncio
import threading
from typing import AsyncGenerator, Dict, Any, List
from datetime import datetime, timezone


class EventBroadcaster:
    """
    Broadcaster for SSE event streaming. Thread-safe subscriber management.
    """
    def __init__(self):
        self._subscribers: List[asyncio.Queue] = []
        self._lock = threading.Lock()

    def subscribe(self) -> asyncio.Queue:
        q = asyncio.Queue()
        with self._lock:
            self._subscribers.append(q)
        return q

    def unsubscribe(self, q: asyncio.Queue):
        with self._lock:
            if q in self._subscribers:
                self._subscribers.remove(q)

    def broadcast(self, event_type: str, data: Dict[str, Any]):
        payload = {
            "event": event_type,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "data": data
        }
        json_str = json.dumps(payload, default=str)
        with self._lock:
            for q in list(self._subscribers):
                try:
                    q.put_nowait(json_str)
                except Exception:
                    pass

    async def event_generator(self, queue: asyncio.Queue) -> AsyncGenerator[str, None]:
        try:
            # Yield initial connection message
            init_msg = json.dumps({
                "event": "CONNECTED",
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "message": "Connected to NER Digital Twin SSE Stream"
            })
            yield f"data: {init_msg}\n\n"

            while True:
                data = await queue.get()
                yield f"data: {data}\n\n"
        except asyncio.CancelledError:
            self.unsubscribe(queue)


# Singleton instance
broadcaster = EventBroadcaster()

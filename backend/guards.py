"""Small single-process limits for the local demo."""

from collections import deque
from time import monotonic

from fastapi.responses import JSONResponse

from studio import StudioError


class Window:
    def __init__(self, limit: int):
        self.limit = limit
        self.calls = deque()

    def check(self, consume=True):
        now = monotonic()
        while self.calls and self.calls[0] <= now - 60:
            self.calls.popleft()
        if len(self.calls) >= self.limit:
            raise StudioError(429, "Too many attempts. Try again in a minute.")
        if consume:
            self.calls.append(now)


class BodyLimit:
    """Bound actual bytes, including requests without a Content-Length."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] not in {"POST", "PUT", "PATCH"}:
            return await self.app(scope, receive, send)
        limit = 420000 if scope["path"].startswith("/api/v1/admin/catalog") else 16384
        body = bytearray()
        while True:
            msg = await receive()
            if msg["type"] == "http.disconnect":
                return
            if len(body) + len(msg["body"]) > limit:
                return await JSONResponse(
                    {"detail": "Request too large."}, status_code=413
                )(scope, receive, send)
            body.extend(msg["body"])
            if not msg.get("more_body"):
                break

        sent = False

        async def replay():
            nonlocal sent
            if sent:
                return await receive()
            sent = True
            return {"type": "http.request", "body": bytes(body), "more_body": False}

        await self.app(scope, replay, send)

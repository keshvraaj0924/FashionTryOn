"""Local single-event-loop session coordinator and retailer catalog."""

import asyncio
import os
import secrets
import sqlite3
from collections import Counter
from dataclasses import dataclass, field
from enum import StrEnum
from time import monotonic

from pydantic import BaseModel, ConfigDict, Field


class Garment(BaseModel):
    id: str
    name: str
    category: str
    image: str
    enabled: bool


class Selection(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    garment_id: str = Field(min_length=1, max_length=64)
    revision: int = Field(gt=0, le=2**53 - 1)


class SessionGrant(BaseModel):
    token: str
    expires_in: int


class Visibility(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    enabled: bool


class Stats(BaseModel):
    active: int
    completed: int


class StudioError(Exception):
    def __init__(self, status: int, detail: str):
        self.status = status
        self.detail = detail


class Phase(StrEnum):
    READY = "ready"
    RENDERING = "rendering"
    ENDED = "ended"
    EXPIRED = "expired"


@dataclass
class Session:
    tenant: str
    deadline: float
    phase: Phase = Phase.READY
    revision: int = 0
    interrupt: asyncio.Event = field(default_factory=asyncio.Event)


FIXTURES = [
    ("Violet Varsity", "Jackets"),
    ("Cloud Rib Tee", "Tops"),
    ("Washed Denim", "Jackets"),
    ("Cherry Knit", "Knitwear"),
    ("Midnight Moto", "Jackets"),
    ("Sage Hoodie", "Tops"),
    ("Breton Stripe", "Knitwear"),
    ("Lemon Tee", "Tops"),
]


@dataclass(frozen=True)
class Settings:
    database: str = "studio.sqlite3"
    ttl: int = 600
    capacity: int = 16
    delay_ms: int = 350
    timeout_ms: int = 3000
    fail: bool = False
    admin_token: str = ""
    second_admin_token: str = ""

    @classmethod
    def environment(cls):
        return cls(
            database=os.getenv("STUDIO_DB", "studio.sqlite3"),
            ttl=int(os.getenv("SESSION_TTL", "600")),
            capacity=int(os.getenv("SESSION_CAPACITY", "16")),
            delay_ms=int(os.getenv("SIM_DELAY_MS", "350")),
            timeout_ms=int(os.getenv("SIM_TIMEOUT_MS", "3000")),
            fail=os.getenv("SIM_FAIL") == "1",
            admin_token=os.getenv("ADMIN_TOKEN", ""),
            second_admin_token=os.getenv("SECOND_ADMIN_TOKEN", ""),
        )


class Studio:
    def __init__(self, cfg: Settings):
        if cfg.ttl < 1 or cfg.capacity < 0 or cfg.delay_ms < 0 or cfg.timeout_ms < 1:
            raise ValueError("Invalid session or simulator settings")
        self.cfg = cfg
        self.admins = {"default": cfg.admin_token}
        if cfg.second_admin_token:
            if cfg.second_admin_token == cfg.admin_token:
                raise ValueError("Tenants require unique administrator credentials")
            self.admins["second"] = cfg.second_admin_token
        self.db = sqlite3.connect(cfg.database, timeout=0.1)
        self.db.execute("""CREATE TABLE IF NOT EXISTS visibility(
            tenant TEXT NOT NULL, garment TEXT NOT NULL, enabled INTEGER NOT NULL,
            PRIMARY KEY(tenant, garment))""")
        self.sessions: dict[str, Session] = {}
        self.completed: Counter[str] = Counter()

    def check_admin(self, tenant: str, token: str):
        expected = self.admins.get(tenant)
        if not expected or not secrets.compare_digest(
            expected.encode(), token.encode()
        ):
            raise StudioError(403, "Retailer access denied")

    def catalog(self, tenant: str, include_hidden: bool = False) -> list[Garment]:
        if tenant not in self.admins:
            raise StudioError(404, "Unknown storefront")
        flags = dict(
            self.db.execute(
                "SELECT garment,enabled FROM visibility WHERE tenant=?", (tenant,)
            )
        )
        return [
            Garment(
                id=f"{tenant}-{i}",
                name=name,
                category=category,
                image=f"/{i}.webp",
                enabled=bool(flags.get(f"{tenant}-{i}", 1)),
            )
            for i, (name, category) in enumerate(FIXTURES, 1)
            if include_hidden or flags.get(f"{tenant}-{i}", 1)
        ]

    def garment(self, tenant: str, gid: str, include_hidden: bool = False) -> Garment:
        for entry in self.catalog(tenant, include_hidden):
            if entry.id == gid:
                return entry
        raise StudioError(404, "Garment unavailable")

    def update(self, tenant: str, gid: str, enabled: bool) -> Garment:
        item = self.garment(tenant, gid, True)
        with self.db:
            self.db.execute(
                "INSERT OR REPLACE INTO visibility VALUES(?,?,?)",
                (tenant, gid, enabled),
            )
        item.enabled = enabled
        return item

    def sweep(self):
        now = monotonic()
        for token, session in list(self.sessions.items()):
            if session.deadline <= now:
                self.stop(token, Phase.EXPIRED)

    def stop(self, token: str, phase: Phase = Phase.ENDED):
        session = self.sessions.pop(token)
        session.phase = phase
        session.interrupt.set()

    def stats(self, tenant: str) -> Stats:
        self.sweep()
        return Stats(
            active=sum(s.tenant == tenant for s in self.sessions.values()),
            completed=self.completed[tenant],
        )

    def begin(self, tenant: str) -> SessionGrant:
        if tenant not in self.admins:
            raise StudioError(404, "Unknown storefront")
        if self.stats(tenant).active >= self.cfg.capacity:
            raise StudioError(503, "All fitting rooms are busy")
        token = secrets.token_urlsafe(32)
        self.sessions[token] = Session(tenant, monotonic() + self.cfg.ttl)
        return SessionGrant(token=token, expires_in=self.cfg.ttl)

    def authorize(self, tenant: str, token: str) -> Session:
        self.sweep()
        session = self.sessions.get(token)
        if not session or session.tenant != tenant:
            raise StudioError(401, "Session unavailable or expired")
        return session

    async def select(self, tenant: str, token: str, request: Selection) -> Selection:
        session = self.authorize(tenant, token)
        if request.revision <= session.revision:
            raise StudioError(409, "A newer or equal revision already exists")
        self.garment(tenant, request.garment_id)
        # No await between revision admission and interruption of prior work.
        session.interrupt.set()
        session.interrupt = asyncio.Event()
        session.revision = request.revision
        session.phase = Phase.RENDERING
        try:
            await self.simulate(session.interrupt)
            self.authorize(tenant, token)
            if session.revision != request.revision:
                raise StudioError(409, "Selection superseded")
            self.garment(tenant, request.garment_id)
            if self.cfg.delay_ms >= self.cfg.timeout_ms:
                raise StudioError(504, "Simulator timed out")
            if self.cfg.fail:
                raise StudioError(502, "Simulator failed")
            self.completed[tenant] += 1
            return request
        finally:
            if (
                session.revision == request.revision
                and session.phase == Phase.RENDERING
            ):
                session.phase = Phase.READY

    async def simulate(self, interrupt: asyncio.Event):
        delay = min(self.cfg.delay_ms, self.cfg.timeout_ms) / 1000
        try:
            await asyncio.wait_for(interrupt.wait(), timeout=delay)
        except TimeoutError:
            pass

    def close(self):
        for token in list(self.sessions):
            self.stop(token)
        self.db.close()

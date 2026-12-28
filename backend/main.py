"""Versioned HTTP transport for the FashionTryon laptop simulator."""

import asyncio
import sqlite3
from contextlib import asynccontextmanager, suppress
from typing import Annotated

import httpx
from fastapi import Depends, FastAPI, Header, Request, Security
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel

import commerce
from guards import BodyLimit, Window
from studio import (
    Garment,
    Product,
    Selection,
    SessionGrant,
    Settings,
    Stats,
    Studio,
    StudioError,
    Visibility,
)


class Error(BaseModel):
    detail: str


Tenant = Annotated[str, Header(alias="X-Store")]
Auth = Annotated[
    HTTPAuthorizationCredentials | None, Security(HTTPBearer(auto_error=False))
]


def bearer(auth: Auth) -> str:
    if auth is None:
        raise StudioError(401, "Bearer token required")
    return auth.credentials


Token = Annotated[str, Depends(bearer)]


async def sweep_sessions(studio: Studio):
    while True:
        await asyncio.sleep(1)
        studio.sweep()


@asynccontextmanager
async def lifespan(app: FastAPI):
    studio = Studio(app.state.settings)
    app.state.studio = studio
    app.state.providers = httpx.AsyncClient(
        timeout=5,
        trust_env=False,
        limits=httpx.Limits(max_connections=6, max_keepalive_connections=3),
    )
    worker = asyncio.create_task(sweep_sessions(studio))
    try:
        yield
    finally:
        worker.cancel()
        with suppress(asyncio.CancelledError):
            await worker
        await app.state.providers.aclose()
        studio.close()


def create_app(cfg: Settings) -> FastAPI:
    api = FastAPI(
        title="FashionTryon Simulator",
        version="1.0.0",
        lifespan=lifespan,
        docs_url=None,
        redoc_url=None,
        responses={
            code: {"model": Error}
            for code in (401, 403, 404, 409, 413, 422, 429, 500, 502, 503, 504)
        },
    )
    api.state.settings = cfg
    api.add_middleware(BodyLimit)
    failures = {name: Window(10) for name in ("default", "second")}
    drafts = Window(12)
    checkouts = Window(30)

    api.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
        allow_methods=["GET", "POST", "DELETE", "PATCH", "PUT"],
        allow_headers=["Authorization", "Content-Type", "X-Store"],
    )

    @api.middleware("http")
    async def no_cache(request: Request, call_next):
        try:
            response = await call_next(request)
        except sqlite3.Error:
            response = JSONResponse(
                {"detail": "Catalog temporarily unavailable."}, status_code=503
            )
        except Exception as exc:  # noqa: BLE001 - final HTTP boundary, suppress sensitive details
            import logging

            logging.getLogger("uvicorn.error").error(
                "Request failed (%s)", type(exc).__name__
            )
            response = JSONResponse(
                {"detail": "Something went wrong. Please retry."}, status_code=500
            )
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Cache-Control"] = "no-store"
        return response

    @api.exception_handler(StudioError)
    async def failure(request: Request, exc: StudioError):
        return JSONResponse({"detail": exc.detail}, status_code=exc.status)

    @api.exception_handler(RequestValidationError)
    async def invalid(request: Request, exc: RequestValidationError):
        return JSONResponse({"detail": "Invalid request"}, status_code=422)

    async def retailer(token: Token, tenant: Tenant = "default") -> str:
        try:
            attempts = failures.get(tenant)
            if attempts:
                attempts.check(consume=False)
            api.state.studio.check_admin(tenant, token)
        except StudioError:
            if attempts:
                attempts.check()
            raise
        return tenant

    @api.get("/api/v1/catalog")
    async def catalog(tenant: Tenant = "default") -> list[Garment]:
        return api.state.studio.catalog(tenant)

    @api.post("/api/v1/sessions")
    async def begin(tenant: Tenant = "default") -> SessionGrant:
        return api.state.studio.begin(tenant)

    @api.post("/api/v1/select")
    async def select(
        selection: Selection, token: Token, tenant: Tenant = "default"
    ) -> Selection:
        return await api.state.studio.select(tenant, token, selection)

    @api.delete("/api/v1/session", status_code=204)
    async def end(token: Token, tenant: Tenant = "default"):
        api.state.studio.authorize(tenant, token)
        api.state.studio.stop(token)

    @api.get("/api/v1/admin/catalog")
    async def inventory(tenant: str = Depends(retailer)) -> list[Garment]:
        return api.state.studio.catalog(tenant, True)

    @api.patch("/api/v1/admin/catalog/{id}")
    async def visibility(
        id: str, change: Visibility, tenant: str = Depends(retailer)
    ) -> Garment:
        return api.state.studio.update(tenant, id, change.enabled)

    @api.get("/api/v1/admin/stats")
    async def stats(tenant: str = Depends(retailer)) -> Stats:
        return api.state.studio.stats(tenant)

    @api.post("/api/v1/admin/catalog")
    async def add(item: Product, tenant: str = Depends(retailer)) -> Garment:
        return api.state.studio.save(tenant, item)

    @api.put("/api/v1/admin/catalog/{id}")
    async def edit(id: str, item: Product, tenant: str = Depends(retailer)) -> Garment:
        return api.state.studio.save(tenant, item, id)

    @api.delete("/api/v1/admin/catalog/{id}", status_code=204)
    async def remove(id: str, tenant: str = Depends(retailer)):
        api.state.studio.remove(tenant, id)

    @api.post("/api/v1/admin/draft")
    async def draft(
        info: commerce.CopyInput, tenant: str = Depends(retailer)
    ) -> dict[str, str]:
        drafts.check()
        return await commerce.draft(api.state.providers, info)

    @api.get("/api/v1/shop")
    async def shop() -> dict[str, bool]:
        return {"connected": commerce.connected()}

    @api.post("/api/v1/checkout")
    async def checkout(bag: commerce.Basket) -> dict[str, str]:
        checkouts.check()
        return await commerce.checkout(
            api.state.providers,
            [
                (api.state.studio.garment("default", line.id), line.quantity)
                for line in bag.lines
            ],
        )

    return api


app = create_app(Settings.environment())

if __name__ == "__main__":
    import json
    from pathlib import Path

    Path("openapi.json").write_text(
        json.dumps(app.openapi(), indent=2) + "\n", encoding="utf8", newline="\n"
    )

import asyncio
from contextlib import asynccontextmanager

import httpx
import pytest

from main import create_app
from studio import Phase, Settings

pytestmark = pytest.mark.anyio
PREFIX = "/api/v1"


@pytest.fixture
def anyio_backend():
    return "asyncio"


@asynccontextmanager
async def running(database=":memory:", **kwargs):
    app = create_app(
        Settings(
            database=database,
            admin_token="retailer-a",
            second_admin_token="retailer-b",
            **kwargs,
        )
    )
    async with (
        app.router.lifespan_context(app),
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test" + PREFIX
        ) as client,
    ):
        yield client, app.state.studio


def headers(token: str, tenant: str = "default"):
    return {"Authorization": "Bearer " + token, "X-Store": tenant}


async def select(client, token, revision=1, garment="default-1", tenant="default"):
    return await client.post(
        "/select",
        headers=headers(token, tenant),
        json={"garment_id": garment, "revision": revision},
    )


async def test_lifecycle_and_capacity():
    async with running(delay_ms=1, capacity=1) as (client, studio):
        result = await client.post("/sessions")
        grant = result.json()
        token = grant["token"]
        assert grant["expires_in"] == 600
        assert result.headers["Cache-Control"] == "no-store"
        assert (await client.post("/sessions")).status_code == 503
        assert (
            await client.post("/sessions", headers={"X-Store": "second"})
        ).status_code == 200
        assert (await select(client, token)).json() == {
            "garment_id": "default-1",
            "revision": 1,
        }
        assert (await select(client, token)).status_code == 409
        assert (await select(client, token, 2, "default-4")).status_code == 200
        assert (
            await client.get("/admin/stats", headers=headers("retailer-a"))
        ).json() == {"active": 1, "completed": 2}
        assert (
            await client.delete("/session", headers=headers(token))
        ).status_code == 204
        assert token not in studio.sessions
        assert (await select(client, token, 3)).status_code == 401
        assert (await client.post("/sessions")).status_code == 200


async def test_authorization_and_persistence(tmp_path):
    db = str(tmp_path / "studio.sqlite")
    async with running(db, delay_ms=0) as (client, _):
        token = (await client.post("/sessions")).json()["token"]
        assert (await client.get("/admin/catalog")).status_code == 401
        assert (
            await client.get("/admin/catalog", headers=headers(token))
        ).status_code == 403
        assert (
            await client.get("/admin/stats", headers=headers("retailer-a", "second"))
        ).status_code == 403
        assert (
            await client.delete("/session", headers=headers(token, "second"))
        ).status_code == 401
        assert (
            await select(client, token, tenant="second", garment="second-1")
        ).status_code == 401
        assert (await select(client, token, garment="second-1")).status_code == 404
        assert (await select(client, "retailer-a")).status_code == 401
        change = {"enabled": False}
        assert (
            await client.patch(
                "/admin/catalog/second-1", headers=headers("retailer-a"), json=change
            )
        ).status_code == 404
        assert (
            await client.patch(
                "/admin/catalog/default-1",
                headers=headers("retailer-a", "second"),
                json=change,
            )
        ).status_code == 403
        assert (
            await client.patch(
                "/admin/catalog/default-1", headers=headers("retailer-a"), json=change
            )
        ).status_code == 200
        assert (await select(client, token)).status_code == 404
    async with running(db) as (client, _studio):
        assert len((await client.get("/catalog")).json()) == 7
        assert (
            len((await client.get("/catalog", headers={"X-Store": "second"})).json())
            == 8
        )
        assert (
            await client.get("/admin/catalog", headers=headers("retailer-a"))
        ).json()[0]["enabled"] is False
        assert (await select(client, token)).status_code == 401


async def wait_for_revision(studio, token, revision):
    async with asyncio.timeout(1):
        while studio.sessions[token].revision != revision:
            await asyncio.sleep(0.001)


async def test_switch_and_cancel_interrupt_work():
    async with running(delay_ms=10000, timeout_ms=12000) as (client, studio):
        token = (await client.post("/sessions")).json()["token"]
        first = asyncio.create_task(select(client, token))
        await wait_for_revision(studio, token, 1)
        second = asyncio.create_task(select(client, token, 2, "default-2"))
        await wait_for_revision(studio, token, 2)
        assert (await asyncio.wait_for(first, 1)).status_code == 409
        assert studio.sessions[token].phase == Phase.RENDERING
        await client.delete("/session", headers=headers(token))
        assert (await asyncio.wait_for(second, 1)).status_code == 401
        assert studio.completed["default"] == 0


async def test_autonomous_expiry_without_browser():
    async with running(ttl=1, delay_ms=10000) as (client, studio):
        token = (await client.post("/sessions")).json()["token"]
        abandoned = (await client.post("/sessions")).json()["token"]
        response = await asyncio.wait_for(select(client, token), 2.9)
        assert response.status_code == 401
        async with asyncio.timeout(1.5):
            while abandoned in studio.sessions:
                await asyncio.sleep(0.025)
        assert not studio.sessions


@pytest.mark.parametrize(
    "params,expected",
    [({"fail": True, "delay_ms": 1}, 502), ({"delay_ms": 100, "timeout_ms": 1}, 504)],
)
async def test_simulator_error(params, expected):
    async with running(**params) as (client, studio):
        token = (await client.post("/sessions")).json()["token"]
        assert (await select(client, token)).status_code == expected
        assert studio.sessions[token].phase == Phase.READY
        assert studio.completed["default"] == 0
        assert (await select(client, token, 2)).status_code == expected


async def test_strict_validation_without_reflecting_input():
    async with running() as (client, _):
        token = (await client.post("/sessions")).json()["token"]
        response = await client.post(
            "/select",
            headers=headers(token),
            json={"garment_id": "default-1", "revision": 1, "media": "private"},
        )
        assert response.status_code == 422
        assert "private" not in response.text
        assert token not in response.text
        assert (await select(client, token, 0)).status_code == 422
        assert (await select(client, token, True)).status_code == 422


async def test_product_lifecycle_and_adapters(monkeypatch, tmp_path):
    import commerce

    db = str(tmp_path / "products.sqlite")
    auth = headers("retailer-a")
    async with running(db) as (client, _):
        data = {
            "name": "Evening dress",
            "price": 5600,
            "category": "Dresses",
            "image": "/1.webp",
            "variant": "112233",
        }
        response = await client.post("/admin/catalog", headers=auth, json=data)
        gid = response.json()["id"]
        path = "/admin/catalog/" + gid
        assert (
            await client.delete(path, headers=headers("retailer-b", "second"))
        ).status_code == 404
        assert (
            await client.put(path, headers=auth, json={**data, "name": "Rose dress"})
        ).json()["name"] == "Rose dress"
        monkeypatch.setenv("SHOPIFY_DOMAIN", "example.myshopify.com")
        monkeypatch.setenv("SHOPIFY_STOREFRONT_TOKEN", "test")
        monkeypatch.setenv("NVIDIA_API_KEY", "test")

        async def mock(provider, url, headers, payload):
            if "nvidia" in url:
                assert "image" not in str(payload)
                return {"choices": [{"message": {"content": "A new look."}}]}
            assert payload["variables"]["lines"] == [
                {"merchandiseId": "gid://shopify/ProductVariant/112233", "quantity": 2}
            ]
            return {
                "data": {
                    "cartCreate": {
                        "userErrors": [],
                        "cart": {
                            "totalQuantity": 2,
                            "checkoutUrl": "https://example.myshopify.com/checkout",
                        },
                    }
                }
            }

        monkeypatch.setattr(commerce, "send", mock)
        assert (
            await client.post(
                "/admin/draft",
                headers=auth,
                json={"name": "Rose", "category": "Dresses"},
            )
        ).json() == {"description": "A new look."}
        bag = {"lines": [{"id": gid, "quantity": 2}]}
        assert (await client.post("/checkout", json=bag)).status_code == 200
    async with running(db) as (client, _):
        assert (await client.get("/catalog")).json()[-1]["name"] == "Rose dress"
        assert (await client.delete(path, headers=auth)).status_code == 204
        assert (await client.post("/checkout", json=bag)).status_code == 404
    async with running(db) as (client, _):
        assert len((await client.get("/catalog")).json()) == 8


async def test_limits_and_privacy():
    async with running() as (client, _):
        large = await client.post("/select", content=b"x" * 17000)
        assert large.status_code == 413
        for _ in range(10):
            assert (
                await client.get("/admin/catalog", headers=headers("bad"))
            ).status_code == 403
        assert (
            await client.get("/admin/catalog", headers=headers("bad"))
        ).status_code == 429
        assert (
            await client.get("/admin/catalog", headers=headers("retailer-b", "second"))
        ).status_code == 200


@pytest.mark.parametrize(
    ("status", "expected"), [(401, 503), (429, 429), (500, 502), (200, 502), (0, 504)]
)
async def test_provider_errors(monkeypatch, status, expected):
    import commerce
    from studio import StudioError

    monkeypatch.setenv("NVIDIA_API_KEY", "test-private")

    def respond(request):
        if not status:
            raise httpx.ReadTimeout("private text")
        return httpx.Response(status, text="private text")

    async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
        with pytest.raises(StudioError) as caught:
            await commerce.draft(
                client, commerce.CopyInput(name="Rose", category="Dresses")
            )
        assert caught.value.status == expected
        assert "private" not in caught.value.detail


async def test_checkout_rejects_wrong_destination(monkeypatch):
    import commerce
    from studio import Product, StudioError

    monkeypatch.setenv("SHOPIFY_DOMAIN", "demo.myshopify.com")
    monkeypatch.setenv("SHOPIFY_STOREFRONT_TOKEN", "test")

    async def wrong_host(*args):
        return {
            "data": {
                "cartCreate": {
                    "cart": {
                        "checkoutUrl": "https://demo.myshopify.com.example.org",
                        "totalQuantity": 1,
                    },
                    "userErrors": [],
                }
            }
        }

    monkeypatch.setattr(commerce, "send", wrong_host)
    item = Product(
        name="Coat", category="Jackets", price=5500, variant="55", image="/1.webp"
    )
    with pytest.raises(StudioError) as caught:
        await commerce.checkout(None, [(item, 1)])
    assert caught.value.status == 502

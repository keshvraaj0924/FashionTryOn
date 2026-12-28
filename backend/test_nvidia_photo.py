import base64
import json
from io import BytesIO

import httpx
import pytest
from PIL import Image

from nvidia_photo import LOCAL, MODEL, PhotoUnavailable, preview, private_edit

pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend():
    return "asyncio"


async def test_private_pair():
    person = Image.new("RGB", (80, 80), "white")
    garment = Image.new("RGB", (40, 40), "red")
    buf = BytesIO()
    person.save(buf, "JPEG")
    data = base64.b64encode(buf.getvalue()).decode()

    def handler(request):
        assert str(request.url) == LOCAL
        assert "authorization" not in request.headers
        body = json.loads(request.content)
        assert body["model"] == MODEL
        assert len(body["image"]) == 2
        assert body["image"][0] != body["image"][1]
        return httpx.Response(200, json={"data": [{"b64_json": data}]})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        assert await private_edit(client, person, garment) == buf.getvalue()


@pytest.mark.parametrize("reason", ["CONTENT_FILTERED", "SUCCESS", "ERROR"])
async def test_no_false_success(reason):
    def handler(request):
        assert json.loads(request.content)["image"] == ["data:image/png;example_id,1"]
        return httpx.Response(
            200,
            json={
                "artifacts": [{"finishReason": reason, "base64": "bm90IGFuIGltYWdl"}]
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(PhotoUnavailable):
            await preview(client, "test-key")

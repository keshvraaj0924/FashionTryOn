"""Still-image experiments only. Public preview never receives user media."""

import asyncio
import base64
import json
from io import BytesIO

import httpx
from PIL import Image

MODEL = "flux.2-klein-4b"
HOSTED = "https://ai.api.nvidia.com/v1/genai/black-forest-labs/"
LOCAL = "http://127.0.0.1:8001/v1/images/edits"


class PhotoUnavailable(Exception):
    """A safe diagnostic without the provider response or any media."""


def decode(encoded: str) -> bytes:
    try:
        if not isinstance(encoded, str) or len(encoded) > 12_000_000:
            raise ValueError
        raw = base64.b64decode(encoded, validate=True)
        with Image.open(BytesIO(raw), formats=["JPEG", "PNG"]) as result:
            if result.width * result.height > 4_000_000:
                raise ValueError
            result.load()
        return raw
    except (OSError, ValueError, Image.DecompressionBombError) as exc:
        raise PhotoUnavailable("The service did not return a valid image.") from exc


def reference(image: Image.Image) -> str:
    buf = BytesIO()
    image = image.convert("RGB")
    image.thumbnail((1280, 1280))
    image.save(buf, "JPEG", quality=92)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


async def post(client, url, body, key=None):
    headers = {"Accept": "application/json"}
    if key:
        headers["Authorization"] = "Bearer " + key
    try:
        async with asyncio.timeout(65):
            async with client.stream(
                "POST",
                url,
                headers=headers,
                json=body,
                follow_redirects=False,
                timeout=60,
            ) as response:
                if response.status_code != 200:
                    raise PhotoUnavailable(
                        f"Provider HTTP {response.status_code}. Check model availability and access."
                    )
                raw = bytearray()
                async for chunk in response.aiter_bytes():
                    if len(raw) + len(chunk) > 13_000_000:
                        raise PhotoUnavailable("Image response too large.")
                    raw.extend(chunk)
        return json.loads(raw)
    except (httpx.TimeoutException, TimeoutError) as exc:
        raise PhotoUnavailable("Timed out awaiting a still image.") from exc
    except httpx.HTTPError as exc:
        raise PhotoUnavailable(
            "Could not connect to the configured model service."
        ) from exc
    except ValueError as exc:
        raise PhotoUnavailable("Invalid JSON from model service.") from exc


async def preview(client, key: str, model: str = MODEL) -> bytes:
    """Hosted reference test. Only vendor examples, no arbitrary input."""
    if not key or model not in (MODEL, "flux-3-image-klein"):
        raise PhotoUnavailable("Check NVIDIA credentials and model selection.")
    body = {
        "prompt": "Change the season outside the room to winter.",
        "image": ["data:image/png;example_id,1"],
        "width": 1024,
        "height": 1024,
        "steps": 4 if model == MODEL else 16,
    }
    result = await post(client, HOSTED + model, body, key)
    try:
        artifact = result["artifacts"][0]
        if artifact["finishReason"] == "CONTENT_FILTERED":
            raise PhotoUnavailable("CONTENT_FILTERED. No usable image.")
        if artifact["finishReason"] != "SUCCESS":
            raise PhotoUnavailable("The provider did not complete this edit.")
        return decode(artifact["base64"])
    except (IndexError, KeyError, TypeError) as exc:
        raise PhotoUnavailable("Invalid hosted image response.") from exc


async def private_edit(client, person: Image.Image, garment: Image.Image) -> bytes:
    """A separately provisioned NIM on loopback. No cloud fallback or key."""
    body = {
        "model": MODEL,
        "size": "1024x1024",
        "steps": 4,
        "n": 1,
        "response_format": "b64_json",
        "prompt": "Edit the first photo. Replace the top worn by the adult with the exact garment in the second photo. Preserve the person's face, pose, body shape, background and framing. Preserve garment details, color, sleeves and neckline.",
        "image": [reference(person), reference(garment)],
    }
    result = await post(client, LOCAL, body)
    try:
        return decode(result["data"][0]["b64_json"])
    except (IndexError, KeyError, TypeError) as exc:
        raise PhotoUnavailable("Invalid private NIM image response.") from exc

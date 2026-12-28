"""Optional external adapters. No camera or shopper identity inputs."""

import asyncio
import os
import re
from urllib.parse import urlsplit

import httpx
from pydantic import BaseModel, Field

from credentials import nvidia_key
from studio import Product, StudioError


class Line(BaseModel):
    id: str = Field(max_length=64)
    quantity: int = Field(ge=1, le=20)


class Basket(BaseModel):
    lines: list[Line] = Field(min_length=1, max_length=40)


class CopyInput(BaseModel):
    name: str = Field(min_length=1, max_length=90)
    category: str = Field(min_length=1, max_length=32)


def connected():
    return bool(
        re.fullmatch(r"[a-z0-9-]+\.myshopify\.com", os.getenv("SHOPIFY_DOMAIN", ""))
        and os.getenv("SHOPIFY_STOREFRONT_TOKEN")
    )


async def send(client, url, headers, payload):
    try:
        async with asyncio.timeout(6):
            response = await client.post(url, headers=headers, json=payload)
            if response.status_code == 429:
                raise StudioError(429, "Provider request limit reached.")
            if response.status_code in (401, 403):
                raise StudioError(503, "Provider access unavailable.")
            response.raise_for_status()
            return response.json()
    except (TimeoutError, httpx.TimeoutException) as exc:
        raise StudioError(504, "Provider timed out.") from exc
    except (ValueError, httpx.HTTPError) as exc:
        raise StudioError(502, "Provider unavailable.") from exc


async def draft(client, info: CopyInput):
    key = await asyncio.to_thread(nvidia_key)
    if not key:
        raise StudioError(503, "NVIDIA is not configured")
    data = await send(
        client,
        "https://integrate.api.nvidia.com/v1/chat/completions",
        {"Authorization": f"Bearer {key}"},
        {
            "model": os.getenv("NVIDIA_MODEL", "meta/llama-3.3-70b-instruct"),
            "messages": [
                {
                    "role": "system",
                    "content": "Write one concise fashion catalog sentence for this JSON. No invented facts, materials, price or sizing. Plain text only.",
                },
                {"role": "user", "content": info.model_dump_json()},
            ],
            "max_tokens": 80,
        },
    )
    try:
        content = data["choices"][0]["message"]["content"]
        if not isinstance(content, str) or not content.strip():
            raise StudioError(502, "No description returned.")
        return {"description": content.strip()[:400]}
    except (AttributeError, KeyError, TypeError, IndexError) as exc:
        raise StudioError(502, "Invalid draft") from exc


async def checkout(client, lines: list[tuple[Product, int]]):
    if not connected() or any(not item.variant for item, _ in lines):
        raise StudioError(409, "Checkout requires mapped Shopify variants")
    domain = os.environ["SHOPIFY_DOMAIN"]
    data = await send(
        client,
        f"https://{domain}/api/2026-07/graphql.json",
        {"X-Shopify-Storefront-Access-Token": os.environ["SHOPIFY_STOREFRONT_TOKEN"]},
        {
            "query": "mutation Bag($lines:[CartLineInput!]!){cartCreate(input:{lines:$lines}){cart{checkoutUrl totalQuantity} userErrors{message} warnings{message}}}",
            "variables": {
                "lines": [
                    {
                        "merchandiseId": "gid://shopify/ProductVariant/" + item.variant,
                        "quantity": qty,
                    }
                    for item, qty in lines
                ]
            },
        },
    )
    try:
        result = data["data"]["cartCreate"]
        cart = result["cart"]
        url = cart["checkoutUrl"]
        allowed = {domain, "checkout.shopify.com"}
        if custom := os.getenv("SHOPIFY_CHECKOUT_HOST"):
            allowed.add(custom.lower())
        if (
            not isinstance(url, str)
            or urlsplit(url).hostname not in allowed
            or urlsplit(url).username is not None
            or urlsplit(url).port not in (None, 443)
            or chr(92) in url
            or result["userErrors"]
            or result.get("warnings")
            or cart["totalQuantity"] != sum(q for _, q in lines)
            or urlsplit(url).scheme != "https"
        ):
            raise ValueError()
        return {"url": url}
    except (TypeError, ValueError, KeyError) as exc:
        raise StudioError(502, "Check Shopify availability") from exc

"""Optional external adapters. No camera or shopper identity inputs."""

import os
import re
from urllib.parse import urlsplit

import httpx
from pydantic import BaseModel, Field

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


async def send(url, headers, payload):
    try:
        async with httpx.AsyncClient(timeout=6) as client:
            response = await client.post(url, headers=headers, json=payload)
            response.raise_for_status()
            return response.json()
    except (ValueError, httpx.HTTPError) as exc:
        raise StudioError(502, "Provider unavailable") from exc


async def draft(info: CopyInput):
    key = os.getenv("NVIDIA_API_KEY")
    if not key:
        raise StudioError(503, "NVIDIA is not configured")
    data = await send(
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
        return {"description": data["choices"][0]["message"]["content"].strip()[:400]}
    except (AttributeError, KeyError, TypeError, IndexError) as exc:
        raise StudioError(502, "Invalid draft") from exc


async def checkout(lines: list[tuple[Product, int]]):
    if not connected() or any(not item.variant for item, _ in lines):
        raise StudioError(409, "Checkout requires mapped Shopify variants")
    domain = os.environ["SHOPIFY_DOMAIN"]
    data = await send(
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
        if (
            result["userErrors"]
            or result.get("warnings")
            or cart["totalQuantity"] != sum(q for _, q in lines)
            or urlsplit(url).scheme != "https"
        ):
            raise ValueError()
        return {"url": url}
    except (TypeError, ValueError, KeyError) as exc:
        raise StudioError(502, "Check Shopify availability") from exc

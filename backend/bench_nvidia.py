"""Opt-in, bounded benchmark. Filtered/error requests never count as edits."""

import argparse
import asyncio
import statistics
from pathlib import Path
from time import perf_counter

import httpx
from PIL import Image

from credentials import nvidia_key
from nvidia_photo import MODEL, PhotoUnavailable, preview, private_edit
from studio import StudioError


async def run(target: str, count: int):
    times = []
    fixtures = Path(__file__).resolve().parents[1] / "frontend" / "public"
    async with httpx.AsyncClient(trust_env=False) as client:
        if target == "private":
            with (
                Image.open(fixtures / "model.webp") as photo,
                Image.open(fixtures / "4.webp") as top,
            ):
                person, garment = photo.copy(), top.copy()
        else:
            key = nvidia_key()
        for index in range(count):
            start = perf_counter()
            try:
                if target == "private":
                    await private_edit(client, person, garment)
                else:
                    await preview(client, key, target)
            except PhotoUnavailable as exc:
                print(
                    f"Attempt {index + 1} failed after {(perf_counter() - start) * 1000:.1f} ms: {exc}"
                )
                return 1
            times.append((perf_counter() - start) * 1000)
    print(f"Still edits: {len(times)}. First {times[0]:.1f} ms.")
    if len(times) > 1:
        print(f"Warm median {statistics.median(times[1:]):.1f} ms.")
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", choices=["private", MODEL, "flux-3-image-klein"])
    parser.add_argument("--count", type=int, choices=range(1, 7), default=1)
    args = parser.parse_args()
    try:
        raise SystemExit(asyncio.run(run(args.target, args.count)))
    except StudioError as exc:
        raise SystemExit(exc.detail) from None

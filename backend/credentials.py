"""Resolve provider credentials only for authenticated draft requests."""

import os
from pathlib import Path

from studio import StudioError

KEY_FILE = Path(__file__).with_name(".env.nvidia.dpapi")


def nvidia_key():
    key = os.getenv("NVIDIA_API_KEY", "").strip()
    if key or os.name != "nt" or not KEY_FILE.is_file():
        return key
    try:
        import pywintypes
        import win32crypt
    except ImportError as exc:
        raise StudioError(503, "Windows credential support unavailable.") from exc
    try:
        encrypted = bytes.fromhex(KEY_FILE.read_text(encoding="ascii").strip())
        return (
            win32crypt.CryptUnprotectData(encrypted, None, None, None, 1)[1]
            .decode("utf-16-le")
            .strip()
        )
    except (OSError, ValueError, pywintypes.error) as exc:
        raise StudioError(503, "Update the saved NVIDIA credential.") from exc

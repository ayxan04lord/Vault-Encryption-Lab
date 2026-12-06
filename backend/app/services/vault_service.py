"""
Vault Service — all HashiCorp Vault interactions.

Envelope encryption flow
------------------------
Write path:
  1. POST /v1/transit/datakey/plaintext/student-key
     → Vault returns { plaintext: <base64 DEK>, ciphertext: "vault:v<N>:..." }
  2. Use plaintext DEK locally (AES-256-GCM) to encrypt the record payload.
  3. Discard plaintext DEK from memory immediately after encryption.
  4. Persist encrypted payload + ciphertext DEK to PostgreSQL.

Read path:
  1. Load encrypted payload + ciphertext DEK from PostgreSQL.
  2. POST /v1/transit/decrypt/student-key  { ciphertext: "vault:v<N>:..." }
     → Vault returns { plaintext: <base64 DEK> }
  3. Use plaintext DEK to decrypt the payload locally.
  4. Discard plaintext DEK.

The plaintext DEK is NEVER logged, stored, or returned to the API caller.
"""

import base64
import logging
from typing import Any

import httpx

from app.core.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

# Vault API base path for the Transit engine
_TRANSIT = "/v1/transit"


def _headers() -> dict[str, str]:
    """Build Vault request headers, reading the token from the token file."""
    return {
        "X-Vault-Token": settings.vault_token,
        "Content-Type": "application/json",
    }


class VaultService:
    """Thin async wrapper around the Vault HTTP API."""

    def __init__(self) -> None:
        self._base = settings.vault_addr

    # ─── DEK generation ───────────────────────────────────────────────────────

    async def generate_data_key(self) -> dict[str, str]:
        """
        Request a new Data Encryption Key (DEK) from Vault.

        Returns a dict with:
          plaintext_dek  — raw bytes decoded from base64 (use for local encryption)
          encrypted_dek  — ciphertext string to persist in the database
          key_version    — Vault key version at time of generation (e.g. "v1")

        IMPORTANT: plaintext_dek must NOT be stored or logged.
        """
        url = f"{self._base}{_TRANSIT}/datakey/plaintext/{settings.vault_transit_key}"
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(url, headers=_headers(), json={})
            resp.raise_for_status()

        data = resp.json()["data"]
        plaintext_b64: str = data["plaintext"]   # base64-encoded 32-byte key
        encrypted_dek: str = data["ciphertext"]  # "vault:v<N>:<base64>"

        # Decode the plaintext DEK from base64 to raw bytes for use with
        # the cryptography library. The raw bytes leave this method and
        # must be zeroed/discarded after encryption.
        plaintext_dek: bytes = base64.b64decode(plaintext_b64)

        # Extract the key version from the ciphertext prefix ("vault:v2:...")
        key_version = encrypted_dek.split(":")[1] if ":" in encrypted_dek else "v1"

        logger.info(
            "DEK generated | key=%s version=%s",
            settings.vault_transit_key,
            key_version,
        )
        # NOTE: we deliberately do NOT log plaintext_dek or plaintext_b64
        return {
            "plaintext_dek": plaintext_dek,   # bytes — NEVER persisted
            "encrypted_dek": encrypted_dek,   # str  — stored in DB
            "key_version": key_version,        # str  — stored as metadata
        }

    # ─── DEK decryption ───────────────────────────────────────────────────────

    async def decrypt_data_key(self, encrypted_dek: str) -> bytes:
        """
        Ask Vault to decrypt a previously stored DEK ciphertext.

        Returns the raw plaintext DEK bytes for local decryption.
        IMPORTANT: the returned bytes must NOT be stored or logged.
        """
        url = f"{self._base}{_TRANSIT}/decrypt/{settings.vault_transit_key}"
        payload = {"ciphertext": encrypted_dek}

        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(url, headers=_headers(), json=payload)
            resp.raise_for_status()

        plaintext_b64: str = resp.json()["data"]["plaintext"]
        plaintext_dek: bytes = base64.b64decode(plaintext_b64)

        logger.info(
            "DEK decrypted | key=%s",
            settings.vault_transit_key,
        )
        # NOTE: plaintext_b64 and plaintext_dek are NOT logged
        return plaintext_dek

    # ─── Key rotation ─────────────────────────────────────────────────────────

    async def rotate_key(self) -> dict[str, Any]:
        """
        Rotate the Transit key.

        After rotation:
        - New DEKs are wrapped under the new key version.
        - Existing DEKs (wrapped under older versions) can still be decrypted
          because Vault retains all key versions unless explicitly trimmed.
        - Old ciphertext prefixes (vault:v1:...) remain valid.
        """
        url = f"{self._base}{_TRANSIT}/keys/{settings.vault_transit_key}/rotate"
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(url, headers=_headers())
            resp.raise_for_status()

        # Fetch updated key info to return the new version
        key_info = await self.get_key_info()
        logger.info(
            "Key rotated | key=%s new_version=%s",
            settings.vault_transit_key,
            key_info.get("latest_version"),
        )
        return key_info

    # ─── Key metadata ─────────────────────────────────────────────────────────

    async def get_key_info(self) -> dict[str, Any]:
        """Return key metadata: versions, creation time, rotation status."""
        url = f"{self._base}{_TRANSIT}/keys/{settings.vault_transit_key}"
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.get(url, headers=_headers())
            resp.raise_for_status()

        data = resp.json()["data"]
        return {
            "name": data.get("name"),
            "type": data.get("type"),
            "latest_version": data.get("latest_version"),
            "min_decryption_version": data.get("min_decryption_version"),
            "min_encryption_version": data.get("min_encryption_version"),
            "deletion_allowed": data.get("deletion_allowed"),
            "exportable": data.get("exportable"),
            "allow_plaintext_backup": data.get("allow_plaintext_backup"),
            "versions": {
                str(k): {"creation_time": v.get("creation_time") if isinstance(v, dict) else v}
                for k, v in data.get("keys", {}).items()
            },
        }

    # ─── Health check ─────────────────────────────────────────────────────────

    async def health(self) -> dict[str, Any]:
        """Return Vault seal/init status for the /health endpoint."""
        url = f"{self._base}/v1/sys/health"
        try:
            async with httpx.AsyncClient(timeout=5) as client:
                resp = await client.get(url)
            data = resp.json()
            return {
                "reachable": True,
                "initialized": data.get("initialized"),
                "sealed": data.get("sealed"),
                "version": data.get("version"),
            }
        except Exception as exc:
            logger.warning("Vault health check failed: %s", exc)
            return {"reachable": False, "initialized": None, "sealed": None}


# Module-level singleton — avoids recreating the client on every request
vault_service = VaultService()

"""
Local AES-256-GCM encryption service.

Why AES-256-GCM?
  - 256-bit key → matches the DEK length Vault generates for aes256-gcm96 keys.
  - GCM mode provides authenticated encryption: confidentiality + integrity in
    one operation. Any tampering with the ciphertext will cause decryption to
    raise an InvalidTag exception.
  - 96-bit (12-byte) nonce is the NIST-recommended size for GCM.

Envelope encryption overview
-----------------------------
  plaintext  ──[DEK]──►  ciphertext  (stored in DB)
  DEK        ──[Vault]──► encrypted_dek (stored in DB)

  On read:
  encrypted_dek  ──[Vault]──►  DEK  ──[DEK]──►  plaintext
"""

import json
import os
from typing import Any

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

# GCM nonce is 12 bytes (96 bits) — NIST SP 800-38D recommendation
NONCE_SIZE = 12


def encrypt_data(plaintext_dek: bytes, data: dict[str, Any]) -> dict[str, str]:
    """
    Encrypt a dict as JSON using AES-256-GCM with the supplied DEK.

    Returns a dict with:
      ciphertext  — hex-encoded concatenation of nonce + ciphertext + tag
      algorithm   — descriptor string for future-proofing

    The 16-byte GCM authentication tag is appended automatically by AESGCM.
    Layout stored in DB:  [ nonce (12B) | ciphertext | tag (16B) ]
    """
    # Serialise the payload to bytes
    plaintext_bytes = json.dumps(data, ensure_ascii=False).encode("utf-8")

    # Generate a fresh random nonce for every encryption operation.
    # Reusing a nonce with the same key breaks GCM security.
    nonce = os.urandom(NONCE_SIZE)

    aesgcm = AESGCM(plaintext_dek)
    # encrypt() returns ciphertext || tag (tag is the last 16 bytes)
    ciphertext_with_tag = aesgcm.encrypt(nonce, plaintext_bytes, associated_data=None)

    # Concatenate nonce + ciphertext+tag and hex-encode for DB storage
    blob = (nonce + ciphertext_with_tag).hex()

    return {
        "ciphertext": blob,
        "algorithm": "AES-256-GCM",
    }


def decrypt_data(plaintext_dek: bytes, ciphertext_hex: str) -> dict[str, Any]:
    """
    Decrypt an AES-256-GCM ciphertext produced by encrypt_data().

    Raises:
      cryptography.exceptions.InvalidTag  — if the ciphertext or key is wrong.
      ValueError                          — if the blob is too short to parse.
    """
    blob = bytes.fromhex(ciphertext_hex)

    if len(blob) < NONCE_SIZE + 16:
        raise ValueError("Ciphertext blob is too short to be valid.")

    # Split the stored blob back into nonce and ciphertext+tag
    nonce = blob[:NONCE_SIZE]
    ciphertext_with_tag = blob[NONCE_SIZE:]

    aesgcm = AESGCM(plaintext_dek)
    # decrypt() verifies the tag and raises InvalidTag on any mismatch
    plaintext_bytes = aesgcm.decrypt(nonce, ciphertext_with_tag, associated_data=None)

    return json.loads(plaintext_bytes.decode("utf-8"))

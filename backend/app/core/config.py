"""
Application configuration loaded from environment variables.
Sensitive values (Vault token) are read from a file, never from env vars,
so they don't appear in `docker inspect` output or shell history.
"""

import os
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # ── Database ──────────────────────────────────────────────────────────────
    database_url: str = "postgresql+asyncpg://vel:vel@localhost:5432/vel"

    # ── Vault ─────────────────────────────────────────────────────────────────
    vault_addr: str = "http://localhost:8200"

    # Path to a file that contains the Vault token.
    # Using a file keeps the secret out of environment variables.
    vault_token_file: str = "/run/secrets/app_token"

    # Transit key name used for all DEK operations
    vault_transit_key: str = "student-key"

    # ── App ───────────────────────────────────────────────────────────────────
    log_level: str = "info"
    app_name: str = "Vault Encryption Lab"
    app_version: str = "1.0.0"

    @property
    def vault_token(self) -> str:
        """Read the Vault token from the configured file path.

        Raises FileNotFoundError if the file doesn't exist yet (vault-init
        hasn't completed) so the caller can surface a meaningful error.
        """
        token_file = self.vault_token_file
        if not os.path.exists(token_file):
            raise FileNotFoundError(
                f"Vault token file not found: {token_file}. "
                "Ensure the vault-init container has completed successfully."
            )
        with open(token_file, "r") as f:
            token = f.read().strip()
        if not token:
            raise ValueError(f"Vault token file is empty: {token_file}")
        return token


@lru_cache
def get_settings() -> Settings:
    return Settings()

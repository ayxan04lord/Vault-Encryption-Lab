#!/bin/sh
# =============================================================================
# Vault Initialization Script
# =============================================================================
# This script runs once when the vault-init container starts.
# It configures the Transit secrets engine, creates the encryption key,
# sets up a least-privilege policy, and generates an application token.
# The application token is written to a shared volume so the backend
# can read it without it ever appearing in environment variables or logs.
# =============================================================================

set -e

VAULT_ADDR="${VAULT_ADDR:-http://vault:8200}"
TOKEN_FILE="${APP_VAULT_TOKEN_FILE:-/run/secrets/app_token}"

echo "[vault-init] Waiting for Vault to be ready..."
until vault status -address="${VAULT_ADDR}" > /dev/null 2>&1; do
  sleep 1
done
echo "[vault-init] Vault is ready."

# ─── 1. Enable the Transit secrets engine ────────────────────────────────────
# Transit provides encryption-as-a-service. Keys never leave Vault;
# only ciphertext and plaintext cross the boundary.
echo "[vault-init] Enabling Transit secrets engine..."
vault secrets enable -address="${VAULT_ADDR}" transit 2>/dev/null || \
  echo "[vault-init] Transit already enabled, skipping."

# ─── 2. Create the student encryption key ────────────────────────────────────
# aes256-gcm96 provides authenticated encryption (AES-256-GCM with a 96-bit
# nonce), which is what we also use locally for envelope encryption.
# allow_plaintext_backup=false prevents key material export.
echo "[vault-init] Creating Transit key 'student-key'..."
vault write -address="${VAULT_ADDR}" \
  -force \
  transit/keys/student-key \
  type=aes256-gcm96 \
  allow_plaintext_backup=false \
  exportable=false \
  2>/dev/null || echo "[vault-init] Key already exists, skipping."

# ─── 3. Write the application policy ─────────────────────────────────────────
# Minimum required permissions:
#   transit/datakey/plaintext/student-key  → generate data-encryption keys (DEKs)
#   transit/decrypt/student-key            → decrypt stored DEKs on read
#   transit/keys/student-key               → read key metadata (version, rotation info)
#   transit/keys/student-key/rotate        → rotate the key (admin endpoint)
# The application never needs encrypt/decrypt of arbitrary data — only DEK ops.
echo "[vault-init] Writing 'vel-app' policy..."
vault policy write -address="${VAULT_ADDR}" vel-app - <<'POLICY'
# Allow generating new Data Encryption Keys (DEKs) with plaintext returned once.
# Vault wraps the DEK under student-key; the plaintext is used locally then discarded.
path "transit/datakey/plaintext/student-key" {
  capabilities = ["update"]
}

# Allow decrypting the wrapped DEK when reading a record back.
path "transit/decrypt/student-key" {
  capabilities = ["update"]
}

# Allow reading key metadata (current version, creation time, etc.).
path "transit/keys/student-key" {
  capabilities = ["read"]
}

# Allow rotating the key (used by the /admin/rotate-key endpoint).
path "transit/keys/student-key/rotate" {
  capabilities = ["update"]
}
POLICY

# ─── 4. Generate an application token ────────────────────────────────────────
# We create a periodic, renewable token with the vel-app policy.
# It is NOT the root token — the application never sees the root token.
echo "[vault-init] Creating application token..."
APP_TOKEN=$(vault token create \
  -address="${VAULT_ADDR}" \
  -policy=vel-app \
  -display-name="vel-app-token" \
  -period=24h \
  -renewable=true \
  -format=json \
  | grep '"client_token"' \
  | sed 's/.*"client_token": *"\([^"]*\)".*/\1/')

if [ -z "$APP_TOKEN" ]; then
  echo "[vault-init] ERROR: Failed to create application token." >&2
  exit 1
fi

# Write to the shared volume — readable by the backend container.
echo -n "$APP_TOKEN" > "$TOKEN_FILE"
chmod 644 "$TOKEN_FILE"

echo "[vault-init] Application token written to ${TOKEN_FILE}."
echo "[vault-init] Vault initialization complete."

# ─── 5. Print a summary ──────────────────────────────────────────────────────
echo ""
echo "========================================="
echo " Vault Encryption Lab — Init Summary"
echo "========================================="
echo " Transit engine : enabled"
echo " Key            : student-key (aes256-gcm96)"
echo " Policy         : vel-app (minimum permissions)"
echo " App token      : written to shared volume"
echo "========================================="

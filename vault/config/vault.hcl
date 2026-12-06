# =============================================================================
# Vault Server Configuration (reference — not used in dev mode)
# =============================================================================
# In this lab we run Vault in dev mode via VAULT_DEV_ROOT_TOKEN_ID so this
# file is provided for documentation / production reference only.
# In production you would mount this file and start Vault without -dev.
# =============================================================================

ui = true

listener "tcp" {
  address       = "0.0.0.0:8200"
  tls_disable   = 1   # Enable TLS in production: set tls_cert_file / tls_key_file
}

# In-memory storage is fine for the lab.
# Replace with Consul, Raft, or another backend for production.
storage "inmem" {}

api_addr     = "http://0.0.0.0:8200"
cluster_addr = "http://0.0.0.0:8201"

# Prevent memory from being swapped to disk (protects key material).
disable_mlock = false

log_level = "info"

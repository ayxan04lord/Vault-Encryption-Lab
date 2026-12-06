import { useEffect, useState, useCallback } from "react";
import { fetchHealth } from "../api/client";

function StatusCard({ title, value, sub, colorVar }) {
  return (
    <div className="card" style={{ borderTopColor: `var(--${colorVar})`, borderTopWidth: 2 }}>
      <div className="card-title">{title}</div>
      <div className="card-value" style={{ color: `var(--${colorVar})` }}>{value}</div>
      {sub && <div className="card-sub">{sub}</div>}
    </div>
  );
}

function ServiceStatus({ name, data }) {
  const ok = data?.reachable;
  return (
    <div className="card" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
      <div>
        <div style={{ fontWeight: 600, color: "var(--text-primary)", marginBottom: "0.25rem" }}>{name}</div>
        {data?.version && <div className="card-sub">version {data.version}</div>}
        {data?.sealed !== undefined && (
          <div className="card-sub">{data.sealed ? "⚠ Sealed" : "✓ Unsealed"}</div>
        )}
      </div>
      <span className={`badge badge-${ok ? "success" : "danger"}`}>
        {ok ? "Online" : "Offline"}
      </span>
    </div>
  );
}

export default function Dashboard() {
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastRefresh, setLastRefresh] = useState(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchHealth();
      setHealth(data);
      setLastRefresh(new Date().toLocaleTimeString());
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  // Auto-refresh every 15 s
  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 15000);
    return () => clearInterval(id);
  }, [refresh]);

  return (
    <div>
      <div className="page-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <h2>⬡ Dashboard</h2>
          <p>Real-time system status and encryption metrics</p>
        </div>
        <button className="btn btn-secondary" onClick={refresh} disabled={loading}>
          {loading ? <span className="spinner" /> : "↻"} Refresh
        </button>
      </div>

      {error && (
        <div className="alert alert-error">
          ✗ Failed to reach backend: {error}. Ensure Docker Compose is running.
        </div>
      )}

      {/* ── Stats row ──────────────────────────────────────────── */}
      <div className="stats-grid">
        <StatusCard
          title="System Status"
          value={health?.status === "healthy" ? "Healthy" : health ? "Degraded" : "—"}
          sub={lastRefresh ? `Last checked ${lastRefresh}` : "Checking..."}
          colorVar={health?.status === "healthy" ? "success" : "warning"}
        />
        <StatusCard
          title="Total Records"
          value={health?.record_count ?? "—"}
          sub="Encrypted in PostgreSQL"
          colorVar="accent"
        />
        <StatusCard
          title="Key Version"
          value={health?.current_key_version != null ? `v${health.current_key_version}` : "—"}
          sub="student-key (Transit)"
          colorVar="warning"
        />
        <StatusCard
          title="Encryption"
          value="AES-256-GCM"
          sub="Envelope encryption via Vault"
          colorVar="accent"
        />
      </div>

      {/* ── Service status ─────────────────────────────────────── */}
      <div className="section-title">Service Status</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem", marginBottom: "2rem" }}>
        <ServiceStatus name="HashiCorp Vault" data={health?.vault} />
        <ServiceStatus name="PostgreSQL" data={health?.postgres} />
      </div>

      {/* ── Architecture overview ───────────────────────────────── */}
      <div className="section-title">Encryption Architecture</div>
      <div className="card">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "1.5rem" }}>
          {[
            { step: "1", title: "Request DEK", desc: "App calls Vault Transit to generate a Data Encryption Key (DEK). Vault returns plaintext + ciphertext DEK." },
            { step: "2", title: "Encrypt Locally", desc: "App uses the plaintext DEK with AES-256-GCM to encrypt the payload. Nonce is generated fresh per record." },
            { step: "3", title: "Store Safely", desc: "Ciphertext payload + encrypted DEK are stored in PostgreSQL. The plaintext DEK is immediately discarded." },
            { step: "4", title: "Decrypt on Read", desc: "App sends encrypted DEK to Vault, gets plaintext DEK back, decrypts the payload locally, then discards the DEK." },
          ].map(({ step, title, desc }) => (
            <div key={step} style={{ padding: "0.5rem" }}>
              <div style={{
                width: 32, height: 32, borderRadius: "50%",
                background: "var(--accent-glow)", color: "var(--accent)",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontWeight: 700, fontFamily: "var(--font-mono)",
                marginBottom: "0.75rem", border: "1px solid var(--accent-dim)"
              }}>{step}</div>
              <div style={{ fontWeight: 600, color: "var(--text-primary)", marginBottom: "0.4rem" }}>{title}</div>
              <div style={{ fontSize: "0.8rem", color: "var(--text-secondary)", lineHeight: 1.6 }}>{desc}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

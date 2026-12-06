import { useState, useCallback } from "react";
import { fetchKeyInfo, rotateKey } from "../api/client";
import { useFetch } from "../hooks/useFetch";

/* ── Confirmation modal ─────────────────────────────────────────────────── */
function ConfirmModal({ onConfirm, onCancel, rotating }) {
  return (
    <div className="modal-overlay">
      <div className="modal">
        <h3>⚠ Confirm Key Rotation</h3>
        <p>
          Rotating <strong>student-key</strong> will generate a new key version in Vault.
          All <strong>new</strong> records will be encrypted with the new version.
          <br /><br />
          Existing records <strong>remain decryptable</strong> because Vault retains all previous key
          versions. This is the core benefit of envelope encryption — key rotation does not require
          re-encrypting stored data.
          <br /><br />
          After rotation, compare the <span style={{ fontFamily: "var(--font-mono)", color: "var(--accent)" }}>vault:v1:</span> and{" "}
          <span style={{ fontFamily: "var(--font-mono)", color: "var(--warning)" }}>vault:v2:</span> prefixes in
          the Records table to see the version difference clearly.
        </p>
        <div className="modal-actions">
          <button className="btn btn-secondary" onClick={onCancel} disabled={rotating}>
            Cancel
          </button>
          <button className="btn btn-danger" onClick={onConfirm} disabled={rotating}>
            {rotating ? <><span className="spinner" /> Rotating…</> : "🔄 Rotate Key"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Key version timeline ───────────────────────────────────────────────── */
function VersionTimeline({ versions, latestVersion }) {
  const entries = Object.entries(versions || {}).sort(([a], [b]) => Number(a) - Number(b));
  if (entries.length === 0) return null;

  return (
    <div style={{ marginTop: "1.25rem" }}>
      <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: "0.75rem" }}>
        Version History
      </div>
      {entries.map(([ver, info]) => {
        const isLatest = Number(ver) === latestVersion;
        return (
          <div key={ver} style={{
            display: "flex", alignItems: "center", gap: "1rem",
            padding: "0.6rem 0", borderBottom: "1px solid var(--border)"
          }}>
            <span className="version-pill" style={isLatest ? { background: "var(--success-dim)", color: "var(--success)", borderColor: "var(--success)" } : {}}>
              v{ver}
            </span>
            <span style={{ fontSize: "0.82rem", color: "var(--text-secondary)", fontFamily: "var(--font-mono)" }}>
              {info.creation_time
                ? (() => {
                    const v = info.creation_time;
                    // Vault returns either a Unix timestamp (int/float) or an ISO string
                    const d = typeof v === "number" ? new Date(v * 1000) : new Date(v);
                    return isNaN(d.getTime()) ? String(v) : d.toLocaleString();
                  })()
                : "—"}
            </span>
            {isLatest && <span className="badge badge-success">current</span>}
          </div>
        );
      })}
    </div>
  );
}

/* ── Main page ──────────────────────────────────────────────────────────── */
export default function KeyManagement() {
  const { data: keyInfo, loading, error, refetch } = useFetch(fetchKeyInfo);
  const [showModal, setShowModal] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [rotateResult, setRotateResult] = useState(null);
  const [rotateErr, setRotateErr] = useState(null);

  const handleRotate = useCallback(async () => {
    setRotating(true);
    setRotateErr(null);
    setRotateResult(null);
    try {
      // POST /admin/rotate-key → Vault rotates student-key → returns new key info
      const res = await rotateKey();
      setRotateResult(res);
      setShowModal(false);
      refetch(); // reload key info to show new version
    } catch (e) {
      setRotateErr(e.message);
      setShowModal(false);
    } finally {
      setRotating(false);
    }
  }, [refetch]);

  return (
    <div>
      {showModal && (
        <ConfirmModal
          onConfirm={handleRotate}
          onCancel={() => setShowModal(false)}
          rotating={rotating}
        />
      )}

      <div className="page-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <h2>🔑 Key Management</h2>
          <p>Transit key status, version history and rotation controls</p>
        </div>
        <button
          className="btn btn-danger"
          onClick={() => setShowModal(true)}
          disabled={loading || rotating}
        >
          🔄 Rotate Key
        </button>
      </div>

      {rotateResult && (
        <div className="alert alert-success">
          ✓ Key rotated successfully — new version is <strong>v{rotateResult.key_info?.latest_version}</strong>.
          Existing records remain decryptable. New records will use the new version.
        </div>
      )}
      {rotateErr && <div className="alert alert-error">✗ Rotation failed: {rotateErr}</div>}

      {loading && <div className="loading-block"><span className="spinner" /> Loading key info…</div>}
      {error   && <div className="alert alert-error">✗ {error}</div>}

      {keyInfo && (
        <>
          {/* ── Key info card ─────────────────────────────────── */}
          <div className="card" style={{ marginBottom: "1.5rem" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "1.5rem" }}>
              <div>
                <div className="card-title">Key Name</div>
                <div style={{ fontFamily: "var(--font-mono)", color: "var(--accent)", fontSize: "1.1rem", fontWeight: 700 }}>
                  {keyInfo.name}
                </div>
              </div>
              <div>
                <div className="card-title">Type</div>
                <div style={{ fontFamily: "var(--font-mono)", color: "var(--text-primary)", fontWeight: 600 }}>
                  {keyInfo.type}
                </div>
              </div>
              <div>
                <div className="card-title">Latest Version</div>
                <div className="card-value" style={{ color: "var(--success)", fontSize: "1.75rem" }}>
                  v{keyInfo.latest_version}
                </div>
              </div>
              <div>
                <div className="card-title">Min Decryption Version</div>
                <div style={{ fontFamily: "var(--font-mono)", color: "var(--warning)", fontWeight: 600, fontSize: "1.1rem" }}>
                  v{keyInfo.min_decryption_version}
                </div>
                <div className="card-sub">older versions remain decryptable</div>
              </div>
            </div>

            <div style={{ marginTop: "1.25rem", display: "flex", gap: "1rem", flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.82rem" }}>
                <span style={{ color: "var(--text-muted)" }}>Exportable:</span>
                <span className={`badge ${keyInfo.exportable ? "badge-warning" : "badge-success"}`}>
                  {keyInfo.exportable ? "Yes" : "No"}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.82rem" }}>
                <span style={{ color: "var(--text-muted)" }}>Plaintext backup:</span>
                <span className={`badge ${keyInfo.allow_plaintext_backup ? "badge-warning" : "badge-success"}`}>
                  {keyInfo.allow_plaintext_backup ? "Allowed" : "Disabled"}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "0.82rem" }}>
                <span style={{ color: "var(--text-muted)" }}>Deletion:</span>
                <span className={`badge ${keyInfo.deletion_allowed ? "badge-danger" : "badge-success"}`}>
                  {keyInfo.deletion_allowed ? "Allowed" : "Locked"}
                </span>
              </div>
            </div>

            <VersionTimeline versions={keyInfo.versions} latestVersion={keyInfo.latest_version} />
          </div>

          {/* ── Rotation explainer ────────────────────────────── */}
          <div className="card">
            <div className="section-title">How Key Rotation Works</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "1.25rem" }}>
              {[
                { icon: "1", color: "accent",   text: "Create a record. Its DEK is wrapped under vault:v1:…" },
                { icon: "2", color: "warning",  text: "Rotate student-key. Vault increments to v2." },
                { icon: "3", color: "accent",   text: "Create another record. Its DEK is wrapped under vault:v2:…" },
                { icon: "4", color: "success",  text: "Both records decrypt successfully. Vault holds all versions." },
              ].map(({ icon, color, text }) => (
                <div key={icon} style={{ display: "flex", gap: "0.75rem", alignItems: "flex-start" }}>
                  <div style={{
                    minWidth: 28, height: 28, borderRadius: "50%",
                    background: `var(--${color}-dim, var(--accent-glow))`,
                    color: `var(--${color})`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontWeight: 700, fontFamily: "var(--font-mono)", fontSize: "0.8rem",
                    border: `1px solid var(--${color}-dim, var(--border))`
                  }}>{icon}</div>
                  <p style={{ fontSize: "0.82rem", color: "var(--text-secondary)", lineHeight: 1.6 }}>{text}</p>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

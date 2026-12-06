import { useCallback, useState } from "react";
import { fetchLogs } from "../api/client";
import { useFetch } from "../hooks/useFetch";

/* ── Event type badge ───────────────────────────────────────────────────── */
function EventBadge({ type }) {
  const map = {
    ENCRYPT:    "badge-info",
    DECRYPT:    "badge-success",
    KEY_ROTATE: "badge-warning",
    ERROR:      "badge-danger",
    HEALTH_CHECK: "badge-info",
  };
  return <span className={`badge ${map[type] || "badge-info"}`}>{type}</span>;
}

/* ── Status badge ───────────────────────────────────────────────────────── */
function StatusBadge({ status }) {
  return (
    <span className={`badge ${status === "success" ? "badge-success" : "badge-danger"}`}>
      {status}
    </span>
  );
}

/* ── Stats summary bar ──────────────────────────────────────────────────── */
function LogStats({ logs }) {
  const counts = logs.reduce((acc, l) => {
    acc[l.event_type] = (acc[l.event_type] || 0) + 1;
    return acc;
  }, {});

  const items = [
    { label: "Total",      value: logs.length,              color: "accent" },
    { label: "Encryptions", value: counts.ENCRYPT || 0,     color: "accent" },
    { label: "Decryptions", value: counts.DECRYPT || 0,     color: "success" },
    { label: "Rotations",   value: counts.KEY_ROTATE || 0,  color: "warning" },
    { label: "Errors",      value: (logs.filter(l => l.status === "error").length), color: "danger" },
  ];

  return (
    <div style={{ display: "flex", gap: "1rem", marginBottom: "1.5rem", flexWrap: "wrap" }}>
      {items.map(({ label, value, color }) => (
        <div key={label} className="card" style={{ flex: "1 1 120px", padding: "0.85rem 1rem" }}>
          <div className="card-title">{label}</div>
          <div style={{ fontSize: "1.5rem", fontWeight: 700, color: `var(--${color})`, fontFamily: "var(--font-mono)" }}>
            {value}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ── Filter bar ─────────────────────────────────────────────────────────── */
function FilterBar({ filter, setFilter }) {
  const types = ["ALL", "ENCRYPT", "DECRYPT", "KEY_ROTATE", "ERROR"];
  return (
    <div style={{ display: "flex", gap: "0.5rem", marginBottom: "1.25rem", flexWrap: "wrap" }}>
      {types.map(t => (
        <button
          key={t}
          className={`btn ${filter === t ? "btn-primary" : "btn-secondary"}`}
          style={{ fontSize: "0.8rem", padding: "0.3rem 0.85rem" }}
          onClick={() => setFilter(t)}
        >
          {t}
        </button>
      ))}
    </div>
  );
}

/* ── Main page ──────────────────────────────────────────────────────────── */
export default function SecurityLogs() {
  const { data: logs, loading, error, refetch } = useFetch(fetchLogs);
  const [filter, setFilter] = useState("ALL");
  const [limit, setLimit] = useState(100);

  const filtered = logs
    ? (filter === "ALL" ? logs : logs.filter(l => l.event_type === filter))
    : [];

  return (
    <div>
      <div className="page-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <h2>📋 Security Logs</h2>
          <p>Audit trail of all encryption, decryption and key rotation events</p>
        </div>
        <button className="btn btn-secondary" onClick={refetch} disabled={loading}>
          {loading ? <span className="spinner" /> : "↻"} Refresh
        </button>
      </div>

      {loading && <div className="loading-block"><span className="spinner" /> Loading logs…</div>}
      {error   && <div className="alert alert-error">✗ {error}</div>}

      {logs && (
        <>
          <LogStats logs={logs} />
          <FilterBar filter={filter} setFilter={setFilter} />

          {filtered.length === 0 ? (
            <div className="card" style={{ color: "var(--text-muted)", textAlign: "center", padding: "3rem" }}>
              No log entries match the selected filter.
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Event</th>
                    <th>Status</th>
                    <th>Record ID</th>
                    <th>Key Version</th>
                    <th>Details</th>
                    <th>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(log => (
                    <tr key={log.id}>
                      <td className="mono" style={{ color: "var(--text-muted)" }}>#{log.id}</td>
                      <td><EventBadge type={log.event_type} /></td>
                      <td><StatusBadge status={log.status} /></td>
                      <td className="mono">{log.record_id ?? "—"}</td>
                      <td>
                        {log.key_version
                          ? <span className="version-pill">{log.key_version}</span>
                          : <span style={{ color: "var(--text-muted)" }}>—</span>
                        }
                      </td>
                      <td style={{ maxWidth: 320, wordBreak: "break-word" }}>{log.details}</td>
                      <td style={{ whiteSpace: "nowrap", color: "var(--text-muted)", fontSize: "0.78rem" }}>
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div style={{ marginTop: "0.75rem", fontSize: "0.78rem", color: "var(--text-muted)" }}>
            Showing {filtered.length} of {logs.length} entries.
            Note: plaintext DEK values are never recorded in logs.
          </div>
        </>
      )}
    </div>
  );
}

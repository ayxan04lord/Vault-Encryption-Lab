import React, { useState, useCallback } from "react";
import { fetchRecords, fetchRecord, createRecord } from "../api/client";
import { useFetch } from "../hooks/useFetch";

/* ── Helpers ────────────────────────────────────────────────────────────── */
function fmtDate(iso) {
  return new Date(iso).toLocaleString();
}

/* ── Create form ────────────────────────────────────────────────────────── */
function CreateForm({ onCreated }) {
  const [title, setTitle] = useState("");
  const [raw, setRaw] = useState('{\n  "name": "Alice",\n  "grade": "A",\n  "score": 97\n}');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [err, setErr] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setErr(null);
    setResult(null);

    // Validate JSON before sending
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      setErr("Data field must be valid JSON.");
      return;
    }

    setSubmitting(true);
    try {
      // POST /records → Vault generates DEK → AES-256-GCM encrypts payload
      const res = await createRecord({ title, data: parsed });
      setResult(res);
      setTitle("");
      setRaw('{\n  "name": "Alice",\n  "grade": "A",\n  "score": 97\n}');
      onCreated(); // refresh the records list
    } catch (e) {
      setErr(e.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="card" style={{ marginBottom: "2rem" }}>
      <div className="section-title">Create Encrypted Record</div>

      {result && (
        <div className="alert alert-success">
          ✓ Record #{result.id} created — encrypted with key <strong>{result.key_version}</strong> using {result.algorithm}
        </div>
      )}
      {err && <div className="alert alert-error">✗ {err}</div>}

      <form onSubmit={handleSubmit}>
        <div className="form-group">
          <label className="form-label">Title</label>
          <input
            value={title}
            onChange={e => setTitle(e.target.value)}
            placeholder="e.g. Student grade record"
            required
          />
        </div>
        <div className="form-group">
          <label className="form-label">Data (JSON)</label>
          <textarea
            value={raw}
            onChange={e => setRaw(e.target.value)}
            className="mono"
            rows={6}
            required
          />
          <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "0.35rem" }}>
            This payload will be encrypted with AES-256-GCM using a Vault-generated DEK. The plaintext is never stored.
          </div>
        </div>
        <button className="btn btn-primary" type="submit" disabled={submitting}>
          {submitting ? <><span className="spinner" /> Encrypting…</> : "🔒 Encrypt & Store"}
        </button>
      </form>
    </div>
  );
}

/* ── Decrypted detail panel ─────────────────────────────────────────────── */
function DecryptPanel({ record }) {
  if (!record) return null;
  return (
    <div className="detail-panel">
      <div style={{ marginBottom: "0.75rem", display: "flex", alignItems: "center", gap: "0.5rem" }}>
        <span className="badge badge-success">Decrypted</span>
        <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
          Vault decrypted the DEK · AES-256-GCM decrypted the payload locally
        </span>
      </div>
      {Object.entries(record.decrypted_data).map(([k, v]) => (
        <div className="detail-row" key={k}>
          <span className="detail-key">{k}</span>
          <span className="detail-val">{String(v)}</span>
        </div>
      ))}
      <div className="detail-row">
        <span className="detail-key">Encrypted DEK (preview)</span>
        <span className="detail-val mono">{record.encrypted_dek_preview}</span>
      </div>
    </div>
  );
}

/* ── Records table ──────────────────────────────────────────────────────── */
export default function Records() {
  const { data: records, loading, error, refetch } = useFetch(fetchRecords);
  const [decrypting, setDecrypting] = useState(null); // id being decrypted
  const [decrypted, setDecrypted] = useState({});    // id → detail object
  const [decryptErr, setDecryptErr] = useState({});

  const handleDecrypt = useCallback(async (id) => {
    setDecrypting(id);
    setDecryptErr(prev => ({ ...prev, [id]: null }));
    try {
      // GET /records/{id} → backend fetches encrypted DEK from DB,
      // asks Vault to decrypt it, then decrypts payload with AES-256-GCM
      const detail = await fetchRecord(id);
      setDecrypted(prev => ({ ...prev, [id]: detail }));
    } catch (e) {
      setDecryptErr(prev => ({ ...prev, [id]: e.message }));
    } finally {
      setDecrypting(null);
    }
  }, []);

  return (
    <div>
      <div className="page-header">
        <h2>🗄 Records</h2>
        <p>Create records with envelope encryption and decrypt them on demand</p>
      </div>

      {/* Create form calls the backend encryption workflow */}
      <CreateForm onCreated={refetch} />

      {/* Records list */}
      <div className="section-title">Stored Records</div>

      {loading && <div className="loading-block"><span className="spinner" /> Loading records…</div>}
      {error   && <div className="alert alert-error">✗ {error}</div>}

      {records && records.length === 0 && (
        <div className="card" style={{ color: "var(--text-muted)", textAlign: "center", padding: "3rem" }}>
          No records yet. Create your first encrypted record above.
        </div>
      )}

      {records && records.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Key Version</th>
                <th>Algorithm</th>
                <th>Encrypted DEK (preview)</th>
                <th>Created</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {records.map(r => (
                <React.Fragment key={r.id}>
                  <tr>
                    <td className="mono">#{r.id}</td>
                    <td><span className="version-pill">{r.key_version}</span></td>
                    <td><span className="badge badge-info">{r.algorithm}</span></td>
                    <td className="mono" style={{ maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {r.encrypted_dek_preview}
                    </td>
                    <td>{fmtDate(r.created_at)}</td>
                    <td>
                      {decrypted[r.id] ? (
                        <button
                          className="btn btn-secondary"
                          style={{ fontSize: "0.8rem", padding: "0.3rem 0.75rem" }}
                          onClick={() => setDecrypted(prev => { const n = {...prev}; delete n[r.id]; return n; })}
                        >
                          Hide
                        </button>
                      ) : (
                        <button
                          className="btn btn-primary"
                          style={{ fontSize: "0.8rem", padding: "0.3rem 0.75rem" }}
                          onClick={() => handleDecrypt(r.id)}
                          disabled={decrypting === r.id}
                        >
                          {decrypting === r.id ? <span className="spinner" style={{ width: 12, height: 12 }} /> : "🔓 Decrypt"}
                        </button>
                      )}
                    </td>
                  </tr>
                  {/* Inline decrypt result row */}
                  {decryptErr[r.id] && (
                    <tr key={`err-${r.id}`}>
                      <td colSpan={6}>
                        <div className="alert alert-error" style={{ margin: 0 }}>✗ {decryptErr[r.id]}</div>
                      </td>
                    </tr>
                  )}
                  {decrypted[r.id] && (
                    <tr key={`dec-${r.id}`}>
                      <td colSpan={6}><DecryptPanel record={decrypted[r.id]} /></td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

import { Routes, Route, NavLink } from "react-router-dom";
import Dashboard from "./pages/Dashboard";
import Records from "./pages/Records";
import KeyManagement from "./pages/KeyManagement";
import SecurityLogs from "./pages/SecurityLogs";

const NAV = [
  { to: "/",        icon: "⬡", label: "Dashboard"      },
  { to: "/records", icon: "🗄", label: "Records"         },
  { to: "/keys",    icon: "🔑", label: "Key Management"  },
  { to: "/logs",    icon: "📋", label: "Security Logs"   },
];

export default function App() {
  return (
    <div className="app-shell">
      {/* ── Sidebar ──────────────────────────────────────────── */}
      <aside className="sidebar">
        <div className="sidebar-logo">
          <h1>Vault Encryption Lab</h1>
          <span>v1.0 · educational</span>
        </div>
        <nav>
          {NAV.map(({ to, icon, label }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={({ isActive }) => "nav-item" + (isActive ? " active" : "")}
            >
              <span className="nav-icon">{icon}</span>
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </aside>

      {/* ── Main content ─────────────────────────────────────── */}
      <main className="main-content">
        <Routes>
          <Route path="/"        element={<Dashboard />}    />
          <Route path="/records" element={<Records />}      />
          <Route path="/keys"    element={<KeyManagement />} />
          <Route path="/logs"    element={<SecurityLogs />} />
        </Routes>
      </main>
    </div>
  );
}

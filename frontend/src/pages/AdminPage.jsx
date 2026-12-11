import React, { useCallback, useEffect, useState, useMemo, useRef } from "react";
import { Routes, Route, NavLink, Navigate, Link, useNavigate, useLocation } from "react-router-dom";
import {
  Activity, Users, AlertTriangle, Settings, RefreshCw, Search,
  ChevronRight, X, FileText, CheckCircle, Clock, ShieldCheck,
  Database, Layout, Bell, LogOut, Terminal, Cpu, Download,
  Filter, MoreVertical, Shield, BellRing, Calendar, FlaskConical, Menu
} from "lucide-react";
import {
  PieChart, Pie, Cell, Tooltip, ResponsiveContainer
} from "recharts";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";
import { useNotification } from "../context/NotificationContext";
import PatientRegistry from "./PatientRegistry";
import EncounterQueue from "./admin/EncounterQueue";
import EncounterDetail from "./admin/EncounterDetail";
import ResearchMlWorkspace from "./research/ResearchMlWorkspace";
import {
  deriveAdminAlerts,
  deriveAdminSummaryCounts,
  deriveRiskDistribution,
  formatAuditLogsCsv,
  normalizeAdminModelEntry,
  normalizeRiskLevel,
} from "./admin/adminViewModel";
import { isResearchMlAuthorizedRole } from "../researchMl/researchMlViewModel";
import { useDialogAccessibility } from "../components/appointments/modalFocusTrap";
import "./admin.css";

function extractErrorMessage(err, fallback) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string" && detail.trim()) return detail;
  if (detail && typeof detail.message === "string" && detail.message.trim()) return detail.message;
  return err?.message || fallback;
}

const RiskBadge = ({ level }) => {
  const normalized = normalizeRiskLevel(level);
  const badgeClass =
    normalized === "High"
      ? "badge-risk-high"
      : normalized === "Moderate"
      ? "badge-risk-mid"
      : normalized === "Low"
      ? "badge-risk-low"
      : "bg-slate-100 text-slate-600";
  return <span className={`admin-badge ${badgeClass}`}>{normalized}</span>;
};

const PatientHistoryModal = ({ patient, onClose }) => {
  const dialogRef = useRef(null);
  const closeButtonRef = useRef(null);

  useDialogAccessibility({
    isOpen: Boolean(patient),
    dialogRef,
    initialFocusRef: closeButtonRef,
    onClose,
  });

  if (!patient) return null;
  const history = Array.isArray(patient.history) ? patient.history : [];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-patient-history-title"
        className="bg-white rounded-2xl shadow-xl max-w-2xl w-full p-6 border border-slate-200 max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-teal-700">
              Patient Screening History
            </p>
            <h2 id="admin-patient-history-title" className="text-lg font-black text-slate-900 mt-0.5">
              {patient.full_name || "Patient"} ({patient.email || `ID #${patient.id}`})
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Age: {patient.age || "Unspecified"} • Latest Risk: {normalizeRiskLevel(patient.latest_risk_level)} • Screenings: {history.length}
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close patient history"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mt-4 overflow-y-auto space-y-3 pr-1">
          {history.length === 0 ? (
            <div className="py-10 text-center text-slate-500 text-sm">
              No diagnostic screening records stored for this patient.
            </div>
          ) : (
            history.map((item, idx) => (
              <div key={`${item.type || "report"}-${item.id || idx}`} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black uppercase tracking-wider text-slate-700">
                    {item.type || "Assessment"} #{item.id || idx + 1}
                  </span>
                  <span className="text-slate-500 flex items-center gap-1">
                    <Clock size={12} />
                    {item.created_at ? new Date(item.created_at).toLocaleString() : "Timestamp unavailable"}
                  </span>
                </div>
                <p className="font-semibold text-slate-800">
                  Prediction:{" "}
                  {item.diabetes_prediction ||
                    item.heart_disease_prediction ||
                    item.hypertension_prediction ||
                    item.interpretation?.summary ||
                    "Recorded"}
                  {item.risk_level ? ` • Risk: ${normalizeRiskLevel(item.risk_level)}` : ""}
                </p>
              </div>
            ))
          )}
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

const AdminSidebar = ({ alertCount = null, mobileOpen = false, onClose = () => {} }) => {
  const { user, logout } = useAuth();
  const canManagePatients = ["admin", "hospital_admin"].includes((user?.role || "").toLowerCase());
  const canAccessResearchMl = isResearchMlAuthorizedRole(user?.role);

  const menuSections = [
    {
      label: "Core",
      items: [
        { name: "Overview", icon: <Layout size={18} />, path: "/admin" },
        { name: "Patient Directory", icon: <Users size={18} />, path: "/admin/patients" },
        ...(canManagePatients ? [{ name: "Patient Registry", icon: <Users size={18} />, path: "/admin/registry" }] : []),
        ...(canManagePatients ? [{ name: "Encounter Queue", icon: <Calendar size={18} />, path: "/admin/encounters" }] : []),
      ]
    },
    {
      label: "AI System",
      items: [
        { name: "Model Monitoring", icon: <Cpu size={18} />, path: "/admin/models" },
        ...(canAccessResearchMl ? [{ name: "Research ML", icon: <FlaskConical size={18} />, path: "/admin/research-ml" }] : []),
        {
          name: "Risk Alerts",
          icon: <BellRing size={18} />,
          path: "/admin/alerts",
          badge: typeof alertCount === "number" && alertCount > 0 ? alertCount : null,
        },
        { name: "Data Pipeline", icon: <Database size={18} />, path: "/admin/pipeline" },
      ]
    },
    {
      label: "Admin Control",
      items: [
        { name: "Audit Logs", icon: <Terminal size={18} />, path: "/admin/logs" },
        { name: "Settings", icon: <Settings size={18} />, path: "/admin/settings" },
      ]
    }
  ];

  return (
    <aside className={`admin-sidebar ${mobileOpen ? "open" : ""}`}>
      <div className="sidebar-header flex items-center justify-between gap-2">
        <div className="sidebar-logo">
          <div className="sidebar-logo-icon">
            <ShieldCheck size={20} />
          </div>
          <span className="sidebar-logo-text">Health Admin</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close navigation menu"
          className="md:hidden p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
        >
          <X size={18} />
        </button>
      </div>

      <nav className="sidebar-nav custom-scrollbar" aria-label="Administrator navigation">
        {menuSections.map((section, idx) => (
          <div key={idx} className="sidebar-section">
            <h4 className="sidebar-section-label">{section.label}</h4>
            {section.items.map((item, i) => (
              <NavLink
                key={i}
                to={item.path}
                onClick={onClose}
                end={item.path === "/admin"}
                className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
              >
                {item.icon}
                <span className="flex-1">{item.name}</span>
                {item.badge !== null && item.badge !== undefined && (
                  <span className="px-1.5 py-0.5 bg-rose-500 text-white text-[10px] font-black rounded-full">
                    {item.badge}
                  </span>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className="admin-user-profile">
          <Link to="/profile" onClick={onClose} className="flex items-center gap-3 flex-1 min-w-0 hover:opacity-80 transition-opacity">
            <div className="admin-avatar shrink-0">
              {user?.full_name?.charAt(0) || "A"}
            </div>
            <div className="admin-user-info flex-1 overflow-hidden">
              <p className="truncate font-bold text-slate-800">{user?.full_name || "Administrator"}</p>
              <span className="truncate text-slate-400 text-[11px] block">{user?.email || "Account active"}</span>
            </div>
          </Link>
          <Link
            to="/settings"
            onClick={onClose}
            aria-label="Account settings"
            title="Account Settings"
            className="p-1.5 text-slate-400 hover:text-teal-600 transition-colors"
          >
            <Settings size={15} />
          </Link>
          <button
            type="button"
            onClick={logout}
            aria-label="Sign out"
            title="Sign Out"
            className="p-1.5 text-slate-400 hover:text-rose-500 transition-colors"
          >
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </aside>
  );
};

const AdminOverview = ({ patients, summaryCounts, loading, loadError, fetchData, onInspectPatient }) => {
  const riskCounts = useMemo(() => deriveRiskDistribution(patients), [patients]);

  const cards = [
    {
      title: "Patients",
      value: summaryCounts.ready ? summaryCounts.totalPatients : "—",
      subtitle: summaryCounts.ready ? "Registered patient accounts" : loadError ? "Unavailable" : "Loading...",
      icon: <Users size={18} />,
      color: "#0F9D8A",
    },
    {
      title: "High Risk Patients",
      value: summaryCounts.ready ? summaryCounts.highRiskPatients : "—",
      subtitle: summaryCounts.ready ? `${riskCounts.highPct}% of patient cohort` : loadError ? "Unavailable" : "Loading...",
      icon: <AlertTriangle size={18} />,
      color: "#EF4444",
    },
    {
      title: "AI Screenings",
      value: summaryCounts.ready ? summaryCounts.totalScreenings : "—",
      subtitle: summaryCounts.ready ? "Total recorded assessments" : loadError ? "Unavailable" : "Loading...",
      icon: <FileText size={18} />,
      color: "#F59E0B",
    },
    {
      title: "Flagged Screenings",
      value: summaryCounts.ready ? summaryCounts.activeAlerts : "—",
      subtitle: summaryCounts.ready ? "Derived from stored positive/high risks" : loadError ? "Unavailable" : "Loading...",
      icon: <Activity size={18} />,
      color: "#6366F1",
    },
  ];

  const pieData = [
    { name: "High", value: riskCounts.high, color: "#EF4444" },
    { name: "Moderate", value: riskCounts.moderate, color: "#F59E0B" },
    { name: "Low", value: riskCounts.low, color: "#10B981" },
    ...(riskCounts.unspecified > 0 ? [{ name: "Unspecified", value: riskCounts.unspecified, color: "#94A3B8" }] : []),
  ];

  return (
    <div className="space-y-6">
      <div className="kpi-grid">
        {cards.map((m, i) => (
          <div key={i} className="admin-card kpi-card">
            <div className="flex justify-between items-start">
              <div className="kpi-icon-wrap" style={{ backgroundColor: `${m.color}15`, color: m.color }}>
                {m.icon}
              </div>
            </div>
            <p className="kpi-label">{m.title}</p>
            <h2 className="kpi-value">{m.value}</h2>
            <p className="text-[11px] font-medium text-slate-500 mt-1">{m.subtitle}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 xl:col-span-8">
          <div className="admin-card">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-black">Recent Patient Records</h3>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={fetchData}
                  disabled={loading}
                  aria-label="Refresh patient records"
                  className="p-2 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-50"
                >
                  <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
                </button>
              </div>
            </div>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Patient</th>
                    <th>Age</th>
                    <th>Risk Level</th>
                    <th>Last Screening</th>
                    <th>Assessments</th>
                    <th className="text-right">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {patients.slice(0, 5).map((p) => (
                    <tr key={p.id || p.email}>
                      <td>
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 bg-slate-100 rounded-lg flex items-center justify-center font-bold text-xs text-slate-500">
                            {p.full_name?.charAt(0) || "P"}
                          </div>
                          <div>
                            <p className="m-0 text-sm font-bold">{p.full_name}</p>
                            <p className="m-0 text-[10px] text-slate-400">{p.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="text-sm font-bold text-slate-600">{p.age || "—"}</td>
                      <td>
                        <RiskBadge level={p.latest_risk_level} />
                      </td>
                      <td className="text-xs font-bold text-slate-500">
                        {p.history?.[0]?.created_at ? new Date(p.history[0].created_at).toLocaleDateString() : "None recorded"}
                      </td>
                      <td className="text-xs font-bold text-slate-600">
                        {p.total_assessments || 0}
                      </td>
                      <td className="text-right">
                        <button
                          type="button"
                          onClick={() => onInspectPatient(p)}
                          aria-label={`Inspect screening history for ${p.full_name || "patient"}`}
                          className="text-slate-400 hover:text-teal-600 transition-colors p-1 rounded-lg hover:bg-slate-100"
                        >
                          <ChevronRight size={18} />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!loading && patients.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                        {loadError ? "Patient records could not be loaded." : "No patient screening records found."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="col-span-12 xl:col-span-4">
          <div className="admin-card h-full">
            <h3 className="text-lg font-black mb-6">Risk Distribution</h3>
            {riskCounts.total === 0 ? (
              <div className="py-16 text-center text-sm text-slate-500">
                {loadError ? "Risk distribution unavailable while data load failed." : "No patient records available to summarize."}
              </div>
            ) : (
              <>
                <div className="h-[250px] w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%" debounce={50}>
                    <PieChart>
                      <Pie
                        data={pieData}
                        cx="50%" cy="50%" innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value"
                      >
                        {pieData.map((slice) => <Cell key={slice.name} fill={slice.color} />)}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-3 mt-4">
                  <div className="flex justify-between items-center text-sm">
                    <span className="flex items-center gap-2"><span className="w-2 h-2 bg-emerald-500 rounded-full" /> Low Risk</span>
                    <span className="font-bold">{riskCounts.lowPct}% ({riskCounts.low})</span>
                  </div>
                  <div className="flex justify-between items-center text-sm">
                    <span className="flex items-center gap-2"><span className="w-2 h-2 bg-amber-500 rounded-full" /> Moderate Risk</span>
                    <span className="font-bold">{riskCounts.modPct}% ({riskCounts.moderate})</span>
                  </div>
                  <div className="flex justify-between items-center text-sm">
                    <span className="flex items-center gap-2"><span className="w-2 h-2 bg-rose-500 rounded-full" /> High Risk</span>
                    <span className="font-bold">{riskCounts.highPct}% ({riskCounts.high})</span>
                  </div>
                  {riskCounts.unspecified > 0 && (
                    <div className="flex justify-between items-center text-sm">
                      <span className="flex items-center gap-2"><span className="w-2 h-2 bg-slate-400 rounded-full" /> Unspecified</span>
                      <span className="font-bold">{riskCounts.unspecifiedPct}% ({riskCounts.unspecified})</span>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const PatientDirectory = ({ patients, loading, loadError, onInspectPatient }) => {
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");

  const filtered = patients.filter(p => {
    const query = search.toLowerCase();
    const matchesSearch =
      !query ||
      p.full_name?.toLowerCase().includes(query) ||
      p.email?.toLowerCase().includes(query);
    const matchesFilter = filter === "All" || normalizeRiskLevel(p.latest_risk_level) === filter;
    return matchesSearch && matchesFilter;
  });

  return (
    <div className="space-y-6">
      <div className="admin-card">
        <div className="flex flex-col md:flex-row justify-between items-center gap-4 mb-6">
          <div className="relative w-full md:w-96">
            <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by name or email..."
              aria-label="Search patient directory"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 pl-10 pr-4 text-sm focus:outline-none focus:border-teal-500 transition-all"
            />
          </div>
          <div className="flex items-center gap-3 w-full md:w-auto">
            <Filter size={18} className="text-slate-400" />
            <select
              aria-label="Filter by risk level"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="bg-white border border-slate-200 rounded-xl px-4 py-2 text-sm font-bold text-slate-700 outline-none focus:border-teal-500"
            >
              <option value="All">All Risk Levels</option>
              <option value="High">High Risk</option>
              <option value="Moderate">Moderate Risk</option>
              <option value="Low">Low Risk</option>
              <option value="Unspecified">Unspecified</option>
            </select>
          </div>
        </div>

        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Patient Profile</th>
                <th>Age</th>
                <th>Condition Context</th>
                <th>Risk Stratification</th>
                <th>Diagnostic History</th>
                <th className="text-right">History</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id || p.email}>
                  <td>
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-slate-100 rounded-xl flex items-center justify-center font-bold text-slate-500">
                        {p.full_name?.charAt(0) || "P"}
                      </div>
                      <div>
                        <p className="m-0 text-sm font-bold text-slate-800">{p.full_name}</p>
                        <p className="m-0 text-[11px] text-slate-400">{p.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="text-sm font-bold text-slate-600">{p.age || "—"}</td>
                  <td>
                    <div className="flex gap-1 flex-wrap">
                      {p.has_diabetes && <span className="px-2 py-0.5 bg-blue-50 text-blue-600 rounded text-[9px] font-black uppercase">Diabetes</span>}
                      {p.has_heart && <span className="px-2 py-0.5 bg-rose-50 text-rose-600 rounded text-[9px] font-black uppercase">Cardiac</span>}
                      {p.has_hypertension && <span className="px-2 py-0.5 bg-amber-50 text-amber-600 rounded text-[9px] font-black uppercase">Hypertension</span>}
                      {!p.has_diabetes && !p.has_heart && !p.has_hypertension && <span className="text-xs text-slate-400">None flagged</span>}
                    </div>
                  </td>
                  <td>
                    <RiskBadge level={p.latest_risk_level} />
                  </td>
                  <td className="text-xs font-bold text-slate-500">
                    {p.total_assessments || 0} Total Screenings
                  </td>
                  <td className="text-right">
                    <button
                      type="button"
                      onClick={() => onInspectPatient(p)}
                      aria-label={`View screening history for ${p.full_name || "patient"}`}
                      className="p-2 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-teal-700 transition-colors"
                    >
                      <MoreVertical size={18} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <div className="py-20 text-center text-slate-400">
              <Search size={48} className="mx-auto opacity-20 mb-4" />
              <p className="font-bold">
                {loading
                  ? "Loading patient directory..."
                  : loadError
                  ? "Patient directory unavailable due to load error."
                  : "No patient records match your criteria."}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const ModelMonitoring = ({ canAccessResearchMl = false }) => {
  const [models, setModels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadModels = useCallback(() => {
    return api.get("/admin/models")
      .then(res => {
        setModels(Array.isArray(res.data?.models) ? res.data.models : []);
        setError("");
      })
      .catch(err => {
        setModels([]);
        setError(extractErrorMessage(err, "Unable to load model metadata from /admin/models."));
      })
      .finally(() => setLoading(false));
  }, []);

  const fetchModels = useCallback(() => {
    setLoading(true);
    setError("");
    loadModels();
  }, [loadModels]);

  useEffect(() => {
    let active = true;
    api.get("/admin/models")
      .then(res => {
        if (!active) return;
        setModels(Array.isArray(res.data?.models) ? res.data.models : []);
        setError("");
      })
      .catch(err => {
        if (!active) return;
        setModels([]);
        setError(extractErrorMessage(err, "Unable to load model metadata from /admin/models."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={fetchModels} className="font-bold underline">Retry</button>
        </div>
      )}

      {loading ? (
        <div className="admin-card py-12 text-center text-sm text-slate-500">Loading model evaluation status...</div>
      ) : models.length === 0 && !error ? (
        <div className="admin-card py-12 text-center text-sm text-slate-500">No registered model metadata returned by server.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {models.map((rawModel, i) => {
            const model = normalizeAdminModelEntry(rawModel);
            return (
              <div key={model.model_slug || model.name || i} className="admin-card">
                <div className="flex justify-between items-start gap-2 mb-6">
                  <div>
                    <h3 className="text-lg font-black text-slate-800">{model.name}</h3>
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {model.validation_status && (
                        <span className="inline-block px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                          {model.validation_status === "internal_holdout_only_not_clinically_validated"
                            ? "Research-Only • Internal Holdout • Not Clinically Validated"
                            : model.validation_status === "clinical_validation_unavailable"
                            ? "Clinical Validation Unavailable"
                            : model.validation_status}
                        </span>
                      )}
                      {model.artifactVerified !== null && (
                        <span className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold ${model.artifactVerified ? "bg-teal-50 border-teal-200 text-teal-800" : "bg-slate-100 border-slate-200 text-slate-600"}`}>
                          {model.artifactVerified ? "Artifacts Verified" : "Artifacts Unverified"}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 font-bold uppercase tracking-widest mt-1.5">
                      Algorithm: {model.algorithm || "Unspecified"}
                      {model.model_version ? ` • v${model.model_version}` : ""}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Last trained: {model.lastTrained || "Unavailable"}
                      {typeof model.test_sample_count === "number" ? ` • Holdout n=${model.test_sample_count}` : ""}
                    </p>
                    {model.inferenceStatus && (
                      <p className="text-[11px] text-slate-500 mt-1">
                        Inference state: <code className="font-mono font-semibold text-slate-700">{model.inferenceStatus}</code>
                        {!model.inferenceEnabled && " (metadata does not enable inference)"}
                      </p>
                    )}
                    {model.dataset_provenance?.name && (
                      <p className="text-[11px] text-slate-500 mt-1">
                        Dataset: {model.dataset_provenance.name}
                        {typeof model.dataset_provenance.samples_total === "number"
                          ? ` (n=${model.dataset_provenance.samples_total})`
                          : ""}
                      </p>
                    )}
                  </div>
                  <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase border shrink-0 ${model.statusBadgeClass}`}>
                    {model.status}
                  </span>
                </div>

                <div className="space-y-6">
                  <div>
                    <div className="flex justify-between items-end mb-2">
                      <span className="text-xs font-black text-slate-400 uppercase">Held-Out Accuracy</span>
                      <span className="text-xl font-black text-slate-800">
                        {typeof model.accuracy === "number" ? `${model.accuracy}%` : "Unavailable"}
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${typeof model.accuracy === "number" ? Math.max(0, Math.min(100, model.accuracy)) : 0}%`,
                          backgroundColor: model.color || "#0F9D8A",
                        }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                      <span className="block text-[9px] font-black text-slate-400 uppercase mb-1">Precision</span>
                      <span className="text-xs font-bold text-slate-700">
                        {typeof model.precision === "number" ? `${model.precision}%` : "—"}
                      </span>
                    </div>
                    <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                      <span className="block text-[9px] font-black text-slate-400 uppercase mb-1">Recall</span>
                      <span className="text-xs font-bold text-slate-700">
                        {typeof model.recall === "number" ? `${model.recall}%` : "—"}
                      </span>
                    </div>
                    <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                      <span className="block text-[9px] font-black text-slate-400 uppercase mb-1">AUC-ROC</span>
                      <span className="text-xs font-bold text-slate-700">
                        {typeof model.auc_roc === "number" ? `${model.auc_roc}%` : "—"}
                      </span>
                    </div>
                  </div>

                  {(typeof model.f1_score === "number" ||
                    typeof model.brier_score === "number" ||
                    typeof model.ece10Bin === "number" ||
                    typeof model.specificityPct === "number") && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                      <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                        <span className="block text-[9px] font-black text-slate-400 uppercase mb-1">F1 Score</span>
                        <span className="text-xs font-bold text-slate-700">
                          {typeof model.f1_score === "number" ? `${model.f1_score}%` : "—"}
                        </span>
                      </div>
                      <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                        <span className="block text-[9px] font-black text-slate-400 uppercase mb-1">Specificity</span>
                        <span className="text-xs font-bold text-slate-700">
                          {typeof model.specificityPct === "number" ? `${model.specificityPct}%` : "—"}
                        </span>
                      </div>
                      <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                        <span className="block text-[9px] font-black text-slate-400 uppercase mb-1">Brier Score</span>
                        <span className="text-xs font-bold text-slate-700">
                          {typeof model.brier_score === "number" ? model.brier_score : "—"}
                        </span>
                      </div>
                      <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                        <span className="block text-[9px] font-black text-slate-400 uppercase mb-1">10-Bin ECE</span>
                        <span className="text-xs font-bold text-slate-700">
                          {typeof model.ece10Bin === "number" ? model.ece10Bin : "—"}
                        </span>
                      </div>
                    </div>
                  )}

                  {Array.isArray(model.limitations) && model.limitations.length > 0 && (
                    <ul className="text-[11px] text-slate-600 space-y-1 bg-amber-50/50 border border-amber-200/70 rounded-xl p-3">
                      {model.limitations.map((lim) => (
                        <li key={lim}>• {lim}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="admin-card bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-black text-slate-800 mb-1">Real-Time Inference Latency Telemetry</h3>
          <p className="text-xs text-slate-600">
            Live inference latency telemetry is not collected by the backend. When populated from SHA-256 verified artifacts, metrics reflect retrospective internal holdout splits only. No clinical model capability is implied by these cards.
          </p>
        </div>
        {canAccessResearchMl && (
          <Link
            to="/admin/research-ml"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F9D8A] hover:bg-teal-700 text-white text-xs font-bold shrink-0 self-start sm:self-center"
          >
            <FlaskConical size={15} />
            <span>Open Research ML Workspace</span>
          </Link>
        )}
      </div>
    </div>
  );
};

const RiskAlertsCenter = ({ patients = [], loading, loadError, canManagePatients, onInspectPatient }) => {
  const navigate = useNavigate();
  const alerts = useMemo(() => deriveAdminAlerts(patients), [patients]);

  const patientById = useMemo(() => {
    const map = new Map();
    for (const p of patients) {
      if (p?.id !== undefined) map.set(p.id, p);
    }
    return map;
  }, [patients]);

  return (
    <div className="space-y-6">
      <div className="admin-card">
        <div className="flex justify-between items-center mb-8">
          <h3 className="text-lg font-black">Stored Screening Risk Alerts</h3>
          <span className="px-4 py-1.5 bg-rose-50 text-rose-600 rounded-full text-xs font-black uppercase tracking-widest">
            {loadError ? "Unavailable" : `${alerts.length} Flagged`}
          </span>
        </div>

        <div className="space-y-4">
          {alerts.map((alert) => (
            <div
              key={alert.id}
              className={`p-5 rounded-2xl border flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6 ${
                alert.severity === "Critical"
                  ? "bg-rose-50/50 border-rose-100"
                  : alert.severity === "High"
                  ? "bg-amber-50/50 border-amber-100"
                  : "bg-slate-50 border-slate-100"
              }`}
            >
              <div
                className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                  alert.severity === "Critical"
                    ? "bg-rose-100 text-rose-600"
                    : alert.severity === "High"
                    ? "bg-amber-100 text-amber-600"
                    : "bg-slate-200 text-slate-500"
                }`}
              >
                <AlertTriangle size={24} />
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-3 mb-1">
                  <h4 className="text-sm font-black text-slate-800">{alert.patient}</h4>
                  <span
                    className={`px-2 py-0.5 rounded text-[9px] font-black uppercase ${
                      alert.severity === "Critical"
                        ? "bg-rose-600 text-white"
                        : alert.severity === "High"
                        ? "bg-amber-500 text-white"
                        : "bg-slate-500 text-white"
                    }`}
                  >
                    {alert.severity}
                  </span>
                </div>
                <p className="text-xs font-bold text-slate-500">{alert.condition}</p>
              </div>
              <div className="flex flex-col sm:items-end gap-2">
                <p className="text-[10px] font-black text-slate-400 uppercase">
                  {alert.recordedAt ? new Date(alert.recordedAt).toLocaleDateString() : "Date unavailable"}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onInspectPatient(patientById.get(alert.patientId) || null)}
                    className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                  >
                    Inspect Record
                  </button>
                  {canManagePatients && (
                    <button
                      type="button"
                      onClick={() => navigate("/admin/encounters")}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase ${
                        alert.severity === "Critical"
                          ? "bg-rose-600 text-white hover:bg-rose-700"
                          : "bg-slate-900 text-white hover:bg-slate-800"
                      }`}
                    >
                      Encounter Queue
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
          {alerts.length === 0 && (
            <div className="py-12 text-center text-slate-400 font-bold">
              <CheckCircle size={36} className="mx-auto text-emerald-400 mb-2" />
              <p>
                {loading
                  ? "Loading patient alerts..."
                  : loadError
                  ? "Alerts could not be derived because patient data failed to load."
                  : "No high-risk patient alerts flagged in stored screenings."}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const DataPipeline = () => (
  <div className="space-y-6">
    <div className="admin-card space-y-3">
      <div className="flex items-center gap-2 text-amber-700">
        <Database size={20} />
        <h3 className="text-lg font-black text-slate-900">Pipeline & Infrastructure Telemetry Unavailable</h3>
      </div>
      <p className="text-sm text-slate-600 leading-relaxed">
        Live data-pipeline throughput, worker latency, and storage utilization endpoints are not configured in the backend. Previously mocked telemetry metrics and placeholder storage capacities have been removed so operational status is not misreported.
      </p>
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
        To monitor actual platform activity today, review verified screening records in <strong>Patient Directory</strong> or system events in <strong>Audit Logs</strong>.
      </div>
    </div>
  </div>
);

const AuditLogs = () => {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchLogs = useCallback(() => {
    setLoading(true);
    setError("");
    api.get("/admin/logs")
      .then(res => setLogs(Array.isArray(res.data?.logs) ? res.data.logs : []))
      .catch(err => {
        setLogs([]);
        setError(extractErrorMessage(err, "Unable to load audit logs from /admin/logs."));
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    let active = true;
    api.get("/admin/logs")
      .then(res => {
        if (!active) return;
        setLogs(Array.isArray(res.data?.logs) ? res.data.logs : []);
        setError("");
      })
      .catch(err => {
        if (!active) return;
        setLogs([]);
        setError(extractErrorMessage(err, "Unable to load audit logs from /admin/logs."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const handleExportCsv = () => {
    if (!logs.length) return;
    const csv = formatAuditLogsCsv(logs);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `medinexus-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={fetchLogs} className="font-bold underline">Retry</button>
        </div>
      )}

      <div className="admin-card">
        <div className="flex justify-between items-center mb-6">
          <h3 className="text-lg font-black">System Audit Trail</h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={fetchLogs}
              disabled={loading}
              aria-label="Refresh audit logs"
              className="p-2 bg-slate-50 hover:bg-slate-100 rounded-xl text-slate-600 disabled:opacity-50"
            >
              <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={loading || logs.length === 0}
              className="flex items-center gap-2 px-4 py-2 bg-slate-50 hover:bg-slate-100 rounded-xl text-xs font-black uppercase transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download size={14} /> Export CSV
            </button>
          </div>
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Operator</th>
                <th>Action Description</th>
                <th>Timestamp</th>
                <th>Integrity Status</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log, i) => (
                <tr key={i}>
                  <td>
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 bg-slate-800 rounded flex items-center justify-center text-[10px] font-black text-white">
                        {(log.user || "A").charAt(0)}
                      </div>
                      <span className="text-sm font-bold text-slate-700">{log.user || "System"}</span>
                    </div>
                  </td>
                  <td className="text-sm font-bold text-slate-600">{log.action}</td>
                  <td className="text-xs font-bold text-slate-400">{log.time}</td>
                  <td>
                    <span className="text-[10px] font-black text-emerald-600 uppercase tracking-widest flex items-center gap-1.5">
                      <CheckCircle size={12} /> {log.status}
                    </span>
                  </td>
                </tr>
              ))}
              {logs.length === 0 && !loading && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-400 font-bold">
                    {error ? "Audit logs unavailable." : "No audit logs recorded yet."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

const GlobalSettings = () => (
  <div className="max-w-3xl space-y-4">
    <div className="admin-card">
      <div className="flex items-center gap-2 mb-3 text-amber-700">
        <Shield size={18} />
        <h3 className="text-lg font-black text-slate-900">System Configuration Unavailable</h3>
      </div>
      <p className="text-xs text-slate-600 leading-relaxed mb-6">
        Backend administrative settings endpoints are not currently available, so global runtime flags cannot be modified or persisted from the UI.
      </p>
      <div className="space-y-6 opacity-60">
        {[
          { title: "Critical AI Alerting", desc: "Notify medical supervisors on High-Risk detection" },
          { title: "Real-Time Data Refresh", desc: "Scheduled background dashboard synchronization" },
          { title: "Maintenance Mode", desc: "Restrict diagnostic ingestion during system updates" },
        ].map((item) => (
          <div key={item.title} className="flex items-center justify-between pb-4 border-b border-slate-100 last:border-b-0 last:pb-0">
            <div>
              <h4 className="text-sm font-black text-slate-800">{item.title}</h4>
              <p className="text-xs text-slate-500 font-medium mt-0.5">{item.desc}</p>
            </div>
            <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-500 text-[10px] font-black uppercase">
              Server Managed
            </span>
          </div>
        ))}
      </div>
    </div>
  </div>
);

const AdminPage = () => {
  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [inspectedPatient, setInspectedPatient] = useState(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const { showNotification } = useNotification();
  const { user } = useAuth();
  const canManagePatients = ["admin", "hospital_admin"].includes((user?.role || "").toLowerCase());
  const canAccessResearchMl = isResearchMlAuthorizedRole(user?.role);
  const location = useLocation();
  const navigate = useNavigate();

  const fetchData = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const response = await api.get("/reports/admin");
      if (!Array.isArray(response.data?.patients)) {
        throw new Error("The patient directory returned an invalid response.");
      }
      setPatients(response.data.patients);
      showNotification("Clinical Data Synchronized", "success");
    } catch (err) {
      setLoadError(extractErrorMessage(err, "Unable to load the patient directory."));
      showNotification("Sync Failed", "error");
    } finally {
      setLoading(false);
    }
  }, [showNotification]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const summaryCounts = useMemo(
    () => deriveAdminSummaryCounts(patients, { loading, error: loadError }),
    [patients, loading, loadError]
  );

  const pageTitle = useMemo(() => {
    const path = location.pathname;
    if (path === "/admin" || path === "/admin/dashboard") return "System Overview";
    if (path.includes("registry")) return "Patient Registry";
    if (path.includes("encounters")) return "Encounter Queue";
    if (path.includes("patients")) return "Patient Intelligence Directory";
    if (path.includes("models")) return "AI Model Monitoring";
    if (path.includes("research-ml")) return "Research ML Workspace";
    if (path.includes("alerts")) return "Risk Alerts Center";
    if (path.includes("pipeline")) return "Data Pipeline Architecture";
    if (path.includes("logs")) return "System Audit Logs";
    if (path.includes("settings")) return "Global Settings";
    return "Admin Control Center";
  }, [location]);

  return (
    <div className="admin-layout">
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-40 md:hidden"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}
      <AdminSidebar
        alertCount={summaryCounts.ready ? summaryCounts.activeAlerts : null}
        mobileOpen={mobileSidebarOpen}
        onClose={() => setMobileSidebarOpen(false)}
      />

      <main className="admin-main">
        <header className="command-bar">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen((open) => !open)}
              aria-label="Toggle administrator navigation"
              className="md:hidden p-2 text-slate-600 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
            >
              <Menu size={20} />
            </button>
            <div className="command-title min-w-0">
              <h1 className="truncate">{pageTitle}</h1>
              <p className="truncate">MediNexus Administration Console</p>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => navigate("/admin/alerts")}
              aria-label={summaryCounts.ready ? `View ${summaryCounts.activeAlerts} flagged risk alerts` : "View clinical risk alerts"}
              className="relative cursor-pointer text-slate-500 hover:text-teal-600 transition-colors p-1.5 rounded-lg hover:bg-slate-100"
            >
              <Bell size={20} />
              {summaryCounts.ready && summaryCounts.activeAlerts > 0 && (
                <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 bg-rose-500 text-white text-[9px] font-black flex items-center justify-center rounded-full border-2 border-white">
                  {summaryCounts.activeAlerts}
                </span>
              )}
            </button>
          </div>
        </header>

        <div className="admin-content-wrap custom-scrollbar">
          {loadError && (
            <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
              Patient data could not be loaded: {loadError}
              <button type="button" onClick={fetchData} className="ml-2 font-bold underline">
                Retry
              </button>
            </div>
          )}
          <Routes>
            <Route path="/" element={<AdminOverview patients={patients} summaryCounts={summaryCounts} loading={loading} loadError={loadError} fetchData={fetchData} onInspectPatient={setInspectedPatient} />} />
            <Route path="/dashboard" element={<AdminOverview patients={patients} summaryCounts={summaryCounts} loading={loading} loadError={loadError} fetchData={fetchData} onInspectPatient={setInspectedPatient} />} />
            <Route path="/patients" element={<PatientDirectory patients={patients} loading={loading} loadError={loadError} onInspectPatient={setInspectedPatient} />} />
            <Route path="/registry" element={canManagePatients ? <PatientRegistry /> : <Navigate to="/admin" replace />} />
            <Route path="/encounters" element={canManagePatients ? <EncounterQueue /> : <Navigate to="/admin" replace />} />
            <Route path="/encounters/:encounterId" element={canManagePatients ? <EncounterDetail /> : <Navigate to="/admin" replace />} />
            <Route path="/models" element={<ModelMonitoring canAccessResearchMl={canAccessResearchMl} />} />
            <Route path="/research-ml" element={canAccessResearchMl ? <ResearchMlWorkspace /> : <Navigate to="/admin" replace />} />
            <Route
              path="/alerts"
              element={
                <RiskAlertsCenter
                  patients={patients}
                  loading={loading}
                  loadError={loadError}
                  canManagePatients={canManagePatients}
                  onInspectPatient={setInspectedPatient}
                />
              }
            />
            <Route path="/pipeline" element={<DataPipeline />} />
            <Route path="/logs" element={<AuditLogs />} />
            <Route path="/settings" element={<GlobalSettings />} />
          </Routes>
        </div>
      </main>

      <PatientHistoryModal patient={inspectedPatient} onClose={() => setInspectedPatient(null)} />
    </div>
  );
};

class AdminPageErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error("Administrator page failed to render", error);
  }

  render() {
    if (this.state.failed) {
      return (
        <div role="alert" className="min-h-screen bg-slate-50 p-8 text-slate-800">
          <h1 className="text-xl font-bold">The administrator page could not be displayed.</h1>
          <p className="mt-2 text-sm">Please retry. If the problem continues, contact support.</p>
          <button type="button" onClick={() => window.location.reload()} className="mt-4 rounded-lg bg-teal-700 px-4 py-2 text-sm font-bold text-white">
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function AdminPageWithBoundary() {
  return (
    <AdminPageErrorBoundary>
      <AdminPage />
    </AdminPageErrorBoundary>
  );
}

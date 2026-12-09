import React from 'react';
import {
  Bell, Shield, AlertCircle,
  KeyRound, Globe
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

const SettingsPage = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-[#F6F9FB] p-6 lg:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Page Header */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#0F9D8A] bg-teal-50 px-2.5 py-0.5 rounded">
                Account & Security
              </span>
              <span className="text-xs text-slate-400 font-medium">• Portal Configurations</span>
            </div>
            <h1 className="text-xl font-bold text-slate-900 mt-1">Portal Settings & Security</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Manage account security and review platform preference availability.
            </p>
          </div>
        </div>

        <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertCircle size={16} className="shrink-0 mt-0.5 text-amber-700" />
          <div>
            <p className="font-bold">Notification, Unit, and Consent Persistence Unavailable</p>
            <p className="mt-0.5 text-amber-800">
              Server endpoints for notification channels, measurement units, and research consent preferences are not configured yet. Controls below are read-only so unpersisted changes are not falsely shown as saved. Password reset remains active.
            </p>
          </div>
        </div>

        <div className="space-y-6">
          {/* Section 1: Clinical Notifications (Read-Only / Unavailable) */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4 opacity-65">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Bell size={18} className="text-[#0F9D8A]" />
              <div>
                <h2 className="text-sm font-bold text-slate-900 uppercase tracking-tight">
                  Clinical Notifications (Unavailable)
                </h2>
                <p className="text-xs text-slate-500">Notification delivery preferences are managed by backend policy.</p>
              </div>
            </div>

            <div className="divide-y divide-slate-100 space-y-1">
              {[
                { label: 'Diagnostic Report Readiness Alerts', desc: 'In-app and configured alerts when a diagnostic report is updated.' },
                { label: 'Appointment Reminders', desc: 'Reminders prior to scheduled consultations.' },
                { label: 'Abnormal Flag Alerts', desc: 'High-priority notifications for flagged screening panels.' },
              ].map((item) => (
                <label key={item.label} className="flex items-center justify-between py-3 cursor-not-allowed">
                  <div>
                    <span className="text-xs font-bold text-slate-800 block">{item.label}</span>
                    <span className="text-[11px] text-slate-400">{item.desc}</span>
                  </div>
                  <input
                    type="checkbox"
                    disabled
                    checked={false}
                    readOnly
                    className="w-4 h-4 rounded text-slate-300 border-slate-300 cursor-not-allowed"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Section 2: Clinical Units & Conventions (Read-Only) */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4 opacity-65">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Globe size={18} className="text-[#0F9D8A]" />
              <div>
                <h2 className="text-sm font-bold text-slate-900 uppercase tracking-tight">
                  Clinical Units & Measurement Conventions (Fixed Standard)
                </h2>
                <p className="text-xs text-slate-500">Diagnostic values render in the units supplied by clinical APIs.</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5">Blood Glucose Convention</label>
                <select
                  disabled
                  value="mg/dL"
                  className="w-full p-2.5 bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold text-slate-600 cursor-not-allowed"
                >
                  <option value="mg/dL">API-supplied unit (default mg/dL)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5">Weight / Mass Convention</label>
                <select
                  disabled
                  value="kg"
                  className="w-full p-2.5 bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold text-slate-600 cursor-not-allowed"
                >
                  <option value="kg">Kilograms (kg)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Section 3: Privacy & Hospital Data Sharing (Read-Only) */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4 opacity-65">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Shield size={18} className="text-[#0F9D8A]" />
              <div>
                <h2 className="text-sm font-bold text-slate-900 uppercase tracking-tight">
                  Medical Record Privacy & Clinician Access (Unavailable)
                </h2>
                <p className="text-xs text-slate-500">Access permissions are enforced server-side by encounter/relationship policy.</p>
              </div>
            </div>

            <div className="divide-y divide-slate-100 space-y-1">
              <label className="flex items-center justify-between py-3 cursor-not-allowed">
                <div>
                  <span className="text-xs font-bold text-slate-800 block">Attending Physician EHR Access</span>
                  <span className="text-[11px] text-slate-400">Enforced server-side during active clinical care and assigned visits.</span>
                </div>
                <input type="checkbox" disabled checked readOnly className="w-4 h-4 rounded border-slate-300 cursor-not-allowed" />
              </label>

              <label className="flex items-center justify-between py-3 cursor-not-allowed">
                <div>
                  <span className="text-xs font-bold text-slate-800 block">De-Identified Clinical Research</span>
                  <span className="text-[11px] text-slate-400">Opt-in research consent storage is not configured.</span>
                </div>
                <input type="checkbox" disabled checked={false} readOnly className="w-4 h-4 rounded border-slate-300 cursor-not-allowed" />
              </label>
            </div>
          </div>

          {/* Section 4: Authentication & Security (Active) */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <KeyRound size={18} className="text-[#0F9D8A]" />
              <div>
                <h2 className="text-sm font-bold text-slate-900 uppercase tracking-tight">
                  Account Security
                </h2>
                <p className="text-xs text-slate-500">Manage credentials and authentication parameters.</p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div>
                <span className="font-bold text-slate-800 block">Portal Password</span>
                <span className="text-slate-400">Password reset OTP verification via registered account flow.</span>
              </div>
              <button
                type="button"
                onClick={() => navigate('/forgot-password')}
                className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg transition-colors shrink-0"
              >
                Change Password
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SettingsPage;

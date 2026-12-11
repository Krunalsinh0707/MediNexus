import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity, Heart, Zap, AlertTriangle,
  CheckCircle, Clock, RefreshCw, Eye, ShieldCheck, Info, X, Download
} from 'lucide-react';
import {
  Chart as ChartJS, CategoryScale, LinearScale, PointElement,
  LineElement, Title, Tooltip as ChartTooltip, Filler, Legend as ChartLegend, ArcElement,
} from 'chart.js';
import { Doughnut } from 'react-chartjs-2';
import { 
  XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, 
  ResponsiveContainer, Area, AreaChart, Legend as RechartsLegend 
} from 'recharts';

import MetricCard from '../components/MetricCard';
import { useDashboard } from '../hooks/useDashboard';
import { useLayout } from '../context/LayoutContext';
import ClinicalHeader from '../components/ClinicalHeader';
import { deriveDashboardDisplay } from './clinicalDashboardViewModel';
import { useDialogAccessibility } from '../components/appointments/modalFocusTrap';

const MotionDiv = motion.div;

ChartJS.register(
  CategoryScale, LinearScale, PointElement, LineElement,
  Title, ChartTooltip, Filler, ChartLegend, ArcElement
);

const Dashboard = () => {
  const { vitals, healthScore, chartData, telemetry, riskData, insights, loading, error, partialError, lastUpdated, refetch } = useDashboard();
  const { toggleSidebar } = useLayout();
  const [timeRange, setTimeRange] = useState('Day');
  const [searchQuery, setSearchQuery] = useState('');
  const [inspectedRecord, setInspectedRecord] = useState(null);
  const recordDialogRef = useRef(null);

  useDialogAccessibility({
    isOpen: Boolean(inspectedRecord),
    dialogRef: recordDialogRef,
    onClose: () => setInspectedRecord(null),
  });

  const display = deriveDashboardDisplay({
    vitals,
    healthScore,
    chartData,
    telemetry,
    riskData,
    insights,
    loading,
    error
  });

  const windowedChartData = useMemo(() => {
    if (!Array.isArray(chartData) || chartData.length === 0) return [];
    const limit = timeRange === 'Day' ? 5 : timeRange === 'Week' ? 12 : chartData.length;
    return chartData.slice(-limit);
  }, [chartData, timeRange]);

  const filteredTelemetry = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return telemetry;
    return telemetry.filter((item) =>
      String(item.scanType || '').toLowerCase().includes(q) ||
      String(item.status || '').toLowerCase().includes(q) ||
      String(item.timestamp || '').toLowerCase().includes(q)
    );
  }, [telemetry, searchQuery]);

  const handleExportSummary = () => {
    if (!filteredTelemetry.length) return;
    const escapeCsv = (value) => {
      const str = String(value ?? '');
      const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const header = ['Test Type', 'Timestamp', 'Risk Level'].map(escapeCsv).join(',');
    const rows = filteredTelemetry.map((row) =>
      [row.scanType, row.timestamp, row.status].map(escapeCsv).join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `medinexus-telemetry-summary-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const secondsSinceUpdate = lastUpdated ? Math.max(0, Math.floor((new Date() - lastUpdated) / 1000)) : null;

  // Helper for Status Badges
  const StatusBadge = ({ status }) => {
    const map = {
      'Low Risk': 'bg-emerald-50 text-emerald-600 border-emerald-100',
      'Moderate Risk': 'bg-amber-50 text-amber-600 border-amber-100',
      'High Risk': 'bg-rose-50 text-rose-600 border-rose-100',
    };
    const classes = map[status] || 'bg-slate-50 text-slate-500 border-slate-100';
    return <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${classes}`}>{status}</span>;
  };

  const donutData = {
    labels: ['Low', 'Moderate', 'High'],
    datasets: [{
      data: [display.riskSummary.low ?? 0, display.riskSummary.moderate ?? 0, display.riskSummary.high ?? 0],
      backgroundColor: ['#10B981', '#F59E0B', '#EF4444'],
      borderWidth: 0,
      cutout: '75%',
    }],
  };

  return (
    <div className="min-h-screen bg-[#F7FAFC] p-6 lg:p-8">
      <div className="max-w-[1600px] mx-auto grid grid-cols-12 gap-6">
        
        {/* 1. HEADER ROW */}
        <ClinicalHeader 
          title="AI Health Intelligence" 
          subtitle="Clinical Decision Support System" 
          onMenuClick={toggleSidebar}
          searchValue={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder="Filter records or jump to portal pages..."
        />

        {error && (
          <div role="alert" className="col-span-12 clinical-card border-l-4 border-l-rose-500 bg-rose-50/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-rose-700">
              <AlertTriangle size={18} className="shrink-0" />
              <span className="text-sm font-semibold">{error}</span>
            </div>
            <button type="button" onClick={refetch} className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-rose-700 hover:underline self-start sm:self-center">
              <RefreshCw size={12} /> Retry
            </button>
          </div>
        )}

        {!error && partialError && (
          <div role="status" className="col-span-12 clinical-card border-l-4 border-l-amber-500 bg-amber-50/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-amber-800">
              <Info size={18} className="shrink-0" />
              <span className="text-sm font-medium">Some clinical history sources could not be loaded. Displayed values reflect only available records.</span>
            </div>
            <button type="button" onClick={refetch} className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-amber-800 hover:underline self-start sm:self-center">
              <RefreshCw size={12} /> Refresh
            </button>
          </div>
        )}

        {/* 2. KPI SECTION */}
        <div className="col-span-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <MetricCard 
            title="Glucose Levels"
            value={display.glucoseKpi.value}
            unit={display.glucoseKpi.unit}
            change={display.glucoseKpi.change}
            loading={loading && !vitals}
            error={Boolean(error)}
            onRetry={refetch}
            icon={<Activity size={20} />}
            sparklineData={display.glucoseKpi.sparklineData}
            lastUpdated={secondsSinceUpdate}
          />
          <MetricCard 
            title="Blood Pressure"
            value={display.bpKpi.value}
            unit={display.bpKpi.unit}
            loading={loading && !vitals}
            error={Boolean(error)}
            onRetry={refetch}
            icon={<Heart size={20} />}
            sparklineData={display.bpKpi.sparklineData}
            lastUpdated={secondsSinceUpdate}
          />
          <MetricCard 
            title="Avg Heart Rate"
            value={display.heartRateKpi.value}
            unit={display.heartRateKpi.unit}
            change={display.heartRateKpi.change}
            loading={loading && !vitals}
            error={Boolean(error)}
            onRetry={refetch}
            icon={<Zap size={20} />}
            sparklineData={display.heartRateKpi.sparklineData}
            lastUpdated={secondsSinceUpdate}
          />
          <MetricCard 
            title="Composite Health Score"
            value={display.healthScoreKpi.value}
            unit={display.healthScoreKpi.unit}
            loading={loading && !vitals}
            error={Boolean(error)}
            onRetry={refetch}
            icon={<ShieldCheck size={20} />}
            sparklineData={display.healthScoreKpi.sparklineData}
            lastUpdated={secondsSinceUpdate}
          />
        </div>

        {/* 3. MAIN ANALYTICS */}
        <div className="col-span-12 lg:col-span-8 clinical-card p-6">
          <div className="flex flex-wrap justify-between items-center gap-3 mb-8">
            <div>
              <h2 className="text-[20px] font-bold text-slate-800 tracking-tight">Vital Trends Chart</h2>
              <p className="text-[12px] text-slate-400 font-bold uppercase tracking-wider mt-1">
                Multi-vector physiological monitoring · Showing {windowedChartData.length} recorded point{windowedChartData.length === 1 ? '' : 's'}
              </p>
            </div>
            <div className="flex bg-slate-100 p-1 rounded-lg" role="group" aria-label="Trend point window">
              {['Day', 'Week', 'Month'].map((t) => (
                <button 
                  type="button"
                  key={t} 
                  aria-pressed={timeRange === t}
                  onClick={() => setTimeRange(t)}
                  className={`px-4 py-1.5 text-[11px] font-bold rounded-md transition-all ${timeRange === t ? 'bg-white text-[#0F9D8A] shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
          <div className="h-[350px]">
            {loading && windowedChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm font-semibold text-slate-400">
                Loading recorded vital trends...
              </div>
            ) : windowedChartData.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-6 bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
                <p className="text-sm font-bold text-slate-600">No vital trend data available</p>
                <p className="text-xs text-slate-400 mt-1">Recorded glucose or blood pressure assessments are required to render a trend.</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={windowedChartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colPrimary" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0F9D8A" stopOpacity={0.1}/>
                      <stop offset="95%" stopColor="#0F9D8A" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                  <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#94A3B8', fontWeight: '700' }} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#94A3B8', fontWeight: '700' }} />
                  <RechartsTooltip contentStyle={{ borderRadius: '12px', border: '1px solid #E2E8F0', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)', fontWeight: '700' }} />
                  <RechartsLegend verticalAlign="top" iconType="circle" align="right" wrapperStyle={{ paddingBottom: '20px', fontSize: '11px', fontWeight: '800', color: '#64748B', textTransform: 'uppercase' }}/>
                  <Area type="monotone" name="Glucose" dataKey="glucose" stroke="#0F9D8A" strokeWidth={3} fillOpacity={1} fill="url(#colPrimary)" />
                  <Area type="monotone" name="Systolic BP" dataKey="systolic" stroke="#8B5CF6" strokeWidth={3} fillOpacity={0} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="col-span-12 lg:col-span-4 clinical-card p-6 flex flex-col">
          <h2 className="text-[20px] font-bold text-slate-800 tracking-tight mb-8">Risk Distribution</h2>
          <div className="flex-1 relative min-h-[300px]">
            {display.riskSummary.hasData ? (
              <>
                <Doughnut
                  data={donutData}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                      legend: { position: 'bottom', labels: { padding: 20, usePointStyle: true, font: { family: 'Inter', size: 11, weight: '700' } } }
                    }
                  }}
                />
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none pb-12">
                  <span className="text-4xl font-black text-slate-800 leading-none">{display.riskSummary.total}</span>
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Total Assessments</span>
                </div>
              </>
            ) : (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center px-4 bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
                <span className="text-sm font-bold text-slate-600">Risk distribution unavailable</span>
                <span className="text-xs text-slate-400 mt-1">No risk assessments recorded.</span>
              </div>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2 mt-4 pt-4 border-t border-slate-50">
            <div className="text-center">
              <span className="block text-[14px] font-bold text-emerald-600">{display.riskSummary.low ?? '---'}</span>
              <span className="text-[9px] font-black text-slate-400 uppercase">Low</span>
            </div>
            <div className="text-center border-x border-slate-100">
              <span className="block text-[14px] font-bold text-amber-600">{display.riskSummary.moderate ?? '---'}</span>
              <span className="text-[9px] font-black text-slate-400 uppercase">Mod</span>
            </div>
            <div className="text-center">
              <span className="block text-[14px] font-bold text-rose-600">{display.riskSummary.high ?? '---'}</span>
              <span className="text-[9px] font-black text-slate-400 uppercase">High</span>
            </div>
          </div>
        </div>

        {/* 4. ALERT SECTION */}
        {(() => {
          const { mode, highRiskScans, highRiskCount } = display.alertState;
          
          if (mode === 'high_risk') {
            return (
              <div className="col-span-12 clinical-card border-l-4 border-l-rose-500 bg-rose-50/30 p-6 flex items-start gap-5">
                <div className="w-12 h-12 rounded-xl bg-rose-100 flex items-center justify-center text-rose-600 shrink-0">
                  <AlertTriangle size={24} />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between mb-1">
                    <h3 className="text-[18px] font-bold text-slate-900">Critical Medical Alerts Panel</h3>
                    <span className="px-3 py-1 bg-rose-100 text-rose-700 text-[10px] font-black uppercase rounded-lg">High Severity</span>
                  </div>
                  <p className="text-slate-600 font-medium mb-3">
                    AI Engine detected {highRiskCount} high-risk physiological vector(s) requiring clinical review ({highRiskScans.map(s => s.scanType).join(', ') || 'Risk Assessment'}).
                  </p>
                  <div className="flex gap-4">
                    <div className="flex items-center gap-2 text-[11px] font-bold text-slate-400 uppercase">
                      <Clock size={14} /> Last Scan: {highRiskScans[0]?.timestamp || 'Timestamp unavailable'}
                    </div>
                    <button type="button" onClick={refetch} className="text-[11px] font-black text-rose-600 uppercase hover:underline">Synchronize Records</button>
                  </div>
                </div>
              </div>
            );
          }

          if (mode === 'nominal') {
            return (
              <div className="col-span-12 clinical-card border-l-4 border-l-emerald-500 bg-emerald-50/30 p-6 flex items-start gap-5">
                <div className="w-12 h-12 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-600 shrink-0">
                  <CheckCircle size={24} />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between mb-1">
                    <h3 className="text-[18px] font-bold text-slate-900">Physiological Safety Status</h3>
                    <span className="px-3 py-1 bg-emerald-100 text-emerald-700 text-[10px] font-black uppercase rounded-lg">Nominal</span>
                  </div>
                  <p className="text-slate-600 font-medium mb-3">Recorded physiological vectors show no high-risk flags in available clinical assessments.</p>
                  <div className="flex gap-4">
                    <div className="flex items-center gap-2 text-[11px] font-bold text-slate-400 uppercase">
                      <Clock size={14} /> Last Checked: {lastUpdated ? new Date(lastUpdated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Unavailable'}
                    </div>
                    <button type="button" onClick={refetch} className="text-[11px] font-black text-emerald-600 uppercase hover:underline">Synchronize Records</button>
                  </div>
                </div>
              </div>
            );
          }

          return (
            <div className="col-span-12 clinical-card border-l-4 border-l-slate-300 bg-slate-50/60 p-6 flex items-start gap-5">
              <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-500 shrink-0">
                <Info size={24} />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between mb-1">
                  <h3 className="text-[18px] font-bold text-slate-900">Physiological Safety Status</h3>
                  <span className="px-3 py-1 bg-slate-200 text-slate-600 text-[10px] font-black uppercase rounded-lg">
                    {mode === 'loading' ? 'Loading' : 'Unavailable'}
                  </span>
                </div>
                <p className="text-slate-600 font-medium mb-3">
                  {mode === 'error'
                    ? 'Clinical safety status cannot be determined because telemetry failed to load.'
                    : mode === 'loading'
                      ? 'Loading clinical assessments and physiological measurements...'
                      : 'No physiological assessments or vital readings are available yet.'}
                </p>
                <div className="flex gap-4">
                  <button type="button" onClick={refetch} className="text-[11px] font-black text-[#0F9D8A] uppercase hover:underline">Synchronize Records</button>
                </div>
              </div>
            </div>
          );
        })()}

        {/* 5. AI INSIGHTS + TABLE */}
        <div className="col-span-12 lg:col-span-6 clinical-card p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-8">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-teal-50 rounded-lg flex items-center justify-center text-[#0F9D8A]">
                <Zap size={18} />
              </div>
              <h3 className="text-[18px] font-bold text-slate-800">Predictive AI Insights</h3>
            </div>
            <button
              type="button"
              onClick={handleExportSummary}
              disabled={filteredTelemetry.length === 0}
              title={filteredTelemetry.length === 0 ? 'No assessment records available to export' : 'Export visible telemetry summary as CSV'}
              className="inline-flex items-center gap-1.5 text-[11px] font-black text-[#0F9D8A] uppercase tracking-widest bg-teal-50 px-3 py-1.5 rounded-lg hover:bg-teal-100 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download size={13} />
              Export Summary CSV
            </button>
          </div>
          {!display.insightsState.hasAnyInsight ? (
            <div className="py-10 px-4 text-center bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
              <p className="text-sm font-bold text-slate-600">No AI confidence scores available</p>
              <p className="text-xs text-slate-400 mt-1">Model confidence metrics are shown only when returned by a clinical assessment.</p>
            </div>
          ) : (
            <div className="space-y-6">
              {display.insightsState.items.map((item) => (
                <div key={item.key}>
                  <div className="flex justify-between items-end mb-2">
                    <span className="text-[12px] font-bold text-slate-700 uppercase tracking-tight">{item.label}</span>
                    <span className="text-[10px] font-black text-slate-400">
                      {item.available ? `${item.percent.toFixed(1)}% Confidence` : 'Unavailable'}
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                    {item.available && (
                      <MotionDiv
                        initial={{ width: 0 }}
                        animate={{ width: `${item.percent}%` }}
                        className={`h-full rounded-full ${item.percent > 70 ? 'bg-rose-500' : (item.percent > 40 ? 'bg-amber-500' : 'bg-[#0F9D8A]')}`}
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="col-span-12 lg:col-span-6 clinical-card overflow-hidden">
          <div className="px-6 py-5 border-b border-slate-100 bg-slate-50/50 flex justify-between items-center">
            <h3 className="text-[18px] font-bold text-slate-800">Patient Records Table</h3>
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
              Records: {filteredTelemetry.length}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-white border-b border-slate-100">
                  <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase">Test Type</th>
                  <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase">Timestamp</th>
                  <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase">Risk Level</th>
                  <th className="px-6 py-4 text-[10px] font-black text-slate-400 uppercase text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50 bg-white">
                {filteredTelemetry.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-10 text-center text-xs font-semibold text-slate-400">
                      {error
                        ? 'Unable to load clinical assessment records.'
                        : searchQuery.trim()
                        ? 'No clinical assessment records match your search.'
                        : 'No clinical assessment records available.'}
                    </td>
                  </tr>
                ) : (
                  filteredTelemetry.slice(0, 5).map((t, i) => (
                    <tr key={t.id || i} className="hover:bg-slate-50/50 transition-colors">
                      <td className="px-6 py-4 text-[13px] font-bold text-slate-700">{t.scanType}</td>
                      <td className="px-6 py-4 text-[11px] font-semibold text-slate-400">{t.timestamp}</td>
                      <td className="px-6 py-4"><StatusBadge status={t.status} /></td>
                      <td className="px-6 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => setInspectedRecord(t)}
                          aria-label={`View ${t.scanType} record`}
                          className="text-[11px] font-black text-[#0F9D8A] uppercase tracking-widest hover:underline flex items-center gap-1 ml-auto"
                        >
                          <Eye size={12} /> View
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

      </div>

      {inspectedRecord && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setInspectedRecord(null)}
        >
          <div
            ref={recordDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="telemetry-record-modal-title"
            className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-[#0F9D8A]">Assessment Summary</p>
                <h2 id="telemetry-record-modal-title" className="text-lg font-bold text-slate-900 mt-0.5">
                  {inspectedRecord.scanType}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close record details"
                onClick={() => setInspectedRecord(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
              >
                <X size={16} />
              </button>
            </div>
            <div className="space-y-2 text-xs text-slate-700">
              <p><strong>Recorded at:</strong> {inspectedRecord.timestamp || 'Timestamp unavailable'}</p>
              <p><strong>Risk level:</strong> {inspectedRecord.status || 'Unavailable'}</p>
              {inspectedRecord.detail && <p><strong>Detail:</strong> {inspectedRecord.detail}</p>}
            </div>
            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setInspectedRecord(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
